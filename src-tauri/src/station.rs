//! Local observations for the dashboard. No arbitrary registry or executable paths from IPC.
//! Every command works in the background: Tauri runs plain ones on the thread that draws the window,
//! where a slow answer from Windows would freeze it.
use crate::{catalog, checkup, detect, err, gpu, load, specs, App, R};
use serde_json::{json, Value};
use std::{collections::BTreeSet, fs, path::Path, sync::Mutex, time::Duration};
use windows_sys::Win32::{
    Foundation::FILETIME,
    System::{
        Power::*,
        SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX},
        Threading::GetSystemTimes,
    },
};
use winreg::{
    enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE},
    RegKey,
};

async fn in_background<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> R<T> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(err)
}

static LAST: Mutex<Option<(u64, u64)>> = Mutex::new(None);
fn ticks(f: FILETIME) -> u64 {
    (f.dwHighDateTime as u64) << 32 | f.dwLowDateTime as u64
}
fn utilization(prev: (u64, u64), now: (u64, u64)) -> Option<f64> {
    let dt = now.0.checked_sub(prev.0)?;
    let idle = now.1.checked_sub(prev.1)?;
    (dt > 0 && dt >= idle).then(|| 100.0 * (dt - idle) as f64 / dt as f64)
}

#[tauri::command]
pub async fn telemetry() -> R<Value> {
    in_background(read_telemetry).await?
}

fn read_telemetry() -> R<Value> {
    // SAFETY: API outputs are stack-allocated PODs. The memory structure requires its size.
    unsafe {
        let mut idle: FILETIME = std::mem::zeroed();
        let mut kernel = idle;
        let mut user = idle;
        let cpu = if GetSystemTimes(&mut idle, &mut kernel, &mut user) != 0 {
            let now = (ticks(kernel) + ticks(user), ticks(idle));
            LAST.lock()
                .map_err(err)?
                .replace(now)
                .and_then(|old| utilization(old, now))
        } else {
            None
        };
        let mut m: MEMORYSTATUSEX = std::mem::zeroed();
        m.dwLength = std::mem::size_of_val(&m) as u32;
        let memory = (GlobalMemoryStatusEx(&mut m) != 0).then_some(m.dwMemoryLoad);
        let mut power: SYSTEM_POWER_STATUS = std::mem::zeroed();
        let source = if GetSystemPowerStatus(&mut power) == 0 {
            "Unknown"
        } else {
            match power.ACLineStatus {
                1 => "AC power",
                0 => "Battery",
                _ => "Unknown",
            }
        };
        Ok(json!({
            "cpu": cpu,
            "gpu": gpu::sample(),
            "memory": memory,
            "free": m.ullAvailPhys,
            "total": m.ullTotalPhys,
            "source": source,
        }))
    }
}

/// Finds the router and, only when `ATRIUM_GATEWAY` names that same address, times ten pings to it.
const GATEWAY_SCRIPT: &str = r#"
$ErrorActionPreference='Stop'
$r=Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' |
  Where-Object {$_.NextHop -ne '0.0.0.0'} |
  Sort-Object {$_.RouteMetric+$_.InterfaceMetric} | Select-Object -First 1
$ip=[string]$r.NextHop
if($ip -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)'){exit 2}
$times=@()
if($env:ATRIUM_GATEWAY -eq $ip){
  $ping=[System.Net.NetworkInformation.Ping]::new()
  for($i=0;$i -lt 10;$i++){
    try{
      $reply=$ping.Send([System.Net.IPAddress]::Parse($ip),600)
      if($reply.Status -eq 'Success'){$times+=$reply.RoundtripTime}
    }catch{}
    Start-Sleep -Milliseconds 180
  }
  $ping.Dispose()
}
@{address=$ip;times=$times}|ConvertTo-Json -Compress
"#;

// Never accept a remote destination. Only the active private IPv4 gateway is eligible.
#[tauri::command]
pub async fn gateway(confirm: Option<String>) -> R<Value> {
    in_background(move || read_gateway(confirm)).await?
}

fn read_gateway(confirm: Option<String>) -> R<Value> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let root = std::env::var("SystemRoot").map_err(err)?;
    let powershell = Path::new(&root).join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
    let output = std::process::Command::new(powershell)
        .creation_flags(CREATE_NO_WINDOW)
        .args(["-NoLogo", "-NoProfile", "-NonInteractive", "-Command"])
        .arg(GATEWAY_SCRIPT)
        .env("ATRIUM_GATEWAY", confirm.as_deref().unwrap_or(""))
        .output()
        .map_err(err)?;
    if !output.status.success() {
        return Err("Could not identify an active private IPv4 gateway.".into());
    }
    let result: Value = serde_json::from_slice(&output.stdout).map_err(err)?;
    if confirm.is_some() && result["address"].as_str() != confirm.as_deref() {
        return Err("The gateway changed. Check the address again.".into());
    }
    Ok(result)
}

const WINDOWS: &str = r"SOFTWARE\Microsoft\Windows\CurrentVersion";

/// Longer values are cut: registry text is untrusted and only shown, never used.
fn text(key: &RegKey, name: &str) -> String {
    key.get_value::<String, _>(name)
        .unwrap_or_default()
        .chars()
        .take(160)
        .collect()
}

#[tauri::command]
pub async fn inventory() -> R<Value> {
    in_background(read_inventory).await
}

fn read_inventory() -> Value {
    const HELPERS: [&str; 8] = [
        "obs64.exe",
        "obs32.exe",
        "discord.exe",
        "steam.exe",
        "gamebar.exe",
        "xboxpcapp.exe",
        "streamlabs desktop.exe",
        "rtss.exe",
    ];
    let running = detect::running_exes();
    let helpers: Vec<_> = HELPERS
        .into_iter()
        .filter(|exe| running.contains(*exe))
        .collect();
    json!({
        "apps": installed_apps(),
        "startup": startup_entries(),
        "drivers": drivers(),
        "restart": restart_pending(),
        "scheme": power_plan(),
        "helpers": helpers,
        "maxHz": detect::screen().and_then(|screen| screen.max_refresh),
        "disk": checkup::system_drive(),
    })
}

/// The `CurrentVersion` key for the whole PC and for this user, in both registry views.
fn windows_keys() -> Vec<(RegKey, &'static str)> {
    let mut keys = vec![];
    for (hive, scope) in [(HKEY_LOCAL_MACHINE, "PC"), (HKEY_CURRENT_USER, "User")] {
        for path in [
            WINDOWS,
            r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion",
        ] {
            if let Ok(key) = RegKey::predef(hive).open_subkey(path) {
                keys.push((key, scope));
            }
        }
    }
    keys
}

/// Name, version and publisher of every desktop program with an uninstaller.
fn installed_apps() -> BTreeSet<(String, String, String)> {
    let mut apps = BTreeSet::new();
    for (windows, _) in windows_keys() {
        let Ok(uninstall) = windows.open_subkey("Uninstall") else {
            continue;
        };
        for name in uninstall.enum_keys().flatten().take(6000) {
            let Ok(app) = uninstall.open_subkey(name) else {
                continue;
            };
            let name = text(&app, "DisplayName");
            if !name.is_empty() && app.get_value::<u32, _>("SystemComponent").unwrap_or(0) != 1 {
                apps.insert((name, text(&app, "DisplayVersion"), text(&app, "Publisher")));
            }
        }
    }
    apps
}

/// Name and scope of every program the registry starts at sign-in.
fn startup_entries() -> BTreeSet<(String, &'static str)> {
    windows_keys()
        .into_iter()
        .filter_map(|(windows, scope)| Some((windows.open_subkey("Run").ok()?, scope)))
        .flat_map(|(run, scope)| {
            let names = run.enum_values().flatten().take(500);
            names.map(|(name, _)| (name, scope)).collect::<Vec<_>>()
        })
        .collect()
}

/// Name, version, kind and maker of the driver behind every connected device a player might update.
fn drivers() -> BTreeSet<(String, String, &'static str, String)> {
    let mut drivers = BTreeSet::new();
    for (class, kind) in [
        (specs::GRAPHICS, "Graphics"),
        ("{4d36e972-e325-11ce-bfc1-08002be10318}", "Network"),
        ("{4d36e96c-e325-11ce-bfc1-08002be10318}", "Audio"),
        ("{4d36e97d-e325-11ce-bfc1-08002be10318}", "System"),
    ] {
        for (_, driver) in specs::present_drivers(class) {
            let (name, version) = (text(&driver, "DriverDesc"), text(&driver, "DriverVersion"));
            if !name.is_empty() && !version.is_empty() {
                drivers.insert((name, version, kind, text(&driver, "ProviderName")));
            }
        }
    }
    drivers
}

fn restart_pending() -> bool {
    [
        r"Component Based Servicing\RebootPending",
        r"WindowsUpdate\Auto Update\RebootRequired",
    ]
    .iter()
    .any(|marker| {
        RegKey::predef(HKEY_LOCAL_MACHINE)
            .open_subkey(format!(r"{WINDOWS}\{marker}"))
            .is_ok()
    })
}

fn power_plan() -> String {
    RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(r"SYSTEM\CurrentControlSet\Control\Power\User\PowerSchemes")
        .map(|key| text(&key, "ActivePowerScheme"))
        .unwrap_or_default()
}

fn read_json(path: &Path) -> Option<Value> {
    use std::io::Read;
    let mut bytes = vec![];
    fs::File::open(path)
        .ok()?
        .take(2_000_001)
        .read_to_end(&mut bytes)
        .ok()?;
    if bytes.len() > 2_000_000 {
        return None;
    }
    serde_json::from_slice(bytes.strip_prefix(&[239, 187, 191]).unwrap_or(&bytes)).ok()
}
#[tauri::command]
pub async fn playbook() -> R<Value> {
    in_background(read_playbook).await
}

fn read_playbook() -> Value {
    let path = Path::new(r"C:\ChamberTech\deployment-receipt.json");
    let logs = Path::new(r"C:\ProgramData\ChamberPostInstall\logs");
    let latest = fs::read_dir(logs)
        .into_iter()
        .flatten()
        .flatten()
        .map(|f| f.path())
        .filter(|p| {
            p.file_name()
                .and_then(|s| s.to_str())
                .is_some_and(|s| s.starts_with("verify-") && s.ends_with(".json"))
        })
        .max();
    let r = read_json(path).unwrap_or_default();
    let v = latest.as_deref().and_then(read_json).unwrap_or_default();
    let different = r["startedUtc"].is_string()
        && v["deploymentReceipt"]["startedUtc"].is_string()
        && r["startedUtc"] != v["deploymentReceipt"]["startedUtc"];
    let checked = &v["deploymentReceipt"];
    json!({
        "present": path.exists(),
        "hasReport": latest.is_some(),
        "different": different,
        "receipt": {
            "schema": r["schema"],
            "version": r["chamberVersion"],
            "mode": r["installMode"],
            "date": r["completedUtc"],
            "options": r["selectedOptions"],
        },
        "report": {
            "timestamp": v["timestamp"],
            "summary": v["summary"],
            "version": checked["chamberVersion"],
            "manifest": v["manifestGeneratedUtc"],
        },
    })
}
#[tauri::command]
pub async fn verify_recipe(content: Vec<u8>, signature: Vec<u8>) -> R<Value> {
    in_background(move || read_recipe(&content, &signature)).await?
}

fn read_recipe(content: &[u8], signature: &[u8]) -> R<Value> {
    if content.len() > 128_000 {
        return Err("This file is too large to be an Atrium recommendation.".into());
    }
    if signature.len() != 512 || !catalog::verify_trusted(content, signature) {
        return Err("ChamberTech signature did not verify.".into());
    }
    let recipe: Value = serde_json::from_slice(content).map_err(err)?;
    if recipe["kind"] != "atrium-recommendation-v1" {
        return Err("Expected a signed Atrium recommendation.".into());
    }
    Ok(recipe["profile"].clone())
}

// The worker owns a temporary sleep request. Windows drops it when the thread exits,
// including abrupt process termination. It never changes a persistent power plan.
struct Session {
    slug: String,
    stop: std::sync::mpsc::Sender<()>,
}
static SESSION: Mutex<Option<Session>> = Mutex::new(None);
#[tauri::command]
pub async fn session_status() -> R<String> {
    // Starting a session holds the lock while it looks for the game.
    in_background(|| {
        let state = SESSION.lock().map_err(err)?;
        Ok(state.as_ref().map(|s| s.slug.clone()).unwrap_or_default())
    })
    .await?
}
#[tauri::command]
pub async fn session(app: tauri::State<'_, App>, slug: String) -> R<String> {
    let dir = app.dir.clone();
    in_background(move || change_session(&dir, slug)).await?
}

/// Starts a session for a running game, or ends the current one when `slug` is empty.
fn change_session(dir: &Path, slug: String) -> R<String> {
    let mut state = SESSION.lock().map_err(err)?;
    if slug.is_empty() {
        if let Some(s) = state.as_ref() {
            let _ = s.stop.send(());
        }
        return Ok(String::new());
    }
    if state.is_some() {
        return Err("A session is already active. Wait for it to finish.".into());
    }
    let game = load(dir)?
        .games
        .into_iter()
        .find(|g| g.slug == slug)
        .ok_or("Choose a supported game.")?;
    let running = move || {
        let names = detect::running_exes();
        game.process
            .iter()
            .any(|s| names.contains(&s.to_lowercase()))
    };
    if !running() {
        return Err("Start the selected game first and rescan.".into());
    }
    let (tx, rx) = std::sync::mpsc::channel();
    let (ready, ack) = std::sync::mpsc::channel();
    std::thread::Builder::new()
        .name("game-awake".into())
        .spawn(move || {
            let ok = unsafe {
                SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED)
                    != 0
            };
            if ready.send(ok).is_err() || !ok {
                return;
            }
            while let Err(std::sync::mpsc::RecvTimeoutError::Timeout) =
                rx.recv_timeout(Duration::from_secs(3))
            {
                if !running() {
                    break;
                }
            }
            unsafe {
                SetThreadExecutionState(ES_CONTINUOUS);
            }
            if let Ok(mut state) = SESSION.lock() {
                *state = None;
            }
        })
        .map_err(err)?;
    if !ack.recv().map_err(err)? {
        return Err("Windows declined the temporary sleep request.".into());
    }
    *state = Some(Session {
        slug: slug.clone(),
        stop: tx,
    });
    Ok(slug)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn load_samples() {
        assert_eq!(utilization((100, 60), (200, 85)), Some(75.));
        assert_eq!(utilization((5, 2), (5, 2)), None);
        assert_eq!(utilization((100, 20), (200, 150)), None);
    }
    #[test]
    fn no_unsigned_recipe() {
        let unsigned = read_recipe(b"{}", &[0; 512]).unwrap_err();
        assert!(unsigned.contains("signature"), "{unsigned}");
    }
    #[test]
    fn a_large_recipe_is_not_called_a_bad_signature() {
        let large = read_recipe(&vec![b' '; 128_001], &[0; 512]).unwrap_err();
        assert!(large.contains("too large"), "{large}");
    }
    #[test]
    fn read_workstation() {
        assert!(read_telemetry().is_ok());
        assert!(read_playbook().is_object());
        let inventory = read_inventory();
        for list in ["apps", "startup", "drivers", "helpers"] {
            assert!(inventory[list].is_array(), "{list}");
        }
        assert!(inventory["disk"][1].as_u64() > inventory["disk"][0].as_u64());
    }
    #[test]
    #[ignore = "reads this PC"]
    fn probe() {
        let start = std::time::Instant::now();
        let inventory = read_inventory();
        let took = start.elapsed();
        for (name, value) in inventory.as_object().unwrap() {
            match value.as_array() {
                Some(list) if name != "drivers" && name != "disk" => {
                    println!("{name}: {}", list.len())
                }
                _ => println!("{name}: {value}"),
            }
        }
        println!("took {took:?}");
    }
}
