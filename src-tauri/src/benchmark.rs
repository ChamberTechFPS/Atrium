use super::{digest, err, fs, R};
use std::{os::windows::process::CommandExt, process::Command, sync::Mutex};

static CAPTURE: Mutex<()> = Mutex::new(());
const HASH: &str = "809c339627136cb618b1c702a330045614d90bed42a9a4c74f0d817d8142845a";

#[tauri::command]
pub async fn capture(exe: String, probe: Option<bool>) -> R<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = CAPTURE.try_lock().map_err(|_| "A capture is already running.")?;
        if !exe.to_ascii_lowercase().ends_with(".exe") || exe.len() > 255
            || !exe.starts_with(|c: char| c.is_alphanumeric())
            || !exe.chars().all(|c| c.is_alphanumeric() || " ._-()".contains(c))
        {
            return Err("Choose a game executable by name.".into());
        }
        let tool = std::env::current_exe().map_err(err)?.with_file_name("PresentMon.exe");
        if digest(&fs::read(&tool).map_err(|_| "Keep PresentMon.exe beside Atrium.exe.")?) != HASH {
            return Err("PresentMon does not match this preview. Extract the original package again.".into());
        }
        let (delay, duration) = if probe.unwrap_or(false) { ("0", "1") } else { ("5", "30") };
        let result = Command::new(tool)
            .creation_flags(0x08000000)
            .args(["--process_name", &exe, "--session_name", "AtriumCapture", "--delay", delay,
                   "--timed", duration, "--terminate_after_timed", "--v1_metrics", "--output_stdout",
                   "--no_console_stats", "--no_track_input", "--no_track_gpu"])
            .output().map_err(err)?;
        let detail = String::from_utf8_lossy(&result.stderr).to_lowercase();
        if detail.contains("access denied") || detail.contains("performance log users") {
            return Err("Windows blocked capture. Live tracing requires Performance Log Users membership or administrator rights. Use Import CSV to compare saved PresentMon runs.".into());
        }
        if !result.status.success() {
            return Err("Capture failed. Close other Atrium captures or import a PresentMon CSV.".into());
        }
        Ok(String::from_utf8_lossy(&result.stdout).into_owned())
    }).await.map_err(err)?
}
