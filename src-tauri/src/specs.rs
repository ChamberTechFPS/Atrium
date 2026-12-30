//! This PC's hardware, for the specs panel. Read-only: it reads the registry and checks memory, CPU
//! topology, display mode and power role through Windows APIs. Nothing here writes, and nothing
//! leaves the PC.

use serde::Serialize;

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Specs {
    pub cpu: Option<String>,
    pub cores: u32,
    pub threads: u32,
    /// Firmware-reported power role. A battery alone can also be a desktop UPS.
    pub device: &'static str,
    /// Largest video memory first, so a laptop's dedicated GPU leads.
    pub gpus: Vec<Gpu>,
    pub ram_gb: Option<u32>,
    /// The desktop's mode right now; 0 when Windows reports no screen.
    pub width: u32,
    pub height: u32,
    pub refresh: u32,
    /// The motherboard's model, e.g. "ROG STRIX B650-A GAMING WIFI".
    pub board: Option<String>,
    pub board_maker: Option<String>,
    /// e.g. "Windows 11 Pro".
    pub os: Option<String>,
    /// e.g. "24H2 · build 26100".
    pub os_version: Option<String>,
    /// When Windows last really started, in Unix seconds. Shut down with Fast Startup on only
    /// hibernates the kernel, so it doesn't count, and it doesn't finish pending changes either.
    pub booted_at: Option<u64>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Gpu {
    pub name: String,
    pub vram_gb: Option<u32>,
    pub driver: Option<String>,
    /// When the driver was released, e.g. "2026-11-27".
    pub driver_date: Option<String>,
}

/// Trimmed, with runs of spaces collapsed: CPU names come padded.
#[cfg_attr(not(windows), allow(dead_code))]
fn clean(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Whole gigabytes, rounded. None for zero, which is what a missing value reads as.
#[cfg_attr(not(windows), allow(dead_code))]
fn gb(bytes: u64) -> Option<u32> {
    (bytes > 0)
        .then(|| (bytes as f64 / (1u64 << 30) as f64).round() as u32)
        .filter(|&n| n > 0)
}

/// Little-endian number from a registry value of up to 8 bytes (REG_QWORD, REG_DWORD or REG_BINARY).
#[cfg_attr(not(windows), allow(dead_code))]
fn le_u64(bytes: &[u8]) -> u64 {
    bytes
        .iter()
        .take(8)
        .rev()
        .fold(0, |n, &b| (n << 8) | u64::from(b))
}

/// The driver version as its vendor prints it. Windows stores NVIDIA's 560.94 as 32.0.15.6094:
/// the last five digits are the version.
#[cfg_attr(not(windows), allow(dead_code))]
fn driver_label(gpu: &str, version: &str) -> String {
    let version = version.trim();
    if gpu.to_ascii_uppercase().contains("NVIDIA") {
        let digits: String = version.split('.').skip(2).collect();
        if digits.len() >= 5 && digits.bytes().all(|b| b.is_ascii_digit()) {
            let tail = &digits[digits.len() - 5..];
            return format!("{}.{}", &tail[..3], &tail[3..]);
        }
    }
    version.to_string()
}

/// The registry's month-day-year as year-month-day.
#[cfg_attr(not(windows), allow(dead_code))]
fn iso_date(date: &str) -> Option<String> {
    let parts: Option<Vec<u32>> = date.trim().split('-').map(|n| n.parse().ok()).collect();
    match parts?[..] {
        [month @ 1..=12, day @ 1..=31, year @ 1990..=9999] => {
            Some(format!("{year}-{month:02}-{day:02}"))
        }
        _ => None,
    }
}

/// The clock when Windows started, from how long it has been running.
#[cfg_attr(not(windows), allow(dead_code))]
fn boot_time(now: std::time::SystemTime, uptime_ms: u64) -> Option<u64> {
    now.checked_sub(std::time::Duration::from_millis(uptime_ms))?
        .duration_since(std::time::UNIX_EPOCH)
        .ok()
        .map(|since| since.as_secs())
}

/// Windows 11 still calls itself Windows 10 in the registry; the build number tells them apart.
#[cfg_attr(not(windows), allow(dead_code))]
fn os_name(build: u32, edition: Option<&str>) -> String {
    let name = if build >= 22000 {
        "Windows 11"
    } else {
        "Windows 10"
    };
    let edition = match edition.unwrap_or_default() {
        "" => return name.to_string(),
        "Core" => "Home",
        "CoreN" => "Home N",
        "CoreSingleLanguage" => "Home Single Language",
        "CoreCountrySpecific" => "Home China",
        "Professional" => "Pro",
        "ProfessionalN" => "Pro N",
        "ProfessionalEducation" => "Pro Education",
        "ProfessionalWorkstation" => "Pro for Workstations",
        "EnterpriseS" => "Enterprise LTSC",
        "IoTEnterprise" => "IoT Enterprise",
        "IoTEnterpriseS" => "IoT Enterprise LTSC",
        other => other,
    };
    format!("{name} {edition}")
}

/// The device ids Windows reports as plugged in right now for one device class.
#[cfg(windows)]
fn present_devices(class: &str) -> Vec<String> {
    use windows_sys::Win32::Devices::DeviceAndDriverInstallation::{
        CM_Get_Device_ID_ListW, CM_Get_Device_ID_List_SizeW, CM_GETIDLIST_FILTER_CLASS,
        CM_GETIDLIST_FILTER_PRESENT, CR_SUCCESS,
    };
    const FLAGS: u32 = CM_GETIDLIST_FILTER_CLASS | CM_GETIDLIST_FILTER_PRESENT;
    let class: Vec<u16> = class.encode_utf16().chain([0]).collect();
    let mut len = 0;
    let mut ids = Vec::new();
    // SAFETY: `class` is NUL-terminated and `ids` holds the length the first call reported.
    let ok = unsafe {
        CM_Get_Device_ID_List_SizeW(&mut len, class.as_ptr(), FLAGS) == CR_SUCCESS && {
            ids.resize(len as usize, 0u16);
            CM_Get_Device_ID_ListW(class.as_ptr(), ids.as_mut_ptr(), len, FLAGS) == CR_SUCCESS
        }
    };
    ids.split(|&c| c == 0)
        .filter(|id| ok && !id.is_empty())
        .map(String::from_utf16_lossy)
        .collect()
}

/// The device setup class of graphics cards and other display adapters.
#[cfg(windows)]
pub const GRAPHICS: &str = "{4d36e968-e325-11ce-bfc1-08002be10318}";

/// The id and driver key of each device in a class that is connected right now. Windows keeps the
/// drivers of devices you no longer have, so listing the class itself would show those too.
#[cfg(windows)]
pub fn present_drivers(class: &str) -> Vec<(String, winreg::RegKey)> {
    let hklm = winreg::RegKey::predef(winreg::enums::HKEY_LOCAL_MACHINE);
    let driver = |id: &str| {
        let device = hklm.open_subkey(format!("SYSTEM\\CurrentControlSet\\Enum\\{id}"))?;
        let key: String = device.get_value("Driver")?;
        hklm.open_subkey(format!("SYSTEM\\CurrentControlSet\\Control\\Class\\{key}"))
    };
    present_devices(class)
        .into_iter()
        .filter_map(|id| driver(&id).ok().map(|key| (id, key)))
        .collect()
}

/// The graphics cards in this PC, largest video memory first.
#[cfg(windows)]
pub fn gpus() -> Vec<Gpu> {
    let mut gpus: Vec<Gpu> = Vec::new();
    for (id, driver) in present_drivers(GRAPHICS) {
        // Virtual displays hang off ROOT, remote ones off SWD. Neither is a card you have.
        if !(id.starts_with("PCI\\") || id.starts_with("ACPI\\")) {
            continue;
        }
        if let Some(gpu) = read_gpu(&driver).filter(|new| gpus.iter().all(|g| g.name != new.name)) {
            gpus.push(gpu);
        }
    }
    gpus.sort_by_key(|g| std::cmp::Reverse(g.vram_gb));
    gpus
}

#[cfg(windows)]
fn read_gpu(driver: &winreg::RegKey) -> Option<Gpu> {
    let text = |name: &str| {
        let value: String = driver.get_value(name).ok()?;
        Some(clean(&value)).filter(|v| !v.is_empty())
    };
    // "Microsoft Basic Display Adapter" is what Windows calls a card without its own driver.
    let name = text("DriverDesc").filter(|name| !name.starts_with("Microsoft "))?;
    let memory = driver
        .get_raw_value("HardwareInformation.qwMemorySize")
        .or_else(|_| driver.get_raw_value("HardwareInformation.MemorySize"))
        .map(|v| le_u64(&v.bytes))
        .unwrap_or(0);
    Some(Gpu {
        vram_gb: gb(memory),
        // AMD prints its software version everywhere and the Windows one nowhere.
        driver: text("RadeonSoftwareVersion")
            .or_else(|| text("DriverVersion").map(|v| driver_label(&name, &v))),
        driver_date: text("DriverDate").and_then(|date| iso_date(&date)),
        name,
    })
}

#[cfg(windows)]
pub fn read() -> Specs {
    use winreg::enums::HKEY_LOCAL_MACHINE;
    use winreg::RegKey;

    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    let text = |key: &str, name: &str| -> Option<String> {
        hklm.open_subkey(key)
            .ok()?
            .get_value::<String, _>(name)
            .ok()
            .map(|s| clean(&s))
            .filter(|s| !s.is_empty())
    };

    const BIOS: &str = "HARDWARE\\DESCRIPTION\\System\\BIOS";
    const NT: &str = "SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion";
    let build = text(NT, "CurrentBuildNumber").and_then(|b| b.parse::<u32>().ok());
    let os_version = match (text(NT, "DisplayVersion"), build) {
        (Some(v), Some(b)) => Some(format!("{v} · build {b}")),
        (v, b) => v.or(b.map(|b| format!("Build {b}"))),
    };

    let mut kb = 0u64;
    // SAFETY: a plain out-pointer call; `kb` is only read when Windows reports success.
    let ram_ok = unsafe {
        windows_sys::Win32::System::SystemInformation::GetPhysicallyInstalledSystemMemory(&mut kb)
    } != 0;

    use windows_sys::Win32::System::Power::{
        PlatformRoleDesktop, PlatformRoleMobile, PlatformRoleSlate, PlatformRoleWorkstation,
        PowerDeterminePlatformRoleEx, POWER_PLATFORM_ROLE_V2,
    };
    // The call takes only a version number and returns a platform role.
    let role = unsafe { PowerDeterminePlatformRoleEx(POWER_PLATFORM_ROLE_V2) };
    let device = if role == PlatformRoleMobile || role == PlatformRoleSlate {
        "laptop"
    } else if role == PlatformRoleDesktop || role == PlatformRoleWorkstation {
        "desktop"
    } else {
        "unknown"
    };
    let screen = crate::detect::screen().unwrap_or_default();
    let cores = crate::detect::cores();
    Specs {
        device,
        cpu: text(
            "HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0",
            "ProcessorNameString",
        ),
        cores: cores.map_or(0, |c| c.physical),
        threads: cores.map_or(0, |c| c.logical),
        gpus: gpus(),
        ram_gb: if ram_ok {
            gb(kb.saturating_mul(1024))
        } else {
            None
        },
        width: screen.width,
        height: screen.height,
        refresh: screen.refresh.unwrap_or(0),
        board: text(BIOS, "BaseBoardProduct"),
        board_maker: text(BIOS, "BaseBoardManufacturer"),
        os: build.map(|b| os_name(b, text(NT, "EditionID").as_deref())),
        os_version,
        // SAFETY: takes nothing and only returns a number.
        booted_at: boot_time(std::time::SystemTime::now(), unsafe {
            windows_sys::Win32::System::SystemInformation::GetTickCount64()
        }),
    }
}

/// Nothing to read off Windows; the app only ships for Windows.
#[cfg(not(windows))]
pub fn read() -> Specs {
    Specs::default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_and_sizes_are_tidied() {
        assert_eq!(
            clean("  Intel(R) Core(TM)   i7-14700K "),
            "Intel(R) Core(TM) i7-14700K"
        );
        assert_eq!(gb(0), None);
        assert_eq!(gb(12 * (1 << 30)), Some(12));
        assert_eq!(gb(34_246_492_160), Some(32)); // 31.9 GB reads as the 32 GB that's installed
        assert_eq!(le_u64(&[0, 0, 0, 0, 3, 0, 0, 0]), 3 << 32);
        assert_eq!(le_u64(&[0, 0, 0, 0x80]), 0x8000_0000);
        assert_eq!(le_u64(&[]), 0);
    }

    #[test]
    fn driver_versions_read_the_way_the_vendor_prints_them() {
        assert_eq!(
            driver_label("NVIDIA GeForce RTX 4070", "32.0.15.6094"),
            "560.94"
        );
        assert_eq!(
            driver_label("NVIDIA GeForce RTX 4070", "31.0.15.3623"),
            "536.23"
        );
        assert_eq!(
            driver_label("AMD Radeon RX 7800 XT", "32.0.12033.1030"),
            "32.0.12033.1030"
        );
        assert_eq!(driver_label("NVIDIA GeForce RTX 4070", "odd"), "odd");
    }

    #[test]
    fn the_boot_time_is_the_clock_minus_the_uptime() {
        use std::time::{Duration, UNIX_EPOCH};
        let now = UNIX_EPOCH + Duration::from_secs(1_800_000_000);
        assert_eq!(boot_time(now, 90_500), Some(1_799_999_909));
        // A clock that was never set can't say when Windows started.
        assert_eq!(boot_time(UNIX_EPOCH, 1), None);
    }

    #[test]
    fn windows_11_is_told_apart_by_build() {
        assert_eq!(os_name(26100, Some("Professional")), "Windows 11 Pro");
        assert_eq!(os_name(19045, Some("Core")), "Windows 10 Home");
        assert_eq!(os_name(22631, Some("Enterprise")), "Windows 11 Enterprise");
        assert_eq!(os_name(22631, None), "Windows 11");
        assert_eq!(
            os_name(26100, Some("CoreSingleLanguage")),
            "Windows 11 Home Single Language"
        );
    }

    #[test]
    fn driver_dates_sort_and_bad_ones_are_dropped() {
        assert_eq!(iso_date("11-27-2026").as_deref(), Some("2026-11-27"));
        assert_eq!(iso_date("5-4-2024").as_deref(), Some("2024-05-04"));
        for bad in ["", "2024-05-04", "13-1-2024", "1-1", "May 4 2024"] {
            assert_eq!(iso_date(bad), None, "{bad:?}");
        }
    }

    #[test]
    fn reading_this_pc_never_fails() {
        let s = read();
        assert!(s.gpus.iter().all(|g| !g.name.is_empty()));
        #[cfg(windows)]
        assert!(matches!(s.device, "laptop" | "desktop" | "unknown"));
    }
}
