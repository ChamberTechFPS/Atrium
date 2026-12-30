//! Records one benchmark run with the bundled PresentMon, which listens to the frame events
//! Windows already publishes and never touches the game. Recording starts once the game is in
//! front and ends early if the player leaves it, because games slow down in the background.

use super::{digest, err, fs, R};
use serde::Serialize;
use std::{
    ffi::OsString,
    io::Read,
    os::windows::{ffi::OsStringExt, process::CommandExt},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    thread,
    time::{Duration, Instant, UNIX_EPOCH},
};
use tauri::ipc::Channel;
use windows_sys::Win32::Security::{
    CheckTokenMembership, CreateWellKnownSid, WinBuiltinAdministratorsSid,
    WinBuiltinPerfLoggingUsersSid, SECURITY_MAX_SID_SIZE, WELL_KNOWN_SID_TYPE,
};

pub const TOOL_HASH: &str = "809c339627136cb618b1c702a330045614d90bed42a9a4c74f0d817d8142845a";
/// The Windows trace session. Only Atrium uses this name, so a leftover one is safe to end.
const SESSION: &str = "AtriumCapture";
const SETTLE_SECONDS: u32 = 5;
const RECORD_SECONDS: u32 = 30;
/// How long the player has to switch to the game, and how long they may leave it again.
const SWITCH_LIMIT: Duration = Duration::from_secs(60);
const AWAY_LIMIT: Duration = Duration::from_millis(1500);
const STOP_LIMIT: Duration = Duration::from_secs(3);
const POLL: Duration = Duration::from_millis(100);
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Held during a recording. An update of Atrium waits for it.
pub static RECORDING: Mutex<()> = Mutex::new(());
static CANCELLED: AtomicBool = AtomicBool::new(false);

/// What the recording is doing now. `seconds` is 0 when the player decides how long it takes.
#[derive(Clone, Serialize)]
pub struct Step {
    phase: Phase,
    seconds: u32,
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
enum Phase {
    Check,
    Switch,
    Settle,
    Record,
    Read,
}

/// The frames, and the facts that decide whether this run may be compared with another.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Recording {
    csv: String,
    /// Size of the game's picture in pixels, 0 when it was never seen.
    width: u32,
    height: u32,
    refresh: u32,
    driver: Option<String>,
    windows: Option<String>,
    game_build: Option<String>,
    /// When the game's program file last changed, in seconds since 1970.
    game_changed: Option<u64>,
}

/// Why there is no recording.
#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Refusal {
    /// Windows does not let this account record frame events.
    Denied {
        account: String,
    },
    Cancelled,
    Failed {
        message: String,
    },
}

impl From<String> for Refusal {
    fn from(message: String) -> Self {
        Refusal::Failed { message }
    }
}

impl From<&str> for Refusal {
    fn from(message: &str) -> Self {
        message.to_owned().into()
    }
}

#[tauri::command]
pub async fn capture(exe: String, progress: Channel<Step>) -> Result<Recording, Refusal> {
    let report = move |phase, seconds| {
        let _ = progress.send(Step { phase, seconds });
    };
    tauri::async_runtime::spawn_blocking(move || record(&exe, report))
        .await
        .map_err(err)?
}

#[tauri::command]
pub fn cancel_capture() {
    CANCELLED.store(true, Ordering::Relaxed);
}

fn record(exe: &str, report: impl Fn(Phase, u32)) -> Result<Recording, Refusal> {
    let _only_one = RECORDING
        .try_lock()
        .map_err(|_| "A recording is already running.")?;
    CANCELLED.store(false, Ordering::Relaxed);
    if !is_program_name(exe) {
        return Err("Choose the game’s .exe file.".into());
    }
    let tool = presentmon()?;
    report(Phase::Check, 0);
    if !crate::detect::running_exes().contains(&exe.to_ascii_lowercase()) {
        return Err(format!(
            "{exe} is not running. Start the game, get the scene ready, then record."
        )
        .into());
    }
    // One second is enough to learn whether Windows allows it, while Atrium is still in front.
    run(&tool, &arguments(exe, 0, 1), || Ok(()))?;

    report(Phase::Switch, 0);
    wait_for(exe)?;

    report(Phase::Settle, SETTLE_SECONDS);
    let started = Instant::now();
    let mut recording = false;
    let mut away_since = None;
    let mut game = None;
    let csv = run(
        &tool,
        &arguments(exe, SETTLE_SECONDS, RECORD_SECONDS),
        || {
            if !recording && started.elapsed().as_secs() >= SETTLE_SECONDS.into() {
                recording = true;
                report(Phase::Record, RECORD_SECONDS);
            }
            match front() {
                Some(program) if program.is(exe) => {
                    away_since = None;
                    game = Some(program);
                }
                Some(_) if away_since.get_or_insert_with(Instant::now).elapsed() > AWAY_LIMIT => {
                    return Err("You left the game before the recording ended, so nothing was saved. Stay in the game until the second tone.".into());
                }
                // Unknown for a moment, for example while Windows switches between windows.
                _ => {}
            }
            Ok(())
        },
    )?;

    report(Phase::Read, 0);
    Ok(describe(csv, game))
}

/// Adds the setup to the frames. It is read now, not taken from the last scan, because a driver
/// can be updated while Atrium is open.
fn describe(csv: String, game: Option<Front>) -> Recording {
    let pc = crate::specs::read();
    let (width, height) = game.as_ref().map_or((0, 0), |program| program.size);
    let path = game.map(|program| program.path);
    Recording {
        csv,
        width,
        height,
        refresh: pc.refresh,
        driver: pc.gpus.into_iter().find_map(|gpu| gpu.driver),
        windows: pc.os_version,
        game_build: path.as_deref().and_then(steam_build),
        game_changed: path.as_deref().and_then(changed),
    }
}

fn is_program_name(exe: &str) -> bool {
    exe.len() <= 255
        && exe.to_ascii_lowercase().ends_with(".exe")
        && exe.starts_with(char::is_alphanumeric)
        && exe
            .chars()
            .all(|c| c.is_alphanumeric() || " ._-()".contains(c))
}

fn presentmon() -> R<PathBuf> {
    let tool = std::env::current_exe()
        .map_err(err)?
        .with_file_name("PresentMon.exe");
    let bytes = fs::read(&tool)
        .map_err(|_| "PresentMon.exe is missing from Atrium's folder. Install Atrium again.")?;
    if digest(&bytes) != TOOL_HASH {
        return Err(
            "PresentMon.exe is not the copy that came with Atrium. Install Atrium again.".into(),
        );
    }
    Ok(tool)
}

fn arguments(exe: &str, delay: u32, seconds: u32) -> Vec<String> {
    let (delay, seconds) = (delay.to_string(), seconds.to_string());
    [
        "--process_name",
        exe,
        "--session_name",
        SESSION,
        "--stop_existing_session",
        "--delay",
        &delay,
        "--timed",
        &seconds,
        "--terminate_after_timed",
        "--v1_metrics",
        "--output_stdout",
        "--no_console_stats",
        "--no_track_input",
        "--no_track_gpu",
    ]
    .map(String::from)
    .to_vec()
}

fn command(tool: &Path) -> Command {
    let mut command = Command::new(tool);
    command
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null());
    command
}

fn cancelled() -> Result<(), Refusal> {
    match CANCELLED.load(Ordering::Relaxed) {
        true => Err(Refusal::Cancelled),
        false => Ok(()),
    }
}

/// Runs PresentMon to the end and returns its CSV. `watch` can end the recording early by
/// returning the reason, and so can the player.
fn run(
    tool: &Path,
    arguments: &[String],
    mut watch: impl FnMut() -> Result<(), Refusal>,
) -> Result<String, Refusal> {
    let mut child = command(tool)
        .args(arguments)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(err)?;
    let csv = drain(child.stdout.take());
    let notes = drain(child.stderr.take());
    let status = loop {
        if let Some(status) = child.try_wait().map_err(err)? {
            break status;
        }
        if let Err(reason) = cancelled().and_then(|()| watch()) {
            stop(tool, &mut child);
            return Err(reason);
        }
        thread::sleep(POLL);
    };
    let text = |reader: thread::JoinHandle<String>| reader.join().unwrap_or_default();
    outcome(status.success(), text(csv), &text(notes))
}

/// Reads a pipe on its own thread, because a full pipe would block PresentMon.
fn drain(pipe: Option<impl Read + Send + 'static>) -> thread::JoinHandle<String> {
    thread::spawn(move || {
        let mut bytes = Vec::new();
        if let Some(mut pipe) = pipe {
            let _ = pipe.read_to_end(&mut bytes);
        }
        String::from_utf8_lossy(&bytes).into_owned()
    })
}

/// Ends the trace session through PresentMon, so Windows does not keep recording in the
/// background. Ending the process alone would leave the session running until the next restart.
fn stop(tool: &Path, child: &mut Child) {
    let _ = command(tool)
        .args(["--session_name", SESSION, "--terminate_existing_session"])
        .output();
    let asked = Instant::now();
    while asked.elapsed() < STOP_LIMIT {
        if matches!(child.try_wait(), Ok(Some(_))) {
            return;
        }
        thread::sleep(POLL);
    }
    let _ = child.kill();
    let _ = child.wait();
}

/// The frames, or the reason there are none, from how PresentMon ended.
fn outcome(succeeded: bool, csv: String, notes: &str) -> Result<String, Refusal> {
    let notes = notes.to_lowercase();
    if notes.contains("access denied") {
        return Err(Refusal::Denied { account: account() });
    }
    if notes.contains("were lost") || notes.contains("overflowed present events") {
        return Err("Windows lost part of the timing data, so this run was not saved. Close other recording or monitoring tools and try again.".into());
    }
    if !succeeded && csv.lines().nth(1).is_none() {
        return Err(
            "PresentMon could not record. Close other recording or monitoring tools and try again."
                .into(),
        );
    }
    Ok(csv)
}

/// The signed-in account as Windows writes it, for the permission guide.
fn account() -> String {
    let part = |name| std::env::var(name).unwrap_or_default();
    format!("{}\\{}", part("USERDOMAIN"), part("USERNAME"))
}

/// Whether Windows lets this account record frame events.
#[derive(Debug, PartialEq, Serialize)]
pub struct Access {
    /// None when Windows doesn't say. The check at the start of a recording has the final word.
    allowed: Option<bool>,
    account: String,
}

/// Tells the page before the player has set up a scene. Read-only.
#[tauri::command]
pub async fn recording_access() -> R<Access> {
    let read = || Access {
        allowed: may_record(in_group(LOG_USERS), in_group(ADMINISTRATORS)),
        account: account(),
    };
    tauri::async_runtime::spawn_blocking(read)
        .await
        .map_err(err)
}

/// Windows lets both groups start a trace. Atrium normally runs without administrator rights, and
/// then an administrator needs the first group like everyone else.
fn may_record(log_user: Option<bool>, administrator: Option<bool>) -> Option<bool> {
    match (log_user, administrator) {
        (Some(true), _) | (_, Some(true)) => Some(true),
        (Some(false), Some(false)) => Some(false),
        _ => None,
    }
}

/// S-1-5-32-559, whatever Windows calls it in the player's language.
const LOG_USERS: WELL_KNOWN_SID_TYPE = WinBuiltinPerfLoggingUsersSid;
const ADMINISTRATORS: WELL_KNOWN_SID_TYPE = WinBuiltinAdministratorsSid;

/// Whether this session belongs to a group. Windows reads the groups at sign-in, so an account that
/// was only just added doesn't belong yet, just like in a recording.
fn in_group(group: WELL_KNOWN_SID_TYPE) -> Option<bool> {
    let mut sid = [0u64; (SECURITY_MAX_SID_SIZE as usize).div_ceil(8)];
    let mut size = std::mem::size_of_val(&sid) as u32;
    let mut member = 0;
    // SAFETY: `sid` is aligned and as large as any SID, and `size` says so. Without a token
    // Windows checks the one of this process.
    let read = unsafe {
        let sid = sid.as_mut_ptr().cast();
        CreateWellKnownSid(group, std::ptr::null_mut(), sid, &mut size) != 0
            && CheckTokenMembership(std::ptr::null_mut(), sid, &mut member) != 0
    };
    read.then_some(member != 0)
}

/// The program whose window is in front.
struct Front {
    path: PathBuf,
    size: (u32, u32),
}

impl Front {
    fn name(&self) -> String {
        let name = self.path.file_name().unwrap_or_default();
        name.to_string_lossy().into_owned()
    }

    fn is(&self, exe: &str) -> bool {
        self.name().eq_ignore_ascii_case(exe)
    }
}

/// None while Windows switches between windows, or when it does not name the program.
fn front() -> Option<Front> {
    use windows_sys::Win32::{
        Foundation::{CloseHandle, RECT},
        System::Threading::{
            OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
            PROCESS_QUERY_LIMITED_INFORMATION,
        },
        UI::WindowsAndMessaging::{GetClientRect, GetForegroundWindow, GetWindowThreadProcessId},
    };
    let mut path = [0u16; 1024];
    let mut length = path.len() as u32;
    let mut area = RECT {
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
    };
    // SAFETY: every pointer refers to a local that outlives its call, `length` is the size of
    // the buffer, and the process handle is closed before the result is used.
    let named = unsafe {
        let window = GetForegroundWindow();
        let mut id = 0;
        GetWindowThreadProcessId(window, &mut id);
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, id);
        if process.is_null() {
            return None;
        }
        let named =
            QueryFullProcessImageNameW(process, PROCESS_NAME_WIN32, path.as_mut_ptr(), &mut length);
        CloseHandle(process);
        GetClientRect(window, &mut area);
        named != 0
    };
    named.then(|| Front {
        path: OsString::from_wide(&path[..length as usize]).into(),
        size: (area.right as u32, area.bottom as u32),
    })
}

/// Waits until the player has switched to the game.
fn wait_for(exe: &str) -> Result<(), Refusal> {
    let asked = Instant::now();
    let mut seen = None;
    while asked.elapsed() < SWITCH_LIMIT {
        cancelled()?;
        if let Some(program) = front() {
            if program.is(exe) {
                return Ok(());
            }
            seen = Some(program.name());
        }
        thread::sleep(POLL);
    }
    let own = std::env::current_exe().ok();
    let own = own.as_ref().and_then(|path| path.file_name()?.to_str());
    Err(match seen {
        Some(other) if Some(other.as_str()) != own => format!(
            "{exe} never came to the front, so nothing was recorded. {other} was in front. If that is the game, select it here and record again."
        ),
        _ => format!(
            "{exe} never came to the front, so nothing was recorded. Switch to the game after you select Record."
        ),
    }
    .into())
}

/// The build Steam installed. Steam often updates a game without touching its program file, so
/// the file date alone would miss it.
fn steam_build(program: &Path) -> Option<String> {
    let folder = program.ancestors().find(|folder| {
        let parent = folder.parent().and_then(Path::file_name);
        parent.is_some_and(|name| name.eq_ignore_ascii_case("common"))
    })?;
    let name = folder.file_name()?.to_str()?;
    let library = folder.parent()?.parent()?;
    fs::read_dir(library).ok()?.flatten().find_map(|entry| {
        if !entry.file_name().to_str()?.starts_with("appmanifest_") {
            return None;
        }
        let manifest = fs::read_to_string(entry.path()).ok()?;
        let value = |key: &str| {
            manifest.lines().find_map(|line| {
                let mut quoted = line.split('"').skip(1).step_by(2);
                (quoted.next()? == key).then(|| quoted.next().map(String::from))?
            })
        };
        let matches = value("installdir")?.eq_ignore_ascii_case(name);
        matches.then(|| value("buildid"))?
    })
}

fn changed(program: &Path) -> Option<u64> {
    let time = fs::metadata(program).ok()?.modified().ok()?;
    Some(time.duration_since(UNIX_EPOCH).ok()?.as_secs())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_plain_program_names_reach_the_command_line() {
        for name in [
            "cs2.exe",
            "FortniteClient-Win64-Shipping.exe",
            "Game (1).EXE",
        ] {
            assert!(is_program_name(name), "{name}");
        }
        for name in [
            "",
            "cs2",
            "cs2.exe --restart_as_admin",
            "..\\cs2.exe",
            "--etl_file.exe",
            "a\"b.exe",
            "a\n.exe",
        ] {
            assert!(!is_program_name(name), "{name}");
        }
    }

    #[test]
    fn recording_never_asks_for_more_rights_and_replaces_its_own_leftovers() {
        let arguments = arguments("cs2.exe", 5, 30);
        assert!(!arguments.iter().any(|a| a.contains("admin")));
        assert!(arguments.contains(&"--stop_existing_session".into()));
        let after = |flag: &str| {
            let at = arguments.iter().position(|a| a == flag).unwrap();
            arguments[at + 1].as_str()
        };
        assert_eq!(after("--process_name"), "cs2.exe");
        assert_eq!(after("--session_name"), SESSION);
        assert_eq!((after("--delay"), after("--timed")), ("5", "30"));
    }

    /// The messages are the ones PresentMon 2.6.1 prints.
    #[test]
    fn presentmon_messages_become_reasons() {
        let csv = || String::from("Application,msBetweenPresents\r\ncs2.exe,10\r\n");
        let harmless = "warning: PresentMon requires elevated privilege in order to query processes that are\n         short-running or started on another account.";
        assert_eq!(outcome(true, csv(), harmless), Ok(csv()));
        // Complete frames count even if the exit code is unexpected.
        assert_eq!(outcome(false, csv(), ""), Ok(csv()));
        let denied = "error: failed to start trace session: access denied.\n       PresentMon requires either administrative privileges or to be run by a user in the\n       \"Performance Log Users\" user group.  View the readme for more details.\n";
        assert!(matches!(
            outcome(false, String::new(), denied),
            Err(Refusal::Denied { .. })
        ));
        for notes in [
            "warning: 12 ETW events were lost.",
            "warning: 1 ETW buffers were lost.",
            "warning: 3 overflowed present events detected. This could be due to a high-fps application.",
        ] {
            assert!(matches!(
                outcome(true, csv(), notes),
                Err(Refusal::Failed { message }) if message.contains("lost part")
            ));
        }
        assert!(matches!(
            outcome(false, String::new(), "error: unrecognized option"),
            Err(Refusal::Failed { .. })
        ));
    }

    #[test]
    fn the_page_can_tell_refusals_apart() {
        let json = |refusal: Refusal| serde_json::to_string(&refusal).unwrap();
        assert_eq!(json(Refusal::Cancelled), r#"{"kind":"cancelled"}"#);
        assert_eq!(json("No.".into()), r#"{"kind":"failed","message":"No."}"#);
        let account = "PC\\me".to_owned();
        assert_eq!(
            json(Refusal::Denied { account }),
            r#"{"kind":"denied","account":"PC\\me"}"#
        );
    }

    #[test]
    fn either_group_may_record_and_a_gap_is_not_a_no() {
        let (yes, no) = (Some(true), Some(false));
        assert_eq!(may_record(yes, no), yes);
        assert_eq!(
            may_record(no, yes),
            yes,
            "Atrium was started as administrator"
        );
        assert_eq!(may_record(yes, None), yes);
        assert_eq!(may_record(no, no), no);
        assert_eq!(may_record(None, no), None);
        assert_eq!(may_record(no, None), None);
    }

    #[test]
    fn groups_are_read_from_the_signed_in_session() {
        use windows_sys::Win32::Security::{WinNullSid, WinWorldSid};
        assert_eq!(in_group(WinWorldSid), Some(true), "everyone");
        assert_eq!(in_group(WinNullSid), Some(false), "nobody");
        assert_eq!(in_group(-1), None, "not a group");
        assert!(in_group(LOG_USERS).is_some());
    }

    #[test]
    fn recording_access_keeps_its_agreed_shape() {
        let access = |allowed| Access {
            allowed,
            account: "PC\\me".into(),
        };
        let json = |allowed| serde_json::to_string(&access(allowed)).unwrap();
        assert_eq!(json(None), r#"{"allowed":null,"account":"PC\\me"}"#);
        assert_eq!(json(Some(false)), r#"{"allowed":false,"account":"PC\\me"}"#);
        let read = tauri::async_runtime::block_on(recording_access()).unwrap();
        assert!(read.account.contains('\\'));
    }

    #[test]
    fn leaving_early_ends_the_recording() {
        // PowerShell stands in for PresentMon: it runs for a minute unless it is stopped.
        let wait = ["-NoProfile", "-Command", "Start-Sleep 60"].map(String::from);
        let started = Instant::now();
        let result = run(Path::new("powershell.exe"), &wait, || Err("Left.".into()));
        assert_eq!(result, Err("Left.".into()));
        assert!(started.elapsed() < Duration::from_secs(30));
    }

    #[test]
    fn steam_builds_come_from_the_game_that_is_running() {
        let library = std::env::temp_dir().join(format!("atrium-steam-{}", std::process::id()));
        let program = library.join("common/Counter-Strike Global Offensive/game/bin/cs2.exe");
        fs::create_dir_all(program.parent().unwrap()).unwrap();
        fs::write(&program, "").unwrap();
        for (id, folder, build) in [
            (440, "Team Fortress 2", 1),
            (730, "Counter-Strike Global Offensive", 21_234_567),
        ] {
            let manifest = format!(
                "\"AppState\"\n{{\n\t\"appid\"\t\t\"{id}\"\n\t\"installdir\"\t\t\"{folder}\"\n\t\"buildid\"\t\t\"{build}\"\n\t\"TargetBuildID\"\t\t\"0\"\n}}\n"
            );
            fs::write(library.join(format!("appmanifest_{id}.acf")), manifest).unwrap();
        }
        assert_eq!(steam_build(&program).as_deref(), Some("21234567"));
        assert!(changed(&program).is_some());
        assert_eq!(steam_build(Path::new("C:\\Games\\game.exe")), None);
        fs::remove_dir_all(library).unwrap();
    }

    /// The names are the ones the page reads. Only reads this PC.
    #[test]
    fn a_recording_carries_the_setup_it_ran_on() {
        let path = std::env::current_exe().unwrap();
        let game = Front {
            path,
            size: (1920, 1080),
        };
        let recording = serde_json::to_value(describe("frames".into(), Some(game))).unwrap();
        assert_eq!(recording["csv"], "frames");
        assert_eq!(recording["width"], 1920);
        assert_eq!(recording["height"], 1080);
        assert!(recording["refresh"].as_u64().unwrap() > 0);
        assert!(recording["windows"].is_string());
        assert!(recording["gameChanged"].as_u64().unwrap() > 0);
        for unknown_here in ["driver", "gameBuild"] {
            assert!(recording.get(unknown_here).is_some(), "{unknown_here}");
        }
        let unseen = describe(String::new(), None);
        assert_eq!((unseen.width, unseen.game_changed), (0, None));
    }

    #[test]
    fn looking_at_the_front_window_never_fails() {
        if let Some(program) = front() {
            assert!(program.is(&program.name().to_uppercase()));
            assert!(!program.is("not-a-program.exe"));
        }
    }
}
