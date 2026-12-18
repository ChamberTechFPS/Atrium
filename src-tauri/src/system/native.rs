//! Only the compiled catalog supplies paths, service names, task names and power settings.
use super::{err, Field, R};
use std::{
    io::{Error, ErrorKind},
    os::windows::process::CommandExt,
    ptr::{null, null_mut},
};
use windows_sys::{
    core::GUID,
    Win32::{
        Foundation::LocalFree,
        System::{Power::*, Services::*, SystemInformation::GetSystemDirectoryW},
        UI::{Shell::*, WindowsAndMessaging::FindWindowW},
    },
};
use winreg::{enums::*, RegKey, RegValue};

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

impl Field {
    fn root(&self) -> R<RegKey> {
        Ok(RegKey::predef(match self.hive.as_str() {
            "HKCU" => HKEY_CURRENT_USER,
            "HKLM" => HKEY_LOCAL_MACHINE,
            _ => return Err("Unknown registry hive".into()),
        }))
    }
    fn name(&self) -> &str {
        if self.name == "(Default)" {
            ""
        } else {
            &self.name
        }
    }
    pub(super) fn read(&self) -> R<Option<String>> {
        match self.kind.as_str() {
            "service" => {
                let key = self
                    .root()?
                    .open_subkey_with_flags(
                        format!(r"SYSTEM\CurrentControlSet\Services\{}", self.name),
                        KEY_QUERY_VALUE,
                    )
                    .map_err(|_| "Service unavailable")?;
                let start: u32 = key.get_value("Start").map_err(err)?;
                if !(2..=4).contains(&start) {
                    return Err("Unsupported startup type".into());
                }
                return Ok(Some(start.to_string()));
            }
            "tcp" => return tcp(&self.name, None).map(Some),
            "task" => return task(&self.name, None).map(Some),
            "shell" => return taskbar(None).map(Some),
            "power" => return power(&self.name, None).map(Some),
            _ => {}
        }
        let raw = match self
            .root()?
            .open_subkey_with_flags(&self.key, KEY_QUERY_VALUE)
            .and_then(|k| k.get_raw_value(self.name()))
        {
            Ok(v) => v,
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(err(e)),
        };
        let bytes = &raw.bytes;
        if bytes.len() > 16384 {
            return Err("Unexpected size".into());
        }
        let s = match (self.kind.as_str(), raw.vtype) {
            ("dword" | "delete", REG_DWORD) if bytes.len() == 4 => {
                u32::from_le_bytes(bytes[..].try_into().unwrap()).to_string()
            }
            ("sz" | "merge", REG_SZ) if bytes.len() % 2 == 0 => {
                let mut units: Vec<_> = bytes
                    .chunks_exact(2)
                    .map(|p| u16::from_le_bytes([p[0], p[1]]))
                    .collect();
                if units.pop() != Some(0) || units.contains(&0) {
                    return Err("Unexpected text encoding".into());
                }
                String::from_utf16(&units).map_err(err)?
            }
            ("binary", REG_BINARY) => bytes.iter().map(|b| format!("{b:02x}")).collect(),
            _ => return Err("Unexpected registry type".into()),
        };
        Ok(Some(s))
    }
    pub(super) fn write(&self, value: &Option<String>) -> R<()> {
        let Some(v) = value else {
            if !matches!(
                self.kind.as_str(),
                "sz" | "merge" | "dword" | "delete" | "binary"
            ) {
                return Err("Missing system value".into());
            }
            return self
                .root()?
                .open_subkey_with_flags(&self.key, KEY_SET_VALUE)
                .and_then(|k| k.delete_value(self.name()))
                .map_err(err);
        };
        match self.kind.as_str() {
            "service" => return set_service(&self.name, v.parse().map_err(err)?),
            "tcp" => return tcp(&self.name, Some(v)).map(|_| ()),
            "task" => return task(&self.name, Some(v)).map(|_| ()),
            "shell" => return taskbar(Some(v.parse().map_err(err)?)).map(|_| ()),
            "power" => return power(&self.name, Some(v)).map(|_| ()),
            _ => {}
        }
        let (k, _) = self
            .root()?
            .create_subkey_with_flags(&self.key, KEY_SET_VALUE)
            .map_err(err)?;
        match self.kind.as_str() {
            "sz" | "merge" => k.set_value(self.name(), v),
            "dword" | "delete" => k.set_value(self.name(), &v.parse::<u32>().map_err(err)?),
            "binary" if v.is_ascii() && v.len() % 2 == 0 => {
                let bytes = (0..v.len())
                    .step_by(2)
                    .map(|i| u8::from_str_radix(&v[i..i + 2], 16))
                    .collect::<Result<Vec<_>, _>>()
                    .map_err(err)?;
                k.set_raw_value(
                    self.name(),
                    &RegValue {
                        bytes,
                        vtype: REG_BINARY,
                    },
                )
            }
            _ => return Err("Invalid target".into()),
        }
        .map_err(err)
    }
}

fn set_service(name: &str, start: u32) -> R<()> {
    if !(2..=4).contains(&start) {
        return Err("Invalid service mode".into());
    }
    // Leave the running instance and all other service properties alone.
    unsafe {
        let manager = OpenSCManagerW(null(), null(), SC_MANAGER_CONNECT);
        if manager.is_null() {
            return Err(err(Error::last_os_error()));
        }
        let service = OpenServiceW(manager, wide(name).as_ptr(), SERVICE_CHANGE_CONFIG);
        let result = if service.is_null()
            || ChangeServiceConfigW(
                service,
                SERVICE_NO_CHANGE,
                start,
                SERVICE_NO_CHANGE,
                null(),
                null(),
                null_mut(),
                null(),
                null(),
                null(),
                null(),
            ) == 0
        {
            Err(err(Error::last_os_error()))
        } else {
            Ok(())
        };
        if !service.is_null() {
            CloseServiceHandle(service);
        }
        CloseServiceHandle(manager);
        result
    }
}

fn system_tool(tool: &str) -> R<std::process::Command> {
    let mut buf = [0u16; 1024];
    let n = unsafe { GetSystemDirectoryW(buf.as_mut_ptr(), buf.len() as u32) } as usize;
    if n == 0 || n >= buf.len() {
        return Err("Missing Windows directory".into());
    }

    let path = std::path::PathBuf::from(String::from_utf16(&buf[..n]).map_err(err)?).join(tool);
    let mut cmd = std::process::Command::new(path);
    cmd.creation_flags(0x08000000);
    Ok(cmd)
}

fn tcp_value(name: &str, value: &str) -> R<String> {
    if matches!(
        (name, value),
        (
            "autotuninglevel",
            "disabled" | "highlyrestricted" | "restricted" | "normal" | "experimental"
        ) | ("ecncapability", "enabled" | "disabled" | "default")
    ) {
        Ok(value.to_owned())
    } else {
        Err("Unrecognized TCP policy".into())
    }
}
fn tcp_state(name: &str, dump: &str) -> R<String> {
    let value = dump
        .lines()
        .map(str::trim)
        .find_map(|line| {
            line.strip_prefix("set global ")?
                .split_ascii_whitespace()
                .find_map(|word| {
                    let (key, v) = word.split_once('=')?;
                    (key == name).then_some(v)
                })
        })
        .ok_or("Cannot read the current TCP policy")?;
    tcp_value(name, value)
}
fn tcp(name: &str, set: Option<&str>) -> R<String> {
    let mut cmd = system_tool("netsh.exe")?;
    cmd.args(["interface", "tcp"]);
    if let Some(v) = set {
        let v = tcp_value(name, v)?;
        let output = cmd
            .args(["set", "global"])
            .arg(format!("{name}={v}"))
            .output()
            .map_err(err)?;
        if !output.status.success() {
            return Err("Windows refused the TCP change".into());
        }
        return Ok(v);
    }
    let out = cmd.arg("dump").output().map_err(err)?;
    if !out.status.success() {
        return Err("TCP settings unavailable".into());
    }
    tcp_state(
        name,
        &String::from_utf8_lossy(&out.stdout)
            .replace('\0', "")
            .to_lowercase(),
    )
}

#[test]
fn tcp_only_accepts_known_global_values() {
    let text="set supplemental autotuninglevel=disabled\nset global rss=enabled autotuninglevel=restricted ecncapability=enabled";
    assert_eq!(tcp_state("autotuninglevel", text).unwrap(), "restricted");
    assert!(tcp_state("rss", text).is_err());
    assert!(tcp_value("ecncapability", "malformed").is_err());
}

fn task(name: &str, set: Option<&str>) -> R<String> {
    let args = match set {
        None => ["/Query", "/TN", name, "/XML"],
        Some("0") => ["/Change", "/TN", name, "/Disable"],
        Some("1") => ["/Change", "/TN", name, "/Enable"],
        _ => return Err("Invalid task state".into()),
    };
    let out = system_tool("schtasks.exe")?
        .args(args)
        .output()
        .map_err(err)?;
    if !out.status.success() {
        return Err("Task missing or access denied".into());
    }
    if let Some(v) = set {
        return Ok(v.into());
    }
    // Look only inside task Settings. A Trigger can have its own Enabled flag.
    let xml = String::from_utf8_lossy(&out.stdout).replace('\0', "");
    task_state(&xml)
}
fn task_state(xml: &str) -> R<String> {
    let settings = xml
        .split_once("<Settings>")
        .and_then(|(_, s)| s.split_once("</Settings>"))
        .ok_or("Task settings unavailable")?
        .0;
    if settings.contains("<Enabled>false</Enabled>") {
        Ok("0".into())
    } else if settings.contains("<Enabled>true</Enabled>") {
        Ok("1".into())
    } else {
        Err("Unknown scheduled task state".into())
    }
}
fn taskbar(set: Option<isize>) -> R<String> {
    unsafe {
        let mut d: APPBARDATA = std::mem::zeroed();
        d.cbSize = std::mem::size_of::<APPBARDATA>() as u32;
        d.hWnd = FindWindowW(wide("Shell_TrayWnd").as_ptr(), null());
        if d.hWnd.is_null() {
            return Err("Explorer is not running".into());
        }
        if let Some(state) = set {
            if !(0..=3).contains(&state) {
                return Err("Invalid taskbar state".into());
            }
            d.lParam = state;
            SHAppBarMessage(ABM_SETSTATE, &mut d);
        }
        Ok(SHAppBarMessage(ABM_GETSTATE, &mut d).to_string())
    }
}

fn active() -> R<(GUID, String)> {
    unsafe {
        let mut ptr = null_mut();
        check(PowerGetActiveScheme(null_mut(), &mut ptr))?;
        if ptr.is_null() {
            return Err("No active power plan".into());
        }
        let g = *ptr;
        LocalFree(ptr.cast());
        let id = format!(
            "{:08x}{:04x}{:04x}{:016x}",
            g.data1,
            g.data2,
            g.data3,
            u64::from_be_bytes(g.data4)
        );
        Ok((g, id))
    }
}
fn check(code: u32) -> R<()> {
    if code == 0 {
        Ok(())
    } else {
        Err(err(Error::from_raw_os_error(code as i32)))
    }
}
fn power(name: &str, set: Option<&str>) -> R<String> {
    const CPU: u128 = 0x5453325182be482496c147b60b740d00;
    let (sub, setting): (u128, u128) = match name {
        "max" => (CPU, 0xbc5038f723e0496096da33abaf5935ec),
        "min" => (CPU, 0x893dee8e2bef41e089c6b55d0929964c),
        "parking" => (CPU, 0x0cc5b647c1df4637891adec35c318583),
        "usb" => (
            0x2a737441193044028d77b2bebba308a3,
            0x48e6b7a650f54782a5d453bb8f07e226,
        ),
        "pcie" => (
            0x501a4d1342af44299fd1a8218c268e20,
            0xee12f906d277404bb6dae5fa1a576df5,
        ),
        "display" | "battery-display" => (
            0x7516b95ff77644648c5306167f40cc99,
            0x3c0bc021c8a84e07a9736b14cbcb2b7e,
        ),
        "standby" => (
            0x238c9fa80aad41ed83f497be242c8f20,
            0x29f6c1db86da48c59fdbf2b67b1f44da,
        ),
        "disk" => (
            0x0012ee4790414b5d9b77535fba8b1442,
            0x6738e2c4e8a54a42b16ae040e769756e,
        ),
        _ => return Err("Unknown power option".into()),
    };
    let (group, item) = (GUID::from_u128(sub), GUID::from_u128(setting));
    let (plan, id) = active()?;
    let battery = name == "battery-display";
    unsafe {
        if let Some(v) = set {
            let (key, n) = v.split_once('|').ok_or("Missing power plan")?;
            if key != id {
                return Err("Active power plan changed".into());
            }
            let write = if battery {
                PowerWriteDCValueIndex
            } else {
                PowerWriteACValueIndex
            };
            check(write(
                null_mut(),
                &plan,
                &group,
                &item,
                n.parse().map_err(err)?,
            ))?;
            if active()?.1 != id {
                return Err("Active power plan changed".into());
            }
            check(PowerSetActiveScheme(null_mut(), &plan))?;
        }
        let query = if battery {
            PowerReadDCValueIndex
        } else {
            PowerReadACValueIndex
        };
        let mut value = 0;
        check(query(null_mut(), &plan, &group, &item, &mut value))?;
        Ok(format!("{id}|{value}"))
    }
}

#[test]
fn task_settings_not_trigger() {
    assert_eq!(task_state("<Triggers><Enabled>false</Enabled></Triggers><Settings><Enabled>true</Enabled></Settings>").unwrap(),"1");
    assert!(task_state("<Settings></Settings>").is_err());
}
