//! What's installed and where: Steam, Epic, the Windows uninstall list, known folders,
//! the primary screen, CPU cores, and running processes. Read-only. Other platforms get an empty PC
//! so the engine tests run on macOS.

use crate::catalog::{Game, Vars};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

/// One snapshot of the PC, taken per scan or action.
#[derive(Default)]
pub struct Pc {
    pub library: crate::discovery::Library,
    pub custom: HashMap<String, PathBuf>,
    /// Path tokens that exist on this PC, e.g. "documents" -> C:\Users\me\Documents.
    pub roots: HashMap<&'static str, PathBuf>,
    pub vars: Vars,
    /// Lowercase exe names of running processes.
    pub running: HashSet<String>,
    pub steam_libraries: Vec<PathBuf>,
    /// (AppName, DisplayName, InstallLocation) from Epic's launcher manifests.
    pub epic: Vec<(String, String, PathBuf)>,
    /// (DisplayName, InstallLocation) from the Windows uninstall list.
    pub uninstall: Vec<(String, Option<PathBuf>)>,
}

impl Pc {
    /// Where a game is installed and which launcher says so (None = the game's own launcher).
    /// Config-folder checks live in the engine.
    pub fn install_location(&self, game: &Game) -> Option<(PathBuf, Option<&'static str>)> {
        if let Some(id) = game.find.steam {
            for lib in &self.steam_libraries {
                let manifest = lib.join("steamapps").join(format!("appmanifest_{id}.acf"));
                if let Ok(text) = std::fs::read_to_string(&manifest) {
                    let dir = vdf_value(&text, "installdir").unwrap_or_default();
                    return Some((
                        lib.join("steamapps").join("common").join(dir),
                        Some("steam"),
                    ));
                }
            }
        }
        if let Some(name) = &game.find.epic {
            let hit = self.epic.iter().find(|(app, display, _)| {
                app.eq_ignore_ascii_case(name) || display.eq_ignore_ascii_case(name)
            });
            if let Some((_, _, location)) = hit {
                return Some((location.clone(), Some("epic")));
            }
        }
        if let Some(name) = &game.find.uninstall {
            if let Some((_, location)) = self
                .uninstall
                .iter()
                .find(|(display, _)| display.eq_ignore_ascii_case(name))
            {
                // Some installers leave InstallLocation blank; the game is still there.
                return Some((location.clone().unwrap_or_default(), None));
            }
        }
        self.custom.get(&game.slug).cloned().map(|p| (p, None))
    }

    pub fn is_running(&self, game: &Game) -> bool {
        self.process_running(&game.process)
    }

    /// True when any exe from a game's `process` list (games/*.json) is in this snapshot.
    /// Snapshot names are lowercase; catalog names are compared the same way.
    pub fn process_running(&self, process: &[String]) -> bool {
        process.iter().any(|p| self.running.contains(&exe_key(p)))
    }
}

/// Why a running game's settings file can't be written, and what to do about it.
pub fn close_before_applying(name: &str) -> String {
    format!("Close {name} first. Its settings can't change while the game is running.")
}

/// Lowercase exe name, the form `running_exes` stores.
fn exe_key(name: &str) -> String {
    name.to_ascii_lowercase()
}

/// Lowercase exe names of processes running right now. Empty off Windows.
pub fn running_exes() -> HashSet<String> {
    #[cfg(windows)]
    {
        windows::running_processes()
    }
    #[cfg(not(windows))]
    {
        HashSet::new()
    }
}

/// A screen the desktop is on: its mode now, the best it can do, and the graphics adapter behind it.
#[derive(Debug, Clone, Default)]
pub struct Screen {
    /// The one Windows calls the main display. Most games open on it.
    pub main: bool,
    /// The monitor's own name, such as "LG ULTRAGEAR". None when it has none or shares this desktop.
    pub name: Option<String>,
    /// Exactly one monitor shows this desktop. False when it is duplicated on another one, and when
    /// Windows doesn't say.
    pub one_monitor: bool,
    pub width: u32,
    pub height: u32,
    /// Whole hertz the way monitors are sold: 143.98 reads as 144.
    pub refresh: Option<u32>,
    /// The fastest rate Windows lists at this resolution. None unless a real graphics card drives
    /// the screen: virtual displays (Parsec, game streaming) list rates no monitor shows.
    pub max_refresh: Option<u32>,
    /// Part of the PC, like a laptop's panel, so no cable to plug in elsewhere.
    pub built_in: bool,
    pub adapter: Adapter,
}

#[derive(Debug, Clone, Default)]
pub struct Adapter {
    pub name: String,
    /// Hardware id, e.g. `PCI\VEN_10DE&DEV_2786`.
    pub id: String,
}

impl Adapter {
    /// True for a card on the PCI bus, from a company that makes them, running that company's
    /// driver. Remote sessions, virtual displays and hypervisors all report something else.
    pub fn is_graphics_card(&self) -> bool {
        let id = self.id.to_ascii_uppercase();
        !self.is_basic_display()
            && ["10DE", "1002", "8086"] // NVIDIA, AMD, Intel
                .iter()
                .any(|vendor| id.starts_with(&format!("PCI\\VEN_{vendor}&")))
    }

    /// Windows' own fallback, in use when the graphics card has no driver.
    pub fn is_basic_display(&self) -> bool {
        self.name.starts_with("Microsoft Basic Display")
    }
}

/// The CPU's core counts.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Cores {
    pub physical: u32,
    pub logical: u32,
    /// The P-cores on Intel hybrid CPUs, every core elsewhere.
    pub performance: u32,
}

/// The primary screen, or None when Windows reports no active one.
pub fn screen() -> Option<Screen> {
    #[cfg(windows)]
    {
        windows::screen()
    }
    #[cfg(not(windows))]
    {
        None
    }
}

/// Every screen the desktop is on. Duplicated monitors count as one.
pub fn screens() -> Vec<Screen> {
    #[cfg(windows)]
    {
        windows::screens()
    }
    #[cfg(not(windows))]
    {
        Vec::new()
    }
}

pub fn cores() -> Option<Cores> {
    #[cfg(windows)]
    {
        windows::cores()
    }
    #[cfg(not(windows))]
    {
        None
    }
}

/// What game settings are filled in with.
pub(crate) fn vars(screen: Option<Screen>, cores: Option<Cores>) -> Vars {
    // Only a screen on a real graphics card lists its rates. Parsec, Remote Desktop and USB
    // displays describe themselves, and a game set up for them would stay that way at the desk.
    let monitor = screen.filter(|screen| screen.max_refresh.is_some());
    let mut vars = Vars {
        // The monitor's best rate, not the desktop's current one. The catalog promises "your
        // monitor's full refresh rate", and a game capped at 60 because the desktop was set wrong
        // would stay capped after the desktop is fixed.
        refresh: monitor.as_ref().and_then(|screen| screen.max_refresh),
        width: monitor.as_ref().map(|screen| screen.width),
        height: monitor.as_ref().map(|screen| screen.height),
        ..Vars::default()
    };
    if let Some(cores) = cores {
        vars.cores = cores.physical;
        vars.threads = cores.logical;
        vars.pcores = cores.performance;
    }
    vars
}

/// Windows lists whole hertz and drops the fraction, so 143.98 arrives as 143 and 59.94 as 59.
/// Monitors are sold in multiples of 5 or 12, so a rate one short of a multiple is that multiple.
fn marketed_rate(hz: u32) -> u32 {
    let sold = |hz: u32| hz.is_multiple_of(5) || hz.is_multiple_of(12);
    if !sold(hz) && sold(hz + 1) {
        hz + 1
    } else {
        hz
    }
}

/// How many cores are full performance cores, from the efficiency class of each. Intel's E-cores
/// are a slower design. AMD's compact cores are the same design at lower clocks, and leaving them
/// out would treat a six-core Ryzen with two large cores as a dual core.
fn performance_cores(classes: &[u8], amd: bool) -> u32 {
    let top = classes.iter().max();
    classes.iter().filter(|c| amd || Some(*c) == top).count() as u32
}

/// The quoted values on a VDF line, e.g. `"path"  "D:\\SteamLibrary"` -> ["path", "D:\SteamLibrary"].
fn vdf_tokens(line: &str) -> Vec<String> {
    line.split('"')
        .skip(1)
        .step_by(2)
        .map(|t| t.replace("\\\\", "\\"))
        .collect()
}

fn vdf_value(text: &str, key: &str) -> Option<String> {
    text.lines().find_map(|l| match vdf_tokens(l).as_slice() {
        [k, v] if k.eq_ignore_ascii_case(key) => Some(v.clone()),
        _ => None,
    })
}

/// Every Steam library folder, from libraryfolders.vdf (covers games on other drives).
#[cfg_attr(not(windows), allow(dead_code))] // used by the Windows probe and the tests
pub fn steam_libraries(steam: &Path) -> Vec<PathBuf> {
    let mut libs = vec![steam.to_path_buf()];
    if let Ok(text) = std::fs::read_to_string(steam.join("steamapps").join("libraryfolders.vdf")) {
        for line in text.lines() {
            if let [k, v] = vdf_tokens(line).as_slice() {
                if k.eq_ignore_ascii_case("path")
                    && !libs.iter().any(|l| l.as_os_str().eq_ignore_ascii_case(v))
                {
                    libs.push(PathBuf::from(v));
                }
            }
        }
    }
    libs
}

/// userdata folder of the most recently signed-in Steam account (not just the first one).
#[cfg_attr(not(windows), allow(dead_code))]
pub fn steam_userdata(steam: &Path) -> Option<PathBuf> {
    let userdata = steam.join("userdata");
    if let Ok(text) = std::fs::read_to_string(steam.join("config").join("loginusers.vdf")) {
        let mut current: Option<u64> = None;
        for line in text.lines() {
            match vdf_tokens(line).as_slice() {
                [id] if id.len() == 17 && id.starts_with("7656119") => current = id.parse().ok(),
                [k, v] if k.eq_ignore_ascii_case("MostRecent") && v == "1" => {
                    // userdata folders use the 32-bit account id: SteamID64 minus the base.
                    let dir = current
                        .and_then(|id| id.checked_sub(76_561_197_960_265_728))
                        .map(|a| userdata.join(a.to_string()));
                    if let Some(dir) = dir.filter(|d| d.is_dir()) {
                        return Some(dir);
                    }
                }
                _ => {}
            }
        }
    }
    std::fs::read_dir(&userdata)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .find(|p| {
            p.is_dir()
                && p.file_name().is_some_and(|n| {
                    n != "0" && n.to_string_lossy().chars().all(|c| c.is_ascii_digit())
                })
        })
}

#[cfg(windows)]
mod windows {
    use super::*;
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use windows_sys::core::GUID;
    use windows_sys::Win32::Devices::Display::{
        DisplayConfigGetDeviceInfo, GetDisplayConfigBufferSizes, QueryDisplayConfig,
        DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME, DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME,
        DISPLAYCONFIG_MODE_INFO, DISPLAYCONFIG_MODE_INFO_TYPE_TARGET,
        DISPLAYCONFIG_OUTPUT_TECHNOLOGY_DISPLAYPORT_EMBEDDED,
        DISPLAYCONFIG_OUTPUT_TECHNOLOGY_INTERNAL, DISPLAYCONFIG_OUTPUT_TECHNOLOGY_LVDS,
        DISPLAYCONFIG_OUTPUT_TECHNOLOGY_UDI_EMBEDDED, DISPLAYCONFIG_PATH_INFO,
        DISPLAYCONFIG_SOURCE_DEVICE_NAME, DISPLAYCONFIG_TARGET_DEVICE_NAME, QDC_ONLY_ACTIVE_PATHS,
        QDC_VIRTUAL_REFRESH_RATE_AWARE,
    };
    use windows_sys::Win32::Foundation::ERROR_INSUFFICIENT_BUFFER;
    use windows_sys::Win32::Graphics::Gdi::{
        EnumDisplayDevicesW, EnumDisplaySettingsW, DEVMODEW, DISPLAY_DEVICEW,
    };
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
    use winreg::RegKey;

    impl Pc {
        pub fn probe() -> Pc {
            let mut pc = Pc {
                vars: vars(screen(), cores()),
                running: running_processes(),
                ..Pc::default()
            };
            use windows_sys::Win32::UI::Shell::{
                FOLDERID_Documents, FOLDERID_LocalAppData, FOLDERID_RoamingAppData,
                FOLDERID_SavedGames,
            };
            for (token, id) in [
                ("localappdata", &FOLDERID_LocalAppData),
                ("appdata", &FOLDERID_RoamingAppData),
                ("documents", &FOLDERID_Documents), // follows OneDrive redirection
                ("savedgames", &FOLDERID_SavedGames),
            ] {
                if let Some(p) = known_folder(id) {
                    pc.roots.insert(token, p);
                }
            }
            if let Some(steam) = steam_root() {
                pc.steam_libraries = steam_libraries(&steam);
                if let Some(u) = steam_userdata(&steam) {
                    pc.roots.insert("steamuserdata", u);
                }
            }
            pc.epic = epic_installs();
            pc.uninstall = uninstall_list();
            pc
        }
    }

    fn known_folder(id: &GUID) -> Option<PathBuf> {
        use windows_sys::Win32::System::Com::CoTaskMemFree;
        use windows_sys::Win32::UI::Shell::SHGetKnownFolderPath;
        let mut raw = std::ptr::null_mut();
        // SAFETY: documented out-pointer API; the buffer is freed with CoTaskMemFree either way.
        unsafe {
            let ok =
                SHGetKnownFolderPath(id, 0, std::ptr::null_mut(), &mut raw) == 0 && !raw.is_null();
            let path = ok.then(|| {
                let len = (0..).take_while(|&i| *raw.add(i) != 0).count();
                PathBuf::from(OsString::from_wide(std::slice::from_raw_parts(raw, len)))
            });
            CoTaskMemFree(raw as _);
            path
        }
    }

    fn steam_root() -> Option<PathBuf> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey("Software\\Valve\\Steam")
            .ok();
        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE)
            .open_subkey("SOFTWARE\\WOW6432Node\\Valve\\Steam")
            .ok();
        let path: String = hkcu
            .and_then(|k| k.get_value("SteamPath").ok())
            .or_else(|| hklm.and_then(|k| k.get_value("InstallPath").ok()))?;
        Some(PathBuf::from(path.replace('/', "\\"))).filter(|p| p.is_dir())
    }

    fn epic_installs() -> Vec<(String, String, PathBuf)> {
        let data = std::env::var_os("ProgramData")
            .map(PathBuf::from)
            .unwrap_or_else(|| "C:\\ProgramData".into());
        let dir = data.join("Epic\\EpicGamesLauncher\\Data\\Manifests");
        let Ok(entries) = std::fs::read_dir(dir) else {
            return Vec::new();
        };
        entries
            .flatten()
            .filter(|e| {
                e.path()
                    .extension()
                    .is_some_and(|x| x.eq_ignore_ascii_case("item"))
            })
            .filter_map(|e| {
                let item: serde_json::Value =
                    serde_json::from_slice(&std::fs::read(e.path()).ok()?).ok()?;
                let field = |k: &str| item.get(k)?.as_str().map(String::from);
                Some((
                    field("AppName")?,
                    field("DisplayName").unwrap_or_default(),
                    PathBuf::from(field("InstallLocation")?),
                ))
            })
            .collect()
    }

    fn uninstall_list() -> Vec<(String, Option<PathBuf>)> {
        let mut out = Vec::new();
        for (hive, path) in [
            (
                HKEY_LOCAL_MACHINE,
                "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
            ),
            (
                HKEY_LOCAL_MACHINE,
                "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
            ),
            (
                HKEY_CURRENT_USER,
                "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall",
            ),
        ] {
            let Ok(root) = RegKey::predef(hive).open_subkey(path) else {
                continue;
            };
            for name in root.enum_keys().flatten() {
                let Ok(app) = root.open_subkey(&name) else {
                    continue;
                };
                let Ok(display) = app.get_value::<String, _>("DisplayName") else {
                    continue;
                };
                let location = app
                    .get_value::<String, _>("InstallLocation")
                    .ok()
                    .map(|s| PathBuf::from(s.trim().trim_matches('"')))
                    .filter(|p| !p.as_os_str().is_empty());
                out.push((display, location));
            }
        }
        out
    }

    /// UTF-16 up to the first NUL.
    fn text(wide: &[u16]) -> String {
        let len = wide.iter().position(|&c| c == 0).unwrap_or(wide.len());
        String::from_utf16_lossy(&wide[..len])
    }

    pub(super) fn screen() -> Option<Screen> {
        read_screen(&active_devices().find(is_main)?)
    }

    pub(super) fn screens() -> Vec<Screen> {
        active_devices()
            .filter_map(|device| read_screen(&device))
            .collect()
    }

    fn read_screen(device: &DISPLAY_DEVICEW) -> Option<Screen> {
        use windows_sys::Win32::Graphics::Gdi::{DM_INTERLACED, ENUM_CURRENT_SETTINGS};
        let now = mode(&device.DeviceName, ENUM_CURRENT_SETTINGS)?;
        let adapter = Adapter {
            name: text(&device.DeviceString),
            id: text(&device.DeviceID),
        };
        // 0 and 1 mean "the hardware's default rate".
        let listed_rate = |hz: u32| (hz > 1).then(|| marketed_rate(hz));
        let signals = signals(&device.DeviceName);
        // Duplicated screens share one desktop. The fastest is the one to compare.
        let refresh = signals
            .iter()
            .filter_map(|signal| signal.rate)
            .max()
            .or(listed_rate(now.dmDisplayFrequency));
        let size = |m: &DEVMODEW| (m.dmPelsWidth, m.dmPelsHeight, m.dmBitsPerPel);
        let max_refresh = adapter
            .is_graphics_card()
            .then(|| {
                (0..MOST_MODES)
                    .map_while(|i| mode(&device.DeviceName, i))
                    .filter(|m| size(m) == size(&now))
                    // SAFETY: display modes use the display flags half of this union.
                    .filter(|m| unsafe { m.Anonymous2.dmDisplayFlags } & DM_INTERLACED == 0)
                    .filter_map(|m| listed_rate(m.dmDisplayFrequency))
                    .max()
            })
            .flatten()
            .map(|fastest| fastest.max(refresh.unwrap_or(0)));
        let only = match &signals[..] {
            [signal] => Some(signal),
            _ => None,
        };
        Some(Screen {
            main: is_main(device),
            name: only.and_then(|signal| signal.monitor.clone()),
            one_monitor: only.is_some(),
            width: now.dmPelsWidth,
            height: now.dmPelsHeight,
            refresh,
            max_refresh,
            built_in: !signals.is_empty() && signals.iter().all(|signal| signal.built_in),
            adapter,
        })
    }

    /// Far more than any driver lists; stops the walk if one never says "no more".
    const MOST_MODES: u32 = 8192;

    fn is_main(device: &DISPLAY_DEVICEW) -> bool {
        use windows_sys::Win32::Graphics::Gdi::DISPLAY_DEVICE_PRIMARY_DEVICE;
        device.StateFlags & DISPLAY_DEVICE_PRIMARY_DEVICE != 0
    }

    /// The display outputs that are part of the desktop.
    fn active_devices() -> impl Iterator<Item = DISPLAY_DEVICEW> {
        use windows_sys::Win32::Graphics::Gdi::DISPLAY_DEVICE_ATTACHED_TO_DESKTOP;
        (0..)
            .map_while(|i| {
                // SAFETY: a zeroed DISPLAY_DEVICEW with cb set is the documented way to call this.
                unsafe {
                    let mut device: DISPLAY_DEVICEW = std::mem::zeroed();
                    device.cb = std::mem::size_of::<DISPLAY_DEVICEW>() as u32;
                    (EnumDisplayDevicesW(std::ptr::null(), i, &mut device, 0) != 0)
                        .then_some(device)
                }
            })
            .filter(|device| device.StateFlags & DISPLAY_DEVICE_ATTACHED_TO_DESKTOP != 0)
    }

    fn mode(device: &[u16; 32], index: u32) -> Option<DEVMODEW> {
        // SAFETY: a zeroed DEVMODEW with dmSize set is the documented way to call this.
        unsafe {
            let mut mode: DEVMODEW = std::mem::zeroed();
            mode.dmSize = std::mem::size_of::<DEVMODEW>() as u16;
            (EnumDisplaySettingsW(device.as_ptr(), index, &mut mode) != 0).then_some(mode)
        }
    }

    /// What a screen is really sent.
    struct Signal {
        rate: Option<u32>,
        built_in: bool,
        /// The name of the monitor that gets it.
        monitor: Option<String>,
    }

    /// The signal to each screen that shows this desktop. DEVMODE drops the fraction, and on
    /// laptops with dynamic refresh rate it gives the lower rate Windows tells apps.
    fn signals(device: &[u16; 32]) -> Vec<Signal> {
        // Windows 10 rejects the second flag, so ask again without it.
        let layout = display_paths(QDC_ONLY_ACTIVE_PATHS | QDC_VIRTUAL_REFRESH_RATE_AWARE)
            .or_else(|| display_paths(QDC_ONLY_ACTIVE_PATHS));
        let Some((paths, modes)) = layout else {
            return Vec::new();
        };
        paths
            .iter()
            .filter(|path| source_name(path).is_some_and(|name| text(&name) == text(device)))
            .map(|path| Signal {
                rate: signal_rate(path, &modes),
                built_in: matches!(
                    path.targetInfo.outputTechnology,
                    DISPLAYCONFIG_OUTPUT_TECHNOLOGY_INTERNAL
                        | DISPLAYCONFIG_OUTPUT_TECHNOLOGY_LVDS
                        | DISPLAYCONFIG_OUTPUT_TECHNOLOGY_DISPLAYPORT_EMBEDDED
                        | DISPLAYCONFIG_OUTPUT_TECHNOLOGY_UDI_EMBEDDED
                ),
                monitor: monitor_name(path),
            })
            .collect()
    }

    fn signal_rate(
        path: &DISPLAYCONFIG_PATH_INFO,
        modes: &[DISPLAYCONFIG_MODE_INFO],
    ) -> Option<u32> {
        // SAFETY: infoType says which half of each union Windows filled in.
        let rate = unsafe {
            let mode = modes.get(path.targetInfo.Anonymous.modeInfoIdx as usize)?;
            (mode.infoType == DISPLAYCONFIG_MODE_INFO_TYPE_TARGET)
                .then(|| mode.Anonymous.targetMode.targetVideoSignalInfo.vSyncFreq)?
        };
        (rate.Numerator > 0 && rate.Denominator > 0)
            .then(|| (f64::from(rate.Numerator) / f64::from(rate.Denominator)).round() as u32)
    }

    fn display_paths(
        flags: u32,
    ) -> Option<(Vec<DISPLAYCONFIG_PATH_INFO>, Vec<DISPLAYCONFIG_MODE_INFO>)> {
        // The layout can change between the two calls, which Windows reports as a short buffer.
        for _ in 0..3 {
            let (mut path_count, mut mode_count) = (0, 0);
            // SAFETY: both arrays hold as many zeroed plain structs as the counts say.
            unsafe {
                if GetDisplayConfigBufferSizes(flags, &mut path_count, &mut mode_count) != 0 {
                    return None;
                }
                let mut paths = vec![std::mem::zeroed(); path_count as usize];
                let mut modes = vec![std::mem::zeroed(); mode_count as usize];
                match QueryDisplayConfig(
                    flags,
                    &mut path_count,
                    paths.as_mut_ptr(),
                    &mut mode_count,
                    modes.as_mut_ptr(),
                    std::ptr::null_mut(),
                ) {
                    0 => {
                        paths.truncate(path_count as usize);
                        modes.truncate(mode_count as usize);
                        return Some((paths, modes));
                    }
                    ERROR_INSUFFICIENT_BUFFER => {}
                    _ => return None,
                }
            }
        }
        None
    }

    /// The `\\.\DISPLAY1` name behind a display path.
    fn source_name(path: &DISPLAYCONFIG_PATH_INFO) -> Option<[u16; 32]> {
        // SAFETY: a zeroed request with its header filled in is the documented way to call this.
        unsafe {
            let mut request: DISPLAYCONFIG_SOURCE_DEVICE_NAME = std::mem::zeroed();
            request.header.r#type = DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME;
            request.header.size = std::mem::size_of_val(&request) as u32;
            request.header.adapterId = path.sourceInfo.adapterId;
            request.header.id = path.sourceInfo.id;
            (DisplayConfigGetDeviceInfo(&mut request.header) == 0)
                .then_some(request.viewGdiDeviceName)
        }
    }

    /// What the monitor at the end of a display path calls itself. Built-in panels often don't.
    fn monitor_name(path: &DISPLAYCONFIG_PATH_INFO) -> Option<String> {
        // SAFETY: a zeroed request with its header filled in is the documented way to call this.
        let name = unsafe {
            let mut request: DISPLAYCONFIG_TARGET_DEVICE_NAME = std::mem::zeroed();
            request.header.r#type = DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME;
            request.header.size = std::mem::size_of_val(&request) as u32;
            request.header.adapterId = path.targetInfo.adapterId;
            request.header.id = path.targetInfo.id;
            (DisplayConfigGetDeviceInfo(&mut request.header) == 0)
                .then(|| text(&request.monitorFriendlyDeviceName))?
        };
        Some(name.trim().to_owned()).filter(|name| !name.is_empty())
    }

    /// Physical cores, logical processors and performance cores from the CPU's own topology.
    pub(super) fn cores() -> Option<Cores> {
        use windows_sys::Win32::System::SystemInformation::{
            GetLogicalProcessorInformationEx, RelationProcessorCore,
            SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX,
        };
        let mut len = 0u32;
        let mut classes = Vec::new();
        let mut logical = 0;
        // SAFETY: the first call only reports the buffer size; the second fills an aligned buffer
        // that big. Fields are read through raw pointers because a core's record is shorter than
        // the union it sits in.
        unsafe {
            GetLogicalProcessorInformationEx(RelationProcessorCore, std::ptr::null_mut(), &mut len);
            let mut buf = vec![0u64; (len as usize).div_ceil(8)];
            if len == 0
                || GetLogicalProcessorInformationEx(
                    RelationProcessorCore,
                    buf.as_mut_ptr().cast(),
                    &mut len,
                ) == 0
            {
                return None;
            }
            let mut at = 0usize;
            while at < len as usize {
                let record = buf.as_ptr().cast::<u8>().add(at)
                    as *const SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX;
                let core = std::ptr::addr_of!((*record).Anonymous.Processor);
                classes.push((*core).EfficiencyClass);
                // A core always belongs to one processor group, so one mask covers it.
                logical += (*core).GroupMask[0].Mask.count_ones();
                match (*record).Size {
                    0 => return None, // would never advance
                    size => at += size as usize,
                }
            }
        }
        Some(Cores {
            physical: classes.len() as u32,
            logical,
            performance: performance_cores(&classes, is_amd()),
        })
    }

    fn is_amd() -> bool {
        RegKey::predef(HKEY_LOCAL_MACHINE)
            .open_subkey("HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0")
            .and_then(|cpu| cpu.get_value::<String, _>("VendorIdentifier"))
            .is_ok_and(|vendor| vendor == "AuthenticAMD")
    }

    pub(super) fn running_processes() -> HashSet<String> {
        use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
        use windows_sys::Win32::System::Diagnostics::ToolHelp::{
            CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
            TH32CS_SNAPPROCESS,
        };
        let mut out = HashSet::new();
        // SAFETY: standard ToolHelp snapshot walk; the handle is closed before returning.
        unsafe {
            let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if snap == INVALID_HANDLE_VALUE {
                return out;
            }
            let mut entry: PROCESSENTRY32W = std::mem::zeroed();
            entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
            let mut more = Process32FirstW(snap, &mut entry) != 0;
            while more {
                let len = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                out.insert(super::exe_key(&String::from_utf16_lossy(
                    &entry.szExeFile[..len],
                )));
                more = Process32NextW(snap, &mut entry) != 0;
            }
            CloseHandle(snap);
        }
        out
    }
}

#[cfg(not(windows))]
impl Pc {
    /// Nothing to detect off Windows; the app only ships for Windows.
    pub fn probe() -> Pc {
        Pc::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("chamber-detect-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn steam_libraries_include_other_drives() {
        let steam = temp("libs");
        std::fs::create_dir_all(steam.join("steamapps")).unwrap();
        std::fs::write(
            steam.join("steamapps/libraryfolders.vdf"),
            "\"libraryfolders\"\n{\n\t\"0\"\n\t{\n\t\t\"path\"\t\t\"C:\\\\Program Files (x86)\\\\Steam\"\n\t}\n\t\"1\"\n\t{\n\t\t\"path\"\t\t\"D:\\\\SteamLibrary\"\n\t}\n}\n",
        )
        .unwrap();
        let libs = steam_libraries(&steam);
        assert!(libs.contains(&PathBuf::from("D:\\SteamLibrary")));
        assert!(libs.contains(&PathBuf::from("C:\\Program Files (x86)\\Steam")));
        std::fs::remove_dir_all(steam).unwrap();
    }

    #[test]
    fn steam_userdata_follows_the_most_recent_login() {
        let steam = temp("users");
        for id in ["11111111", "22222222"] {
            std::fs::create_dir_all(steam.join("userdata").join(id)).unwrap();
        }
        std::fs::create_dir_all(steam.join("config")).unwrap();
        // 76561197982487950 - 76561197960265728 = 22222222 (MostRecent); the other is 11111111.
        std::fs::write(
            steam.join("config/loginusers.vdf"),
            "\"users\"\n{\n\t\"76561197971376839\"\n\t{\n\t\t\"MostRecent\"\t\t\"0\"\n\t}\n\t\"76561197982487950\"\n\t{\n\t\t\"MostRecent\"\t\t\"1\"\n\t}\n}\n",
        )
        .unwrap();
        assert_eq!(
            steam_userdata(&steam),
            Some(steam.join("userdata/22222222"))
        );
        std::fs::remove_dir_all(steam).unwrap();
    }

    fn game(slug: &str, name: &str, process: &[&str]) -> Game {
        serde_json::from_value(serde_json::json!({
            "slug": slug,
            "name": name,
            "tile": "TG",
            "launcher": "other",
            "process": process,
        }))
        .unwrap()
    }

    #[test]
    fn a_running_exe_matches_only_the_game_that_lists_it() {
        let cs = game("cs2", "Counter-Strike 2", &["cs2.exe"]);
        let fortnite = game(
            "fortnite",
            "Fortnite",
            &["FortniteClient-Win64-Shipping.exe"],
        );
        let quiet = game("quiet", "Quiet", &[]);
        assert!(!Pc::default().is_running(&cs));

        // Snapshot names are lowercase. Catalog names keep the casing from games/*.json.
        let pc = Pc {
            running: HashSet::from(["cs2.exe".into(), "steam.exe".into()]),
            ..Pc::default()
        };
        assert!(pc.is_running(&cs));
        assert!(!pc.is_running(&fortnite), "another game's exe");
        assert!(!pc.is_running(&quiet), "no process list never matches");
        assert!(
            !pc.process_running(&["cs2_helper.exe".into()]),
            "names have to match the whole exe"
        );

        let either = game(
            "call-of-duty",
            "Call of Duty",
            &["cod.exe", "ModernWarfare.exe"],
        );
        let second = Pc {
            running: HashSet::from(["modernwarfare.exe".into()]),
            ..Pc::default()
        };
        assert!(second.is_running(&either), "any listed exe counts");
    }

    #[test]
    fn close_before_applying_says_what_to_do_and_why() {
        assert_eq!(
            close_before_applying("Overwatch 2"),
            "Close Overwatch 2 first. Its settings can't change while the game is running."
        );
    }

    #[test]
    fn fractional_rates_read_the_way_monitors_are_sold() {
        for (listed, sold) in [
            (23, 24),
            (59, 60),
            (74, 75),
            (119, 120),
            (143, 144),
            (164, 165),
            (239, 240),
            (359, 360),
            (539, 540),
        ] {
            assert_eq!(marketed_rate(listed), sold);
            assert_eq!(marketed_rate(sold), sold, "{sold} is already whole");
        }
        assert_eq!(marketed_rate(121), 121, "a custom rate stays as it is");
    }

    fn screen_at(refresh: u32, max_refresh: Option<u32>) -> Screen {
        Screen {
            width: 2560,
            height: 1440,
            refresh: Some(refresh),
            max_refresh,
            ..Screen::default()
        }
    }

    #[test]
    fn games_get_the_monitors_best_rate_not_the_desktops() {
        let filled = |screen| crate::catalog::fill("{refresh}.000", &vars(Some(screen), None));
        assert_eq!(filled(screen_at(60, Some(240))), "240.000");
        assert_eq!(filled(screen_at(144, Some(144))), "144.000");
        let vars = vars(Some(screen_at(60, Some(240))), None);
        assert_eq!(
            crate::catalog::fill("{width}x{height}", &vars),
            "2560x1440",
            "the rate is the best one at the resolution in use"
        );
        // Parsec's rate and size say nothing about the monitor, and neither does no screen at all.
        for screen in [Some(screen_at(60, None)), None] {
            let vars = super::vars(screen, None);
            assert_eq!((vars.refresh, vars.width, vars.height), (None, None, None));
            assert!(vars.cores > 0);
        }
    }

    #[cfg(windows)]
    #[test]
    fn the_main_screen_is_one_of_the_screens() {
        let all = screens();
        let main: Vec<_> = all.iter().filter(|screen| screen.main).collect();
        // A build machine may have no screen at all.
        if let Some(screen) = screen() {
            assert_eq!(main.len(), 1);
            assert_eq!(
                (main[0].width, main[0].height),
                (screen.width, screen.height)
            );
        } else {
            assert!(main.is_empty());
        }
        assert!(all.iter().all(|s| s.one_monitor || s.name.is_none()));
    }

    #[test]
    fn only_a_real_graphics_card_has_a_trusted_mode_list() {
        let card = |id: &str| {
            Adapter {
                id: id.into(),
                ..Adapter::default()
            }
            .is_graphics_card()
        };
        assert!(card("PCI\\VEN_10DE&DEV_2786&SUBSYS_1&REV_A1"));
        assert!(card("PCI\\VEN_1002&DEV_747E"));
        assert!(card("pci\\ven_8086&dev_56a5"));
        for other in [
            "",
            "Root\\Parsec\\VDA",
            "ROOT\\DISPLAY\\0000",
            "ROOT\\BasicDisplay",
            "SWD\\REMOTEDISPLAYENUM\\RdpIdd",
            "USB\\VID_17E9&PID_6000",
            "PCI\\VEN_15AD&DEV_0405", // VMware
            "PCI\\VEN_80EE&DEV_BEEF", // VirtualBox
        ] {
            assert!(!card(other), "{other:?}");
        }
        let undriven = Adapter {
            name: "Microsoft Basic Display Adapter".into(),
            id: "PCI\\VEN_10DE&DEV_2786".into(),
        };
        assert!(undriven.is_basic_display() && !undriven.is_graphics_card());
    }

    #[test]
    fn compact_amd_cores_count_but_intel_e_cores_do_not() {
        assert_eq!(performance_cores(&[0; 8], true), 8);
        assert_eq!(performance_cores(&[0; 8], false), 8);
        // Two Zen 4 and four Zen 4c cores.
        assert_eq!(performance_cores(&[1, 1, 0, 0, 0, 0], true), 6);
        // A 13600K: six P-cores and eight E-cores.
        let i5 = [vec![1; 6], vec![0; 8]].concat();
        assert_eq!(performance_cores(&i5, false), 6);
        assert_eq!(performance_cores(&[], false), 0);
    }

    #[test]
    fn a_small_ryzen_gets_more_than_one_render_worker() {
        let workers = |amd| {
            let cores = Cores {
                physical: 6,
                logical: 12,
                performance: performance_cores(&[1, 1, 0, 0, 0, 0], amd),
            };
            crate::catalog::fill("{pcores-1,max=7}", &vars(None, Some(cores)))
        };
        assert_eq!(workers(true), "5");
    }

    #[cfg(windows)]
    #[test]
    #[ignore = "reads this PC"]
    fn probe() {
        println!("main screen: {:#?}", screen());
        println!("all screens: {:#?}", screens());
        println!("cores: {:?}", cores());
        println!("filled into games: {:?}", vars(screen(), cores()));
    }
}
