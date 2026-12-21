//! Local observations for the dashboard. No arbitrary registry or executable paths from IPC.
use super::{catalog, detect, err, load, App, R};
use serde_json::{json, Value};
use std::{collections::BTreeSet, fs, path::Path, sync::Mutex, time::Duration};
use windows_sys::Win32::{
    Foundation::FILETIME,
    Graphics::Gdi::*,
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
pub fn telemetry() -> R<Value> {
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
        Ok(
            json!({"cpu":cpu,"gpu":super::gpu::sample(),"memory":memory,"free":m.ullAvailPhys,"total":m.ullTotalPhys,"source":source}),
        )
    }
}
// Never accept a remote destination. Only the active private IPv4 gateway is eligible.
#[tauri::command]
pub async fn gateway(confirm: Option<String>) -> R<Value> {
    tauri::async_runtime::spawn_blocking(move|| {
        use std::os::windows::process::CommandExt;
        use std::process::Command;
        let root=std::env::var("SystemRoot").map_err(err)?;
        let cmd=Path::new(&root).join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
        let script=r#"$ErrorActionPreference='Stop'
        $r=Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' | Where-Object {$_.NextHop -ne '0.0.0.0'} | Sort-Object {$_.RouteMetric+$_.InterfaceMetric} | Select-Object -First 1
        $ip=[string]$r.NextHop
        if($ip -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)'){exit 2}
        $times=@()
        if($env:ATRIUM_GATEWAY -eq $ip){
          $ping=[System.Net.NetworkInformation.Ping]::new()
          for($i=0;$i -lt 10;$i++){
            try{$reply=$ping.Send([System.Net.IPAddress]::Parse($ip),600);if($reply.Status -eq 'Success'){$times+=$reply.RoundtripTime}}catch{}
            Start-Sleep -Milliseconds 180
          }
          $ping.Dispose()
        }
        @{address=$ip;times=$times}|ConvertTo-Json -Compress"#;
        let output=Command::new(cmd).creation_flags(0x08000000).args(["-NoLogo","-NoProfile","-NonInteractive","-Command",script]).env("ATRIUM_GATEWAY",confirm.as_deref().unwrap_or("")).output().map_err(err)?;
        if !output.status.success(){return Err("Could not identify an active private IPv4 gateway.".into())}
        let result:Value=serde_json::from_slice(&output.stdout).map_err(err)?;
        if confirm.is_some()&&result["address"].as_str()!=confirm.as_deref(){return Err("The gateway changed. Check the address again.".into())}
        Ok(result)
    }).await.map_err(err)?
}
fn highest_mode() -> Option<u32> {
    // SAFETY: DEVMODEW has its required size set. A null display means the primary one.
    unsafe {
        let mut m: DEVMODEW = std::mem::zeroed();
        m.dmSize = std::mem::size_of_val(&m) as u16;
        if EnumDisplaySettingsW(std::ptr::null(), ENUM_CURRENT_SETTINGS, &mut m) == 0 {
            return None;
        }
        let size = (m.dmPelsWidth, m.dmPelsHeight, m.dmBitsPerPel);
        let mut hz = 0;
        for i in 0..8192 {
            if EnumDisplaySettingsW(std::ptr::null(), i, &mut m) == 0 {
                break;
            }
            if (m.dmPelsWidth, m.dmPelsHeight, m.dmBitsPerPel) == size {
                hz = hz.max(m.dmDisplayFrequency)
            }
        }
        (hz > 1).then_some(hz)
    }
}
fn text(key: &RegKey, name: &str) -> String {
    key.get_value::<String, _>(name)
        .unwrap_or_default()
        .chars()
        .take(160)
        .collect()
}
#[tauri::command]
pub async fn inventory() -> R<Value> {
    tauri::async_runtime::spawn_blocking(||{
 let machine=RegKey::predef(HKEY_LOCAL_MACHINE);
 let user=RegKey::predef(HKEY_CURRENT_USER);
 let mut apps=BTreeSet::new();let mut startup=BTreeSet::new();
 for (root,scope) in [(&machine,"PC"),(&user,"User")]{
 for prefix in [r"SOFTWARE\Microsoft\Windows\CurrentVersion",r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion"]{
 if let Ok(dir)=root.open_subkey(format!(r"{prefix}\Uninstall")){
 for sub in dir.enum_keys().flatten().take(6000){
 if let Ok(key)=dir.open_subkey(sub){
 let name=text(&key,"DisplayName");
 if !name.is_empty()&&key.get_value::<u32,_>("SystemComponent").unwrap_or(0)!=1{apps.insert((name,text(&key,"DisplayVersion"),text(&key,"Publisher")));}
 }
 }}
 if let Ok(key)=root.open_subkey(format!(r"{prefix}\Run")){
 for (name,_) in key.enum_values().flatten().take(500){startup.insert((name,scope));}
 }
 }}
 let mut drivers=BTreeSet::new();
 for (class,label) in [("4d36e968","Graphics"),("4d36e972","Network"),("4d36e96c","Audio"),("4d36e97d","System")]{
 if let Ok(dir)=machine.open_subkey(format!(r"SYSTEM\CurrentControlSet\Control\Class\{{{class}-e325-11ce-bfc1-08002be10318}}")){
 for sub in dir.enum_keys().flatten().take(1024){
 if let Ok(k)=dir.open_subkey(sub){
 let name=text(&k,"DriverDesc");let version=text(&k,"DriverVersion");
 if !name.is_empty()&&!version.is_empty(){drivers.insert((name,version,label,text(&k,"ProviderName")));}
 }
 }}
 }
 let restart=[r"SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending",r"SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired"].into_iter().any(|p|machine.open_subkey(p).is_ok());
 let scheme=machine.open_subkey(r"SYSTEM\CurrentControlSet\Control\Power\User\PowerSchemes").ok().map(|k|text(&k,"ActivePowerScheme")).unwrap_or_default();
 let running=detect::running_exes();
 let helpers:Vec<_>=["obs64.exe","obs32.exe","discord.exe","steam.exe","gamebar.exe","xboxpcapp.exe","streamlabs desktop.exe","rtss.exe"].into_iter().filter(|s|running.contains(*s)).collect();
 let free=unsafe{
 #[link(name="kernel32")] extern "system"{fn GetDiskFreeSpaceExW(dir:*const u16,available:*mut u64,total:*mut u64,free:*mut u64)->i32;}
 let root:Vec<u16>=std::env::var("SystemDrive").unwrap_or_else(|_|"C:".into()).chars().chain(['\\','\0']).collect::<String>().encode_utf16().collect();
 let mut available=0;let mut total=0;
 (GetDiskFreeSpaceExW(root.as_ptr(),&mut available,&mut total,std::ptr::null_mut())!=0).then_some([available,total])
 };
 json!({"apps":apps,"startup":startup,"drivers":drivers,"restart":restart,"scheme":scheme,"helpers":helpers,"maxHz":highest_mode(),"disk":free})
 }).await.map_err(err)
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
pub fn playbook() -> Value {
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
    json!({"present":path.exists(),"hasReport":latest.is_some(),"different":different,"receipt":{"schema":r["schema"],"version":r["chamberVersion"],"mode":r["installMode"],"date":r["completedUtc"],"options":r["selectedOptions"]},"report":{"timestamp":v["timestamp"],"summary":v["summary"],"version":v["deploymentReceipt"]["chamberVersion"],"manifest":v["manifestGeneratedUtc"]}})
}
#[tauri::command]
pub fn verify_recipe(content: Vec<u8>, signature: Vec<u8>) -> R<Value> {
    if content.len() > 128_000
        || signature.len() != 512
        || !catalog::verify_trusted(&content, &signature)
    {
        return Err("ChamberTech signature did not verify.".into());
    }
    let recipe: Value = serde_json::from_slice(&content).map_err(err)?;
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
pub fn session_status() -> R<String> {
    Ok(SESSION
        .lock()
        .map_err(err)?
        .as_ref()
        .map(|s| s.slug.clone())
        .unwrap_or_default())
}
#[tauri::command]
pub fn session(app: tauri::State<'_, App>, slug: String) -> R<String> {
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
    let game = load(&app.dir)?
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
        assert!(verify_recipe(b"{}".to_vec(), vec![0; 512]).is_err());
    }
    #[test]
    fn read_workstation() {
        assert!(telemetry().is_ok());
        assert!(playbook().is_object());
    }
}
