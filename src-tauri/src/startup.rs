//! What can go wrong before Atrium has a window. A release build has no console, so everything
//! here is said in a native dialog.
use std::{
    fs::{self, File, OpenOptions, TryLockError},
    io,
    path::Path,
    ptr::{null, null_mut},
    thread,
    time::Duration,
};
use windows_sys::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::*};

/// Microsoft's permanent link to the WebView2 Runtime installer.
const WEBVIEW2_INSTALLER: &str = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

/// Show a dialog from its own thread, so this one doesn't handle window events meanwhile.
fn dialog(text: &str, style: MESSAGEBOX_STYLE) -> MESSAGEBOX_RESULT {
    let (text, title) = (wide(text), wide("Atrium"));
    let show = move || unsafe {
        MessageBoxW(
            null_mut(),
            text.as_ptr(),
            title.as_ptr(),
            style | MB_SETFOREGROUND,
        )
    };
    thread::spawn(show).join().unwrap_or_default()
}

pub fn fail(why: &str) {
    dialog(why, MB_ICONERROR);
}

/// Without this a crash on the main thread looks like Atrium closed for no reason.
pub fn report_crashes() {
    let main = thread::current().id();
    let print = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |panic| {
        print(panic);
        if thread::current().id() == main {
            fail("Atrium ran into a problem and has to close.\n\nStart it again. Changes it already made are still listed in Recovery. If it keeps closing, restart your PC and install the latest version of Atrium.");
        }
    }));
}

/// Atrium draws its window with WebView2. Without it, offer Microsoft's installer.
pub fn has_webview() -> bool {
    if tauri::webview_version().is_ok() {
        return true;
    }
    let choice = dialog(
        "Atrium needs the Microsoft Edge WebView2 Runtime, which is missing from this PC.\n\nSelect OK to download it from Microsoft. Install it, then start Atrium again.",
        MB_ICONWARNING | MB_OKCANCEL,
    );
    if choice == IDOK {
        let url = wide(WEBVIEW2_INSTALLER);
        unsafe {
            ShellExecuteW(
                null_mut(),
                null(),
                url.as_ptr(),
                null(),
                null(),
                SW_SHOWNORMAL,
            );
        }
    }
    false
}

/// Only one Atrium at a time may write the journal. None when another one is running.
pub fn claim(dir: &Path) -> io::Result<Option<File>> {
    fs::create_dir_all(dir)?;
    let lock = OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .open(dir.join("instance.lock"))?;
    match lock.try_lock() {
        Ok(()) => Ok(Some(lock)),
        Err(TryLockError::WouldBlock) => Ok(None),
        Err(TryLockError::Error(e)) => Err(e),
    }
}

/// Bring the running Atrium to the front. It may still be opening its window.
pub fn show_running() {
    for _ in 0..15 {
        if focus_window() {
            return;
        }
        thread::sleep(Duration::from_millis(200));
    }
    dialog(
        "Atrium is already open. Look for it on the taskbar.\n\nIf it isn't there, end Atrium in Task Manager and start it again.",
        MB_ICONINFORMATION,
    );
}

fn focus_window() -> bool {
    // The class name comes from tao, the title from tauri.conf.json.
    let (class, title) = (wide("Window Class"), wide("Atrium"));
    unsafe {
        let window = FindWindowW(class.as_ptr(), title.as_ptr());
        if window.is_null() {
            return false;
        }
        if IsIconic(window) != 0 {
            ShowWindow(window, SW_RESTORE);
        }
        SetForegroundWindow(window) != 0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_second_atrium_sees_the_first_one() {
        let dir = std::env::temp_dir().join(format!("atrium-claim-{}", std::process::id()));
        let first = claim(&dir).unwrap();
        assert!(first.is_some(), "creates the data folder and claims it");
        assert!(claim(&dir).unwrap().is_none());
        drop(first);
        assert!(claim(&dir).unwrap().is_some(), "free again once it closes");
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_blocked_data_folder_is_not_mistaken_for_a_running_atrium() {
        let file = std::env::temp_dir().join(format!("atrium-claim-{}.txt", std::process::id()));
        fs::write(&file, "").unwrap();
        assert!(claim(&file).is_err());
        fs::remove_file(&file).unwrap();
    }

    #[test]
    fn the_window_title_matches_the_one_tauri_opens() {
        let config: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(config["app"]["windows"][0]["title"], "Atrium");
    }
}
