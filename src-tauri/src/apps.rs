//! The parts of the Playbook that add or remove programs: its list of preinstalled apps, and the
//! browser it installs. The page only sends ids. Which package or program an id stands for is
//! compiled in, so nothing the page says can name another one.
use super::{err, R};
use serde::{Deserialize, Serialize};
use std::{
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{LazyLock, Mutex},
    thread,
    time::{Duration, Instant},
};
use windows::{
    core::{Result as WinResult, HSTRING},
    ApplicationModel::{Package, PackageSignatureKind},
    Management::Deployment::PackageManager,
};
use winreg::{
    enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE},
    RegKey,
};

/// Held while a program is being added or removed. An update of Atrium waits for it.
pub static WORKING: Mutex<()> = Mutex::new(());
const INSTALL_LIMIT: Duration = Duration::from_secs(15 * 60);
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// One line of the Playbook's cleanup list. A line can stand for several packages.
#[derive(Deserialize)]
struct Target {
    id: String,
    name: String,
    packages: Vec<String>,
}
static TARGETS: LazyLock<Vec<Target>> =
    LazyLock::new(|| serde_json::from_str(include_str!("../../src/apps.json")).unwrap());

struct Browser {
    id: &'static str,
    name: &'static str,
    winget: &'static str,
    exe: &'static str,
}
const BROWSERS: [Browser; 2] = [
    Browser {
        id: "chrome",
        name: "Google Chrome",
        winget: "Google.Chrome",
        exe: "chrome.exe",
    },
    Browser {
        id: "brave",
        name: "Brave",
        winget: "Brave.Brave",
        exe: "brave.exe",
    },
];

#[derive(Serialize)]
pub struct Found {
    /// Ids from the cleanup list that this account has.
    apps: Vec<&'static str>,
    browsers: Vec<&'static str>,
    /// Whether Windows has its package manager, which installs the browser.
    winget: bool,
}

#[derive(Serialize)]
pub struct Removal {
    id: String,
    removed: bool,
    /// Why it is still there.
    detail: Option<String>,
}

#[tauri::command]
pub async fn playbook_apps() -> R<Found> {
    blocking(|| {
        let manager = PackageManager::new().map_err(windows_said)?;
        Ok(Found {
            apps: present(&installed(&manager).map_err(windows_said)?),
            browsers: BROWSERS
                .iter()
                .filter(|browser| has_browser(browser))
                .map(|browser| browser.id)
                .collect(),
            winget: winget().is_some(),
        })
    })
    .await
}

/// Remove apps from this account. Each id gets its own answer, read back from Windows.
#[tauri::command]
pub async fn remove_apps(ids: Vec<String>) -> R<Vec<Removal>> {
    let targets = targets(&ids)?;
    blocking(move || {
        let _working = begin()?;
        let manager = PackageManager::new().map_err(windows_said)?;
        targets
            .into_iter()
            .map(|target| Ok(remove(&manager, target)))
            .collect()
    })
    .await
}

#[tauri::command]
pub async fn install_browser(id: String) -> R<()> {
    let browser = BROWSERS
        .iter()
        .find(|browser| browser.id == id)
        .ok_or("Atrium can't install that browser.")?;
    blocking(move || {
        let _working = begin()?;
        install(browser)
    })
    .await
}

async fn blocking<T: Send + 'static>(work: impl FnOnce() -> R<T> + Send + 'static) -> R<T> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(err)?
}

fn begin() -> R<std::sync::MutexGuard<'static, ()>> {
    WORKING.try_lock().map_err(|_| {
        "Atrium is already adding or removing a program. Wait for it to finish.".into()
    })
}

fn windows_said(error: windows::core::Error) -> String {
    format!(
        "Windows couldn't read its list of apps. ({})",
        error.message()
    )
}

/// Every id has to be on the list, or nothing is removed.
fn targets(ids: &[String]) -> R<Vec<&'static Target>> {
    if ids.is_empty() {
        return Err("Choose at least one app first.".into());
    }
    let mut chosen: Vec<&Target> = Vec::new();
    for id in ids {
        let target = TARGETS
            .iter()
            .find(|target| target.id == *id)
            .ok_or("That app isn't on the Playbook's list.")?;
        if !chosen.iter().any(|other| other.id == target.id) {
            chosen.push(target);
        }
    }
    Ok(chosen)
}

struct App {
    name: String,
    full_name: HSTRING,
}

/// This account's apps, without shared frameworks and the parts of Windows that can't go.
fn installed(manager: &PackageManager) -> WinResult<Vec<App>> {
    let read = |package: Package| -> WinResult<Option<App>> {
        if package.IsFramework()? || package.SignatureKind()? == PackageSignatureKind::System {
            return Ok(None);
        }
        let id = package.Id()?;
        Ok(Some(App {
            name: id.Name()?.to_string_lossy(),
            full_name: id.FullName()?,
        }))
    };
    // An empty account name means the one Atrium runs as.
    Ok(manager
        .FindPackagesByUserSecurityId(&HSTRING::new())?
        .into_iter()
        .filter_map(|package| read(package).ok().flatten())
        .collect())
}

fn belongs(target: &Target, app: &App) -> bool {
    target
        .packages
        .iter()
        .any(|name| name.eq_ignore_ascii_case(&app.name))
}

fn present(apps: &[App]) -> Vec<&'static str> {
    TARGETS
        .iter()
        .filter(|target| apps.iter().any(|app| belongs(target, app)))
        .map(|target| target.id.as_str())
        .collect()
}

fn remove(manager: &PackageManager, target: &Target) -> Removal {
    let matching = || -> WinResult<Vec<App>> {
        Ok(installed(manager)?
            .into_iter()
            .filter(|app| belongs(target, app))
            .collect())
    };
    let attempt = || -> WinResult<Option<String>> {
        let mut reason = None;
        for app in matching()? {
            let result = manager.RemovePackageAsync(&app.full_name)?.join();
            if let Err(error) = result {
                reason = Some(error.message());
            }
        }
        // Windows can report success and keep the app, so the list decides.
        Ok(match matching()?.is_empty() {
            true => None,
            false => Some(reason.unwrap_or_default()),
        })
    };
    let kept = attempt().unwrap_or_else(|error| Some(error.message()));
    Removal {
        id: target.id.clone(),
        removed: kept.is_none(),
        detail: kept.map(|reason| {
            let reason = reason.trim();
            let why = format!("Windows kept {}. Close it and try again.", target.name);
            match reason.is_empty() {
                true => why,
                false => format!("{why} Windows said: {reason}"),
            }
        }),
    }
}

/// Where browsers register the program that starts them.
fn has_browser(browser: &Browser) -> bool {
    let key = format!(
        r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\{}",
        browser.exe
    );
    [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE]
        .into_iter()
        .filter_map(|hive| RegKey::predef(hive).open_subkey(&key).ok())
        .filter_map(|key| key.get_value::<String, _>("").ok())
        .any(|path| Path::new(path.trim_matches('"')).is_file())
}

fn winget() -> Option<PathBuf> {
    let path =
        PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join(r"Microsoft\WindowsApps\winget.exe");
    // An app alias is a link that ordinary file checks can't follow.
    path.symlink_metadata().is_ok().then_some(path)
}

/// Without `--silent`, because a fully silent machine-wide installer can fail instead of asking for
/// permission. The default shows at most a progress window.
fn winget_arguments(browser: &Browser) -> [&str; 9] {
    [
        "install",
        "--exact",
        "--id",
        browser.winget,
        "--source",
        "winget",
        "--accept-package-agreements",
        "--accept-source-agreements",
        "--disable-interactivity",
    ]
}

fn install(browser: &Browser) -> R<()> {
    if has_browser(browser) {
        return Ok(());
    }
    let winget = winget().ok_or(
        "Windows has no package manager on this PC. Update App Installer in the Microsoft Store, then try again.",
    )?;
    let mut child = Command::new(winget)
        .args(winget_arguments(browser))
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "Windows couldn't start its package manager. Update App Installer in the Microsoft Store, then try again.")?;
    let started = Instant::now();
    let code = loop {
        match child.try_wait().map_err(err)? {
            Some(status) => break status.code().unwrap_or_default(),
            // Ending it here could leave half an installation behind.
            None if started.elapsed() > INSTALL_LIMIT => {
                return Err(format!(
                    "{} is taking longer than expected. Windows may still finish installing it.",
                    browser.name
                ))
            }
            None => thread::sleep(Duration::from_millis(300)),
        }
    };
    if has_browser(browser) {
        return Ok(());
    }
    Err(format!(
        "Windows didn't install {}. Check your internet connection and approve its permission prompt, then try again. Windows gave the code {:08X}.",
        browser.name, code
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn app(name: &str) -> App {
        App {
            name: name.into(),
            full_name: HSTRING::new(),
        }
    }

    #[test]
    fn only_listed_ids_can_be_removed() {
        let ids = |list: &[&str]| list.iter().map(|id| id.to_string()).collect::<Vec<_>>();
        assert!(targets(&[]).is_err());
        assert!(targets(&ids(&["clipchamp", "Microsoft.WindowsStore"])).is_err());
        assert!(targets(&ids(&["*"])).is_err());
        assert_eq!(targets(&ids(&["clipchamp", "clipchamp"])).unwrap().len(), 1);
    }

    #[test]
    fn packages_match_by_their_whole_name() {
        assert_eq!(present(&[app("clipchamp.clipchamp")]), ["clipchamp"]);
        assert!(present(&[
            app("Clipchamp.Clipchamp.Extra"),
            app("Microsoft.WindowsStore"),
            app("Microsoft.DesktopAppInstaller"),
            app("Microsoft.WindowsCalculator"),
        ])
        .is_empty());
        // Nothing on the list may be what the Playbook promises to keep.
        for kept in [
            "Store",
            "AppInstaller",
            "Calculator",
            "Notepad",
            "SecHealth",
        ] {
            assert!(!TARGETS
                .iter()
                .flat_map(|target| &target.packages)
                .any(|name| name.contains(kept)));
        }
    }

    #[test]
    fn the_browser_comes_from_the_public_source_by_exact_id() {
        for browser in &BROWSERS {
            let arguments = winget_arguments(browser);
            assert!(arguments.windows(2).any(|w| w == ["--id", browser.winget]));
            assert!(arguments.windows(2).any(|w| w == ["--source", "winget"]));
            assert!(arguments.contains(&"--exact"));
        }
    }

    /// Reads this PC's list and changes nothing.
    #[test]
    #[ignore = "reads this PC"]
    fn probe() {
        let manager = PackageManager::new().unwrap();
        let apps = installed(&manager).unwrap();
        println!("{} apps, on the list: {:?}", apps.len(), present(&apps));
        for browser in &BROWSERS {
            println!("{}: {}", browser.name, has_browser(browser));
        }
        println!("winget: {:?}", winget());
        assert!(!apps.is_empty());
    }
}
