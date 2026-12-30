//! Facts for the check-up: setup mistakes that cost more than any tweak can win back. Read-only and
//! without admin rights. Each fact is read on its own, and one that can't be read is null, so the
//! page can say "not checked" instead of guessing. What the facts mean is decided in
//! `src/checkup.mjs`.

use super::{detect, specs, station, R};
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, sync::LazyLock};

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Facts {
    /// The main screen.
    display: Option<Display>,
    /// The other screens the desktop is on.
    other_displays: Vec<Display>,
    memory: Option<Memory>,
    /// The card behind the screen.
    gpu: Option<Gpu>,
    /// Every card in this PC. A laptop's games often run on another one than its screen.
    cards: Vec<specs::Gpu>,
    power: Power,
    security: Security,
    /// Hardware-accelerated GPU scheduling. None when no card in this PC supports it.
    hags: Option<bool>,
    storage: Option<Storage>,
    /// Windows is waiting for a restart. Shown elsewhere, and read here so it stays current.
    restart: Option<bool>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct Display {
    name: Option<String>,
    /// False when the desktop is duplicated on another monitor, or when that isn't known.
    one_monitor: bool,
    width: u32,
    height: u32,
    refresh: Option<u32>,
    /// None for a virtual or remote screen, whose list of rates means nothing.
    max_refresh: Option<u32>,
    built_in: bool,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Memory {
    total_gb: u32,
    /// Removable sticks only. Memory soldered to a laptop's board can't be set up wrong.
    modules: Vec<Module>,
    empty_slots: usize,
    /// None when the board doesn't name its slots by channel.
    channels: Option<Channels>,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Module {
    slot: String,
    size_gb: u32,
    rated_mts: Option<u32>,
    running_mts: Option<u32>,
    /// Sold with an XMP or EXPO profile, so the rated speed has to be turned on in the BIOS.
    xmp: bool,
}

#[derive(Debug, PartialEq, Serialize)]
struct Channels {
    used: usize,
    available: usize,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct Gpu {
    name: String,
    driver_version: Option<String>,
    driver_date: Option<String>,
}

#[derive(Debug, Default, Serialize)]
struct Power {
    source: Option<&'static str>,
    mode: Option<&'static str>,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct Security {
    memory_integrity: Option<bool>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct Storage {
    free_gb: f64,
    total_gb: f64,
}

impl From<detect::Screen> for Display {
    fn from(screen: detect::Screen) -> Self {
        Display {
            name: screen.name,
            one_monitor: screen.one_monitor,
            width: screen.width,
            height: screen.height,
            refresh: screen.refresh,
            max_refresh: screen.max_refresh,
            built_in: screen.built_in,
        }
    }
}

/// Never fails: whatever can't be read is null.
#[tauri::command]
pub async fn checkup() -> Facts {
    tauri::async_runtime::spawn_blocking(read)
        .await
        .unwrap_or_default()
}

fn read() -> Facts {
    let screens = isolated(|| Some(detect::screens())).unwrap_or_default();
    let (mut main, others): (Vec<_>, Vec<_>) = screens.into_iter().partition(|s| s.main);
    let screen = main.pop();
    let source = isolated(windows::power_source);
    let cards = isolated(|| Some(specs::gpus())).unwrap_or_default();
    Facts {
        gpu: gpu(screen.as_ref().map(|s| &s.adapter), &cards),
        cards,
        display: screen.map(Display::from),
        other_displays: others.into_iter().map(Display::from).collect(),
        memory: isolated(|| memory(&windows::firmware_tables()?)),
        power: Power {
            source,
            mode: isolated(|| windows::power_mode(source == Some("battery"))),
        },
        security: Security {
            memory_integrity: isolated(windows::memory_integrity),
        },
        hags: isolated(windows::gpu_scheduling),
        storage: isolated(system_drive).map(|(free, total)| Storage {
            free_gb: gigabytes(free),
            total_gb: gigabytes(total),
        }),
        restart: isolated(|| Some(station::restart_pending())),
    }
}

/// A probe that panics reads as unknown instead of taking the other facts with it.
fn isolated<T>(probe: impl FnOnce() -> Option<T>) -> Option<T> {
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(probe))
        .ok()
        .flatten()
}

/// Gigabytes the way File Explorer counts them, to one decimal.
fn gigabytes(bytes: u64) -> f64 {
    (bytes as f64 / f64::from(1 << 30) * 10.0).round() / 10.0
}

/// Free and total bytes on the drive Windows runs from.
pub fn system_drive() -> Option<(u64, u64)> {
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into());
    let root: Vec<u16> = format!("{drive}\\\0").encode_utf16().collect();
    let (mut free, mut total) = (0, 0);
    // SAFETY: `root` is NUL-terminated and the outputs are plain integers.
    let ok =
        unsafe { GetDiskFreeSpaceExW(root.as_ptr(), &mut free, &mut total, std::ptr::null_mut()) };
    (ok != 0).then_some((free, total))
}

/// The card behind the screen. When the screen is virtual, the PC's main card instead: its driver
/// is still the one games use.
fn gpu(adapter: Option<&detect::Adapter>, cards: &[specs::Gpu]) -> Option<Gpu> {
    if let Some(adapter) = adapter.filter(|a| a.is_basic_display()) {
        return Some(Gpu {
            name: adapter.name.clone(),
            driver_version: None,
            driver_date: None,
        });
    }
    let at = adapter.and_then(|a| cards.iter().position(|card| card.name == a.name));
    cards.get(at.unwrap_or(0)).map(|card| Gpu {
        name: card.name.clone(),
        driver_version: card.driver.clone(),
        driver_date: card.driver_date.clone(),
    })
}

/// Memory generations a gaming PC has, with their SMBIOS type code and the slowest speed any stick
/// of that generation really runs at.
#[derive(Clone, Copy, PartialEq)]
enum Ddr {
    Three,
    Four,
    Five,
}

impl Ddr {
    fn from_smbios(code: u8) -> Option<Self> {
        match code {
            0x18 => Some(Ddr::Three),
            0x1A => Some(Ddr::Four),
            0x22 => Some(Ddr::Five),
            _ => None, // LPDDR is soldered; hypervisors report plain "DRAM"
        }
    }

    fn slowest(self) -> u32 {
        match self {
            Ddr::Three => 800,
            Ddr::Four => 1866,
            Ddr::Five => 3600, // four sticks on a Ryzen 7000
        }
    }

    /// What plain memory is made for. Any other speed needs an XMP or EXPO profile.
    fn is_standard(self, mts: u32) -> bool {
        match self {
            Ddr::Three => true,
            Ddr::Four => matches!(mts, 2133 | 2400 | 2666 | 2667 | 2933 | 3200),
            Ddr::Five => matches!(mts, 4800 | 5200 | 5600 | 6400),
        }
    }

    /// Firmware should give megatransfers, but some boards give the clock, which is half of that.
    fn transfers(self, reported: u32) -> u32 {
        if reported < self.slowest() {
            reported * 2
        } else {
            reported
        }
    }
}

/// Reads the memory slots out of the raw SMBIOS tables. None when they describe no memory.
fn memory(tables: &[u8]) -> Option<Memory> {
    const MEMORY_DEVICE: u8 = 17;
    let slots: Vec<Structure> = structures(tables)
        .filter(|s| s.kind == MEMORY_DEVICE)
        .collect();
    let total_mb: u64 = slots.iter().filter_map(size_mb).sum();
    if total_mb == 0 {
        return None;
    }
    let empty = |slot: &&Structure| slot.word(0x0C) == Some(0);
    Some(Memory {
        total_gb: (total_mb as f64 / 1024.0).round() as u32,
        modules: slots.iter().filter_map(module).collect(),
        empty_slots: slots.iter().filter(empty).count(),
        channels: channels(&slots),
    })
}

/// None for an empty slot or a size the firmware doesn't know.
fn size_mb(slot: &Structure) -> Option<u64> {
    match slot.word(0x0C)? {
        0 | 0xFFFF => None,
        0x7FFF => slot.dword(0x1C).map(|mb| u64::from(mb & 0x7FFF_FFFF)),
        kb if kb & 0x8000 != 0 => Some(u64::from(kb & 0x7FFF) / 1024),
        mb => Some(u64::from(mb)),
    }
}

/// A removable stick, or None for an empty slot and for soldered memory.
fn module(slot: &Structure) -> Option<Module> {
    const DIMM: u8 = 0x09;
    const SODIMM: u8 = 0x0D;
    let size_gb = (size_mb(slot)? as f64 / 1024.0).round() as u32;
    let ddr = Ddr::from_smbios(slot.byte(0x12)?)?;
    if !matches!(slot.byte(0x0E)?, DIMM | SODIMM) {
        return None;
    }
    // A 16-bit speed of FFFF means the real one is in a later 32-bit field.
    let speed = |short: usize, long: usize| match slot.word(short) {
        None | Some(0) => None,
        Some(0xFFFF) => slot.dword(long).filter(|&mts| mts > 0),
        Some(mts) => Some(u32::from(mts)),
    };
    let reported = speed(0x15, 0x54).map(|mts| ddr.transfers(mts));
    let label = Label::read(ddr, &slot.string(0x1A));
    let rated_mts = reported.max(label.as_ref().map(|label| label.mts));
    let running_mts = speed(0x20, 0x58)
        .map(|mts| ddr.transfers(mts))
        // Exactly half the rated speed is either a very slow stick or a clock. Can't tell.
        .filter(|&mts| rated_mts.is_none_or(|rated| (mts * 2).abs_diff(rated) > rated / 50));
    Some(Module {
        slot: slot.string(0x10),
        size_gb,
        rated_mts,
        running_mts,
        xmp: label.is_some_and(|label| label.xmp)
            || rated_mts.is_some_and(|mts| !ddr.is_standard(mts)),
    })
}

/// What the part number says, for makers who spell the speed out. Most boards report only the
/// standard speed until XMP or EXPO is on, so without this a 6000 kit stuck at 4800 looks fine.
struct Label {
    mts: u32,
    xmp: bool,
}

impl Label {
    fn read(ddr: Ddr, part: &str) -> Option<Self> {
        let part = part.trim().to_ascii_uppercase();
        let (_, rest) = part.split_at_checked(3)?;
        let after = |mark: &str| part.split_once(mark).map(|(_, rest)| rest);
        // The flag is for ranges that only hold XMP and EXPO kits. The others also hold plain
        // memory, so there the speed has to prove it.
        let (speed, only_xmp) = match &part[..3] {
            // G.Skill: F5-6000J3038F16G
            "F4-" | "F5-" => (thousands(rest), true),
            // Corsair: CMK32GX5M2B6000C36. ValueSelect and the laptop sticks are plain memory.
            "CMV" | "CMS" => (corsair(&part), false),
            _ if part.starts_with("CM") => (corsair(&part), true),
            // Kingston: KHX3200C16D4/8GX, KF3200C16D4/8GX, KF560C36-16, HX432C16PB3/8
            "KHX" => (thousands(rest), true),
            _ if part.starts_with("KF") || part.starts_with("HX") => {
                (thousands(&part[2..]).or_else(|| hundreds(rest)), true)
            }
            // Crucial: BL8G32C16U4B, BLS8G4D30AESCK, CP16G60C36U5B
            _ if part.starts_with("BL") => {
                (after("G4D").or_else(|| after("G")).and_then(hundreds), true)
            }
            _ if part.starts_with("CP") => (after("G").and_then(hundreds), false),
            // ADATA XPG: AX5U6000C3016G
            "AX4" | "AX5" => (rest.strip_prefix('U').and_then(thousands), true),
            // Patriot Viper: 6000 Series
            _ if part.ends_with(" SERIES") => (thousands(&part), true),
            // Team Group: UD5-6000, TEAMGROUP-UD4-3200
            _ => (
                after("UD4-").or_else(|| after("UD5-")).and_then(thousands),
                false,
            ),
        };
        let sold = match ddr {
            Ddr::Three => return None,
            Ddr::Four => 2133..=5333,
            Ddr::Five => 4800..=9999,
        };
        let mts = speed.filter(|mts| sold.contains(mts))?;
        Some(Label {
            mts,
            xmp: only_xmp || !ddr.is_standard(mts),
        })
    }
}

/// The speed after the size, kit count and revision: `CMK32GX5M2B6000C36`.
fn corsair(part: &str) -> Option<u32> {
    let (_, rest) = part.split_once("GX4M").or(part.split_once("GX5M"))?;
    thousands(rest.get(2..)?)
}

/// A speed written in full: `6000J3038F16G`.
fn thousands(text: &str) -> Option<u32> {
    let digits = text.get(..4)?;
    let all = digits.bytes().all(|b| b.is_ascii_digit());
    all.then(|| digits.parse().ok())?
}

/// A speed written as two digits: `32C16` is 3200 and `26C16` is 2666.
fn hundreds(text: &str) -> Option<u32> {
    match text.get(..2)?.parse().ok()? {
        26 => Some(2666),
        29 => Some(2933),
        33 => Some(3333),
        37 => Some(3733),
        n => Some(n * 100),
    }
}

/// How many memory channels have a stick, out of those the board has slots for.
fn channels(slots: &[Structure]) -> Option<Channels> {
    let named: Vec<(String, bool)> = slots
        .iter()
        .map(|slot| {
            let channel = channel(&slot.string(0x10)).or_else(|| channel(&slot.string(0x11)))?;
            Some((channel, size_mb(slot).is_some()))
        })
        .collect::<Option<_>>()?;
    let count = |names: &mut dyn Iterator<Item = &String>| {
        names.collect::<std::collections::BTreeSet<_>>().len()
    };
    Some(Channels {
        used: count(
            &mut named
                .iter()
                .filter(|(_, filled)| *filled)
                .map(|(name, _)| name),
        ),
        available: count(&mut named.iter().map(|(name, _)| name)),
    })
}

/// The channel in a slot's name: `A` from `DIMM_A2`, `DDR5-A2` or `P0 CHANNEL A`. When the name
/// starts with a controller, that is part of the answer: each controller has its own channel A.
fn channel(name: &str) -> Option<String> {
    let name: String = name
        .to_ascii_uppercase()
        .chars()
        .filter(char::is_ascii_alphanumeric)
        .collect();
    let (controller, slot) = match name.strip_prefix("CONTROLLER") {
        Some(rest) => rest.split_at_checked(1)?,
        None => ("", name.as_str()),
    };
    let mut place = match slot.split_once("CHANNEL") {
        Some((_, after)) => after.chars(),
        None => {
            let place = ["DIMM", "DDR3", "DDR4", "DDR5"]
                .iter()
                .find_map(|kind| slot.strip_prefix(kind))?;
            // `A2` or `A`, not the start of some other word.
            let short = place.len() == 1
                || place.len() == 2 && place.ends_with(|c: char| c.is_ascii_digit());
            short.then(|| place.chars())?
        }
    };
    let letter = place.next().filter(|c| ('A'..='H').contains(c))?;
    Some(format!("{controller}{letter}"))
}

/// One SMBIOS structure: its fields, then its strings.
struct Structure<'a> {
    kind: u8,
    fields: &'a [u8],
    strings: &'a [u8],
}

impl Structure<'_> {
    fn byte(&self, at: usize) -> Option<u8> {
        self.fields.get(at).copied()
    }
    fn word(&self, at: usize) -> Option<u16> {
        let bytes = self.fields.get(at..at + 2)?;
        Some(u16::from_le_bytes(bytes.try_into().ok()?))
    }
    fn dword(&self, at: usize) -> Option<u32> {
        let bytes = self.fields.get(at..at + 4)?;
        Some(u32::from_le_bytes(bytes.try_into().ok()?))
    }
    /// The string whose number is stored at `at`, counted from 1. Empty when there is none.
    fn string(&self, at: usize) -> String {
        let number = usize::from(self.byte(at).unwrap_or(0));
        let text = number
            .checked_sub(1)
            .and_then(|i| self.strings.split(|&b| b == 0).nth(i))
            .unwrap_or_default();
        String::from_utf8_lossy(text).trim().to_string()
    }
}

/// Walks the tables: a 4-byte header with the length of the fields, then strings up to two NULs.
fn structures(tables: &[u8]) -> impl Iterator<Item = Structure<'_>> {
    let mut rest = tables;
    std::iter::from_fn(move || {
        let length = usize::from(*rest.get(1)?);
        if length < 4 {
            return None;
        }
        let fields = rest.get(..length)?;
        let tail = rest.get(length..)?;
        let end = tail.windows(2).position(|pair| pair == [0, 0])?;
        rest = &tail[end + 2..];
        Some(Structure {
            kind: fields[0],
            fields,
            strings: &tail[..end],
        })
    })
}

/// The Settings pages the check-up links to. The page sends a name from this list, never an address.
const PAGES: [(&str, &str); 10] = [
    ("display", "ms-settings:display-advanced"),
    ("monitors", "ms-settings:display"),
    ("graphics", "ms-settings:display-advancedgraphics"),
    ("power", "ms-settings:powersleep"),
    ("security", "ms-settings:windowsdefender"),
    ("storage", "ms-settings:storagesense"),
    ("update", "ms-settings:windowsupdate"),
    ("apps", "ms-settings:appsfeatures"),
    ("browser", "ms-settings:defaultapps"),
    ("encryption", "ms-settings:deviceencryption"),
];

fn settings_address(page: &str) -> Option<&'static str> {
    let (_, address) = PAGES.iter().find(|(name, _)| *name == page)?;
    Some(address)
}

#[tauri::command]
pub async fn open_settings(page: String) -> R<()> {
    let address = settings_address(&page).ok_or("Atrium can't open that page.")?;
    let opened = tauri::async_runtime::spawn_blocking(move || windows::open(address)).await;
    if opened.unwrap_or(false) {
        Ok(())
    } else {
        Err("Windows didn't open Settings. Open it from the Start menu instead.".into())
    }
}

/// Every web page Atrium cites: the reading list, the videos and the Windows catalog.
static CITED: LazyLock<HashSet<String>> = LazyLock::new(|| {
    #[derive(Deserialize)]
    struct Page {
        url: String,
    }
    #[derive(Deserialize)]
    struct Library {
        sources: Vec<Page>,
        videos: Vec<Page>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Setting {
        evidence_source: Option<String>,
    }
    let library: Library =
        serde_json::from_str(include_str!("../../src/sources.json")).expect("compiled source list");
    let settings: Vec<Setting> =
        serde_json::from_str(include_str!("../../src/windows.json")).expect("compiled PC catalog");
    let pages = library.sources.into_iter().chain(library.videos);
    pages
        .map(|page| page.url)
        .chain(settings.into_iter().filter_map(|d| d.evidence_source))
        .filter(|url| url.starts_with("https://"))
        .collect()
});

/// Opens a cited page in the browser. Anything that isn't cited is refused, so a page that was
/// tampered with can't send people elsewhere or start a program.
#[tauri::command]
pub async fn open_source(url: String) -> R<()> {
    let address = CITED.get(&url).ok_or("Atrium doesn't cite that page.")?;
    let opened = tauri::async_runtime::spawn_blocking(move || windows::open(address)).await;
    if opened.unwrap_or(false) {
        Ok(())
    } else {
        Err("Windows didn't open your browser. Copy the address instead.".into())
    }
}

/// Which way Windows leans. The power mode in Settings only counts on a balanced plan; the others
/// replace it.
fn power_mode(plan: u128, plan_type: Option<u32>, overlay: Option<u128>) -> Option<&'static str> {
    const BALANCED: u128 = 0x381b4222_f694_41f0_9685_ff5bb260df2e;
    const POWER_SAVER: u128 = 0xa1841308_3541_4fab_bc81_f71556f20b4a;
    const HIGH_PERFORMANCE: u128 = 0x8c5e7fda_e8bf_4a96_9a85_a6e23a8c635c;
    const ULTIMATE_PERFORMANCE: u128 = 0xe9a42b02_d5df_448d_aa00_03f14749eb61;
    const BEST_EFFICIENCY: u128 = 0x961cc777_2547_4f9d_8174_7d86181b8a7a;
    const BEST_PERFORMANCE: u128 = 0xded574b5_45a0_4f42_8737_46345c09c238;
    match (plan, plan_type) {
        (POWER_SAVER, _) | (_, Some(0)) => Some("efficiency"),
        (HIGH_PERFORMANCE | ULTIMATE_PERFORMANCE, _) | (_, Some(1)) => Some("performance"),
        (BALANCED, _) | (_, Some(2)) => Some(match overlay {
            Some(BEST_EFFICIENCY) => "efficiency",
            Some(BEST_PERFORMANCE) => "performance",
            _ => "balanced",
        }),
        _ => None,
    }
}

mod windows {
    use windows_sys::core::GUID;
    use winreg::{enums::HKEY_LOCAL_MACHINE, RegKey};

    /// The raw SMBIOS structures, without the 8-byte header Windows puts in front of them.
    pub fn firmware_tables() -> Option<Vec<u8>> {
        use windows_sys::Win32::System::SystemInformation::GetSystemFirmwareTable;
        const SMBIOS: u32 = u32::from_be_bytes(*b"RSMB");
        // SAFETY: the first call only reports the size of the buffer the second one fills.
        let table = unsafe {
            let len = GetSystemFirmwareTable(SMBIOS, 0, std::ptr::null_mut(), 0);
            let mut table = vec![0; len as usize];
            let written = GetSystemFirmwareTable(SMBIOS, 0, table.as_mut_ptr(), len);
            table.truncate(written.min(len) as usize);
            table
        };
        table.get(8..).map(<[u8]>::to_vec)
    }

    pub fn power_source() -> Option<&'static str> {
        use windows_sys::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
        // SAFETY: a plain struct Windows fills in; only read when it reports success.
        unsafe {
            let mut status: SYSTEM_POWER_STATUS = std::mem::zeroed();
            if GetSystemPowerStatus(&mut status) == 0 {
                return None;
            }
            match status.ACLineStatus {
                0 => Some("battery"),
                1 => Some("ac"),
                _ => None,
            }
        }
    }

    pub fn power_mode(on_battery: bool) -> Option<&'static str> {
        use windows_sys::Win32::Foundation::LocalFree;
        use windows_sys::Win32::System::Power::{
            PowerGetActiveScheme, PowerReadACValueIndex, PowerReadDCValueIndex,
        };
        const NO_SUBGROUP: GUID = GUID::from_u128(0xfea3413e_7e05_4911_9a71_700331f1c294);
        const PLAN_TYPE: GUID = GUID::from_u128(0x245d8541_3943_4422_b025_13a784f679b7);
        // SAFETY: Windows allocates the plan's GUID; it is copied out and freed once.
        let (plan, plan_type) = unsafe {
            let mut active = std::ptr::null_mut();
            if PowerGetActiveScheme(std::ptr::null_mut(), &mut active) != 0 || active.is_null() {
                return None;
            }
            let plan = *active;
            LocalFree(active.cast());
            let mut kind = 0;
            let root = std::ptr::null_mut();
            let read = if on_battery {
                PowerReadDCValueIndex(root, &plan, &NO_SUBGROUP, &PLAN_TYPE, &mut kind)
            } else {
                PowerReadACValueIndex(root, &plan, &NO_SUBGROUP, &PLAN_TYPE, &mut kind)
            };
            (plan, (read == 0).then_some(kind))
        };
        // Missing until the power mode is changed for the first time.
        let overlay = RegKey::predef(HKEY_LOCAL_MACHINE)
            .open_subkey(r"SYSTEM\CurrentControlSet\Control\Power\User\PowerSchemes")
            .and_then(|key| {
                key.get_value::<String, _>(if on_battery {
                    "ActiveOverlayDcPowerScheme"
                } else {
                    "ActiveOverlayAcPowerScheme"
                })
            })
            .ok()
            .and_then(|guid| u128::from_str_radix(&guid.replace('-', ""), 16).ok());
        super::power_mode(as_number(&plan), plan_type, overlay)
    }

    fn as_number(guid: &GUID) -> u128 {
        u128::from(guid.data1) << 96
            | u128::from(guid.data2) << 80
            | u128::from(guid.data3) << 64
            | u128::from(u64::from_be_bytes(guid.data4))
    }

    /// Whether Memory Integrity is running now, not just switched on for the next restart.
    pub fn memory_integrity() -> Option<bool> {
        use windows_sys::Wdk::System::SystemInformation::{
            NtQuerySystemInformation, SystemCodeIntegrityInformation,
        };
        const HVCI_ENABLED: u32 = 0x400; // CODEINTEGRITY_OPTION_HVCI_KMCI_ENABLED
        const SIZE: u32 = 8;
        // SYSTEM_CODEINTEGRITY_INFORMATION: its own length, then the flags.
        let mut info = [SIZE, 0];
        // SAFETY: the buffer is the struct's two 32-bit fields.
        let status = unsafe {
            NtQuerySystemInformation(
                SystemCodeIntegrityInformation,
                info.as_mut_ptr().cast(),
                SIZE,
                std::ptr::null_mut(),
            )
        };
        (status == 0).then_some(info[1] & HVCI_ENABLED != 0)
    }

    /// Whether any graphics card has hardware-accelerated scheduling on, asked of the cards
    /// themselves: the registry value is missing on PCs that never changed the default.
    pub fn gpu_scheduling() -> Option<bool> {
        use windows_sys::Wdk::Graphics::Direct3D::{
            D3DKMTCloseAdapter, D3DKMTEnumAdapters2, D3DKMTQueryAdapterInfo, D3DKMT_ADAPTERINFO,
            D3DKMT_CLOSEADAPTER, D3DKMT_ENUMADAPTERS2, D3DKMT_QUERYADAPTERINFO,
            KMTQAITYPE_WDDM_2_7_CAPS,
        };
        const SUPPORTED: u32 = 1;
        const ENABLED: u32 = 2;
        const MOST_ADAPTERS: usize = 34; // more than Windows ever hands out at once
        let mut state = None;
        // SAFETY: the list holds as many adapters as it says; every handle in it is closed once.
        unsafe {
            let mut adapters: [D3DKMT_ADAPTERINFO; MOST_ADAPTERS] = std::mem::zeroed();
            let mut list = D3DKMT_ENUMADAPTERS2 {
                NumAdapters: MOST_ADAPTERS as u32,
                pAdapters: adapters.as_mut_ptr(),
            };
            if D3DKMTEnumAdapters2(&mut list) != 0 {
                return None;
            }
            for adapter in adapters.iter().take(list.NumAdapters as usize) {
                let mut caps = 0u32;
                let mut query = D3DKMT_QUERYADAPTERINFO {
                    hAdapter: adapter.hAdapter,
                    Type: KMTQAITYPE_WDDM_2_7_CAPS,
                    pPrivateDriverData: std::ptr::from_mut(&mut caps).cast(),
                    PrivateDriverDataSize: std::mem::size_of_val(&caps) as u32,
                };
                if D3DKMTQueryAdapterInfo(&mut query) == 0 && caps & SUPPORTED != 0 {
                    state = Some(state.unwrap_or(false) || caps & ENABLED != 0);
                }
                D3DKMTCloseAdapter(&D3DKMT_CLOSEADAPTER {
                    hAdapter: adapter.hAdapter,
                });
            }
        }
        state
    }

    /// Hands an address to the shell. Callers only pass addresses compiled into Atrium.
    pub fn open(address: &'static str) -> bool {
        use windows_sys::Win32::System::Com::{
            CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
        };
        use windows_sys::Win32::UI::Shell::{
            ShellExecuteExW, SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW,
        };
        use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
        let file: Vec<u16> = address.encode_utf16().chain([0]).collect();
        // SAFETY: `file` is NUL-terminated and outlives the call. Settings opens through COM, which
        // this thread has to start; NOASYNC keeps the call from outliving the thread.
        unsafe {
            let com = CoInitializeEx(
                std::ptr::null(),
                (COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) as u32,
            );
            let mut info: SHELLEXECUTEINFOW = std::mem::zeroed();
            info.cbSize = std::mem::size_of_val(&info) as u32;
            info.fMask = SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI;
            info.lpFile = file.as_ptr();
            info.nShow = SW_SHOWNORMAL;
            let opened = ShellExecuteExW(&mut info) != 0;
            if com >= 0 {
                CoUninitialize();
            }
            opened
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_cited_pages_open() {
        assert!(CITED.len() > 40);
        assert!(CITED.iter().all(|url| url.starts_with("https://")));
        for other in [
            "",
            "https://example.com/",
            "file:///C:/Windows/System32/calc.exe",
            "calc.exe",
        ] {
            assert!(!CITED.contains(other));
        }
    }

    /// What one memory slot reports. The default is a DDR5 stick with nothing odd about it.
    struct Slot {
        device: &'static str,
        bank: &'static str,
        part: &'static str,
        size_mb: u16,
        form: u8,
        kind: u8,
        rated: u16,
        running: u16,
    }

    const STICK: Slot = Slot {
        device: "DIMM_A2",
        bank: "BANK 0",
        part: "",
        size_mb: 16384,
        form: 0x09,
        kind: 0x22,
        rated: 4800,
        running: 4800,
    };

    fn empty(device: &'static str) -> Slot {
        Slot {
            device,
            size_mb: 0,
            form: 0x02,
            kind: 0x02,
            rated: 0,
            running: 0,
            ..STICK
        }
    }

    /// SMBIOS tables with these slots, between structures of other kinds like a real PC has.
    fn tables(slots: &[Slot]) -> Vec<u8> {
        let mut out = vec![0, 6, 1, 0, 1, 2];
        out.extend(b"Vendor\0Version\0\0");
        for slot in slots {
            let mut fields = [0u8; 0x5C];
            fields[0] = 17;
            fields[1] = 0x5C;
            fields[0x0C..0x0E].copy_from_slice(&slot.size_mb.to_le_bytes());
            fields[0x0E] = slot.form;
            fields[0x10] = 1;
            fields[0x11] = 2;
            fields[0x12] = slot.kind;
            fields[0x15..0x17].copy_from_slice(&slot.rated.to_le_bytes());
            fields[0x1A] = if slot.part.is_empty() { 0 } else { 3 };
            fields[0x20..0x22].copy_from_slice(&slot.running.to_le_bytes());
            out.extend(fields);
            for text in [slot.device, slot.bank, slot.part] {
                if !text.is_empty() {
                    out.extend(text.as_bytes());
                    out.push(0);
                }
            }
            out.push(0);
        }
        out.extend([127, 4, 0, 0, 0, 0]);
        out
    }

    fn read_slots(slots: &[Slot]) -> Memory {
        memory(&tables(slots)).unwrap()
    }

    /// (rated, running) of a single stick.
    fn speeds(slot: Slot) -> (Option<u32>, Option<u32>) {
        let module = read_slots(&[slot]).modules.remove(0);
        (module.rated_mts, module.running_mts)
    }

    #[test]
    fn reads_sticks_empty_slots_and_channels() {
        let memory = read_slots(&[
            empty("DIMM_A1"),
            STICK,
            empty("DIMM_B1"),
            Slot {
                device: "DIMM_B2",
                ..STICK
            },
        ]);
        assert_eq!(memory.total_gb, 32);
        assert_eq!(memory.empty_slots, 2);
        assert_eq!(
            memory.channels,
            Some(Channels {
                used: 2,
                available: 2
            })
        );
        assert_eq!(memory.modules.len(), 2);
        assert_eq!(
            memory.modules[1],
            Module {
                slot: "DIMM_B2".into(),
                size_gb: 16,
                rated_mts: Some(4800),
                running_mts: Some(4800),
                xmp: false,
            }
        );
    }

    #[test]
    fn both_sticks_in_one_channel_show_up() {
        let memory = read_slots(&[
            Slot {
                device: "DIMM_A1",
                ..STICK
            },
            STICK,
            empty("DIMM_B1"),
            empty("DIMM_B2"),
        ]);
        assert_eq!(
            memory.channels,
            Some(Channels {
                used: 1,
                available: 2
            })
        );
    }

    #[test]
    fn channels_are_read_from_every_naming_style() {
        for (name, expected) in [
            ("DIMM_A2", Some("A")),
            ("DDR5-B2", Some("B")),
            ("DIMM A", Some("A")),
            ("P0 CHANNEL B", Some("B")),
            ("ChannelA-DIMM1", Some("A")),
            // Two controllers with a channel A each: different channels.
            ("Controller0-ChannelA-DIMM1", Some("0A")),
            ("Controller1-ChannelA-DIMM1", Some("1A")),
            ("Controller0-DIMMA2", Some("0A")),
            ("Controller1-DIMMB2", Some("1B")),
            // Names that say nothing about channels must not be guessed at.
            ("DIMM1", None),
            ("DIMM 0", None),
            ("BANK 0", None),
            ("A1_DIMM0", None),
            ("Bottom-Slot 1(left)", None),
            ("DIMM_CH1", None),
            ("Controller", None),
            ("Controller0-DIMM1", None),
            ("", None),
        ] {
            assert_eq!(channel(name).as_deref(), expected, "{name:?}");
        }
        let unnamed = read_slots(&[
            Slot {
                device: "DIMM1",
                ..STICK
            },
            empty("DIMM2"),
        ]);
        assert_eq!(unnamed.channels, None);
        assert_eq!(unnamed.empty_slots, 1);
    }

    #[test]
    fn a_kit_stuck_at_the_standard_speed_is_found_by_its_part_number() {
        const DDR4: u8 = 0x1A;
        const DDR5: u8 = 0x22;
        for (part, kind, standard, sold, xmp) in [
            ("F5-6000J3038F16G", DDR5, 4800, 6000, true),
            ("F4-3600C16-8GVK", DDR4, 2133, 3600, true),
            ("CMK32GX5M2B6000C36", DDR5, 4800, 6000, true),
            ("CMK16GX4M2B3200C16", DDR4, 2133, 3200, true),
            ("CMSX16GX4M1A3200C22", DDR4, 2666, 3200, false),
            ("KHX3200C16D4/8GX", DDR4, 2400, 3200, true),
            ("KF3200C16D4/8GX", DDR4, 2400, 3200, true),
            ("KF560C36-16", DDR5, 4800, 6000, true),
            ("HX432C16PB3/8", DDR4, 2400, 3200, true),
            ("HX426C16FB3/8", DDR4, 2400, 2666, true),
            ("BL8G32C16U4B.M8FE1", DDR4, 2666, 3200, true),
            ("BLS8G4D30AESCK.M8FE", DDR4, 2666, 3000, true),
            ("CP16G60C36U5B.M8B2", DDR5, 4800, 6000, true),
            ("CP16G56C46U5.C8D", DDR5, 4800, 5600, false),
            ("AX5U6000C3016G-CLARBK", DDR5, 4800, 6000, true),
            ("6000 Series", DDR5, 4800, 6000, true),
            ("UD5-6000", DDR5, 4800, 6000, true),
            ("TEAMGROUP-UD4-3200", DDR4, 2400, 3200, false),
        ] {
            let stick = Slot {
                part,
                kind,
                rated: standard,
                running: standard,
                ..STICK
            };
            let module = read_slots(&[stick]).modules.remove(0);
            assert_eq!(
                (module.rated_mts, module.running_mts, module.xmp),
                (Some(sold), Some(u32::from(standard)), xmp),
                "{part}"
            );
        }
    }

    #[test]
    fn a_speed_plain_memory_is_not_made_for_means_xmp() {
        let xmp = |rated| {
            let stick = Slot { rated, ..STICK };
            read_slots(&[stick]).modules[0].xmp
        };
        assert!(xmp(6000));
        assert!(!xmp(4800));
        assert!(!xmp(5600), "plain 5600 on a processor that stops at 4800");
    }

    #[test]
    fn part_numbers_that_say_nothing_change_nothing() {
        for part in [
            "",
            "M425R1GB4BB0-CQKOL",
            "HMCG78AGBUA084N",
            "CT16G48C40U5.M8A1",
            "Series",
            "F5-",
            "KF",
            "KF5",
            "CMK32GX5M2",
            "F5-600",
            "UD5-ABCD",
            "F5-0000X",
            "BLUE",
            "CP",
            "Ünïcödé Series",
        ] {
            let stick = Slot { part, ..STICK };
            assert_eq!(speeds(stick), (Some(4800), Some(4800)), "{part:?}");
        }
    }

    #[test]
    fn running_above_the_reported_speed_is_kept_as_it_is() {
        // EXPO on, and a board that still reports the standard speed as the rated one.
        let stick = Slot {
            rated: 4800,
            running: 6000,
            ..STICK
        };
        assert_eq!(speeds(stick), (Some(4800), Some(6000)));
    }

    #[test]
    fn clock_speeds_are_doubled_into_transfers() {
        let stick = |rated, running| Slot {
            rated,
            running,
            ..STICK
        };
        assert_eq!(speeds(stick(6000, 3000)), (Some(6000), Some(6000)));
        assert_eq!(speeds(stick(2800, 2800)), (Some(5600), Some(5600)));
        let ddr4 = Slot {
            kind: 0x1A,
            ..stick(1600, 1600)
        };
        assert_eq!(speeds(ddr4), (Some(3200), Some(3200)));
        // Four sticks really can run at 3600, so half of 7200 could mean either.
        assert_eq!(speeds(stick(7200, 3600)), (Some(7200), None));
    }

    #[test]
    fn unknown_speeds_stay_unknown() {
        let stick = Slot {
            rated: 0,
            running: 0,
            ..STICK
        };
        assert_eq!(speeds(stick), (None, None));
    }

    #[test]
    fn soldered_and_virtual_memory_is_not_a_stick() {
        const LPDDR5: u8 = 0x23;
        const ROW_OF_CHIPS: u8 = 0x0B;
        const PLAIN_DRAM: u8 = 0x03;
        for slot in [
            Slot {
                kind: LPDDR5,
                form: ROW_OF_CHIPS,
                ..STICK
            },
            // Some laptops call their soldered chips a SODIMM.
            Slot {
                kind: LPDDR5,
                form: 0x0D,
                ..STICK
            },
            // VMware.
            Slot {
                kind: PLAIN_DRAM,
                ..STICK
            },
        ] {
            let memory = read_slots(&[slot]);
            assert!(memory.modules.is_empty());
            assert_eq!(memory.total_gb, 16);
        }
    }

    #[test]
    fn large_sticks_and_long_speeds_use_the_later_fields() {
        let mut table = tables(&[Slot {
            size_mb: 0x7FFF,
            rated: 0xFFFF,
            ..STICK
        }]);
        let start = table.iter().position(|&b| b == 17).unwrap();
        table[start + 0x1C..start + 0x20].copy_from_slice(&65536u32.to_le_bytes());
        table[start + 0x54..start + 0x58].copy_from_slice(&70000u32.to_le_bytes());
        let module = memory(&table).unwrap().modules.remove(0);
        assert_eq!((module.size_gb, module.rated_mts), (64, Some(70000)));
    }

    #[test]
    fn damaged_tables_read_as_unknown() {
        let good = tables(&[STICK]);
        for cut in 0..good.len() {
            let _ = memory(&good[..cut]); // must not panic or loop
        }
        assert_eq!(memory(&[]), None);
        assert_eq!(memory(&[17, 0, 0, 0]), None);
        assert_eq!(memory(&[17, 255, 0, 0]), None);
    }

    #[test]
    fn the_power_mode_only_counts_on_a_balanced_plan() {
        const BALANCED: u128 = 0x381b4222_f694_41f0_9685_ff5bb260df2e;
        const HIGH: u128 = 0x8c5e7fda_e8bf_4a96_9a85_a6e23a8c635c;
        const SAVER: u128 = 0xa1841308_3541_4fab_bc81_f71556f20b4a;
        const CUSTOM: u128 = 0x11111111_1111_1111_1111_111111111111;
        let efficiency = Some(0x961cc777_2547_4f9d_8174_7d86181b8a7a);
        let performance = Some(0xded574b5_45a0_4f42_8737_46345c09c238);
        assert_eq!(power_mode(BALANCED, Some(2), None), Some("balanced"));
        assert_eq!(power_mode(BALANCED, None, Some(0)), Some("balanced"));
        assert_eq!(power_mode(BALANCED, None, efficiency), Some("efficiency"));
        assert_eq!(power_mode(BALANCED, None, performance), Some("performance"));
        assert_eq!(power_mode(HIGH, Some(1), efficiency), Some("performance"));
        assert_eq!(power_mode(SAVER, Some(0), performance), Some("efficiency"));
        // A custom plan says what it was based on, or nothing at all.
        assert_eq!(power_mode(CUSTOM, Some(1), None), Some("performance"));
        assert_eq!(power_mode(CUSTOM, Some(2), efficiency), Some("efficiency"));
        assert_eq!(power_mode(CUSTOM, None, None), None);
    }

    #[test]
    fn the_driver_belongs_to_the_card_behind_the_screen() {
        let card = |name: &str| specs::Gpu {
            name: name.into(),
            vram_gb: None,
            driver: Some("1.0".into()),
            driver_date: Some("2026-01-01".into()),
        };
        let cards = || vec![card("Big card"), card("Small chip")];
        let screen = |name: &str| detect::Adapter {
            name: name.into(),
            id: String::new(),
        };
        let name = |adapter: Option<detect::Adapter>| gpu(adapter.as_ref(), &cards()).unwrap().name;
        assert_eq!(name(Some(screen("Small chip"))), "Small chip");
        assert_eq!(name(Some(screen("Virtual Display"))), "Big card");
        assert_eq!(name(None), "Big card");
        assert!(gpu(None, &[]).is_none());

        let bare = gpu(Some(&screen("Microsoft Basic Display Adapter")), &cards()).unwrap();
        assert_eq!(bare.name, "Microsoft Basic Display Adapter");
        assert_eq!(bare.driver_version, None);
    }

    #[test]
    fn only_listed_settings_pages_open() {
        assert_eq!(
            settings_address("display"),
            Some("ms-settings:display-advanced")
        );
        for page in [
            "",
            "Display",
            "ms-settings:display",
            "https://example.com",
            "C:\\Windows\\System32\\cmd.exe",
            "display\0calc",
        ] {
            assert_eq!(settings_address(page), None, "{page:?}");
        }
        assert!(PAGES
            .iter()
            .all(|(_, address)| address.starts_with("ms-settings:")));
    }

    #[test]
    fn one_broken_probe_does_not_take_the_rest_down() {
        assert_eq!(isolated(|| -> Option<u8> { panic!("a driver lied") }), None);
        assert_eq!(isolated(|| Some(1)), Some(1));
    }

    #[test]
    fn facts_keep_their_agreed_shape() {
        let empty = serde_json::to_value(Facts::default()).unwrap();
        assert_eq!(
            empty,
            serde_json::json!({
                "display": null,
                "otherDisplays": [],
                "memory": null,
                "gpu": null,
                "cards": [],
                "power": { "source": null, "mode": null },
                "security": { "memoryIntegrity": null },
                "hags": null,
                "storage": null,
                "restart": null,
            })
        );
    }

    #[test]
    #[ignore = "reads this PC"]
    fn probe() {
        let start = std::time::Instant::now();
        let facts = read();
        let took = start.elapsed();
        println!("{}", serde_json::to_string_pretty(&facts).unwrap());
        println!("took {took:?}");
    }
}
