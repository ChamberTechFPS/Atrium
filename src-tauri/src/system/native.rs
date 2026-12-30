//! Only the compiled catalog supplies paths, service names, task names and power settings.
use super::{tasks, Field, R, UNFAMILIAR};
use std::{
    io::{Error, ErrorKind, Read},
    os::windows::{io::AsRawHandle, process::CommandExt},
    process::{Child, Command, Stdio},
    ptr::{null, null_mut},
    sync::mpsc,
    time::{Duration, Instant},
};
use windows_sys::{
    core::GUID,
    Win32::{
        Foundation::{LocalFree, WAIT_OBJECT_0},
        System::{
            Power::*, Services::*, SystemInformation::GetSystemDirectoryW,
            Threading::WaitForSingleObject,
        },
        UI::{Shell::*, WindowsAndMessaging::FindWindowW},
    },
};
use winreg::{enums::*, RegKey, RegValue};

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

/// Say what Windows meant by an error code.
fn refused(e: Error) -> String {
    match e.raw_os_error() {
        Some(5) => "Windows denied access to this setting. A policy or a security tool may be protecting it.".into(),
        Some(2 | 3) => "This PC doesn't have this setting.".into(),
        Some(1060) => "This PC doesn't have this service.".into(),
        Some(1072) => "Windows is removing this service. Restart the PC and scan again.".into(),
        Some(code) => format!("Windows reported error {code} for this setting."),
        None => "Windows couldn't complete this change.".into(),
    }
}

impl Field {
    fn root(&self) -> R<RegKey> {
        Ok(RegKey::predef(match self.hive.as_str() {
            "HKCU" => HKEY_CURRENT_USER,
            "HKLM" => HKEY_LOCAL_MACHINE,
            _ => return Err(UNFAMILIAR.into()),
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
                    .map_err(|_| "This PC doesn't have this service.")?;
                let start: u32 = key.get_value("Start").map_err(refused)?;
                if !(2..=4).contains(&start) {
                    return Err(
                        "Windows needs this service to start, so Atrium leaves it alone.".into(),
                    );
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
            Err(e) => return Err(refused(e)),
        };
        let bytes = &raw.bytes;
        if bytes.len() > 16384 {
            return Err(UNFAMILIAR.into());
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
                    return Err(UNFAMILIAR.into());
                }
                String::from_utf16(&units).map_err(|_| UNFAMILIAR)?
            }
            ("binary", REG_BINARY) => bytes.iter().map(|b| format!("{b:02x}")).collect(),
            _ => return Err(UNFAMILIAR.into()),
        };
        Ok(Some(s))
    }
    pub(super) fn write(&self, value: &Option<String>) -> R<()> {
        let Some(v) = value else {
            if !matches!(
                self.kind.as_str(),
                "sz" | "merge" | "dword" | "delete" | "binary"
            ) {
                return Err(UNFAMILIAR.into());
            }
            return self
                .root()?
                .open_subkey_with_flags(&self.key, KEY_SET_VALUE)
                .and_then(|k| k.delete_value(self.name()))
                .map_err(refused);
        };
        let number = || v.parse::<u32>().map_err(|_| UNFAMILIAR);
        match self.kind.as_str() {
            "service" => return set_service(&self.name, number()?),
            "tcp" => return tcp(&self.name, Some(v)).map(|_| ()),
            "task" => return task(&self.name, Some(v)).map(|_| ()),
            "shell" => return taskbar(Some(number()?)).map(|_| ()),
            "power" => return power(&self.name, Some(v)).map(|_| ()),
            _ => {}
        }
        let (k, _) = self
            .root()?
            .create_subkey_with_flags(&self.key, KEY_SET_VALUE)
            .map_err(refused)?;
        match self.kind.as_str() {
            "sz" | "merge" => k.set_value(self.name(), v),
            "dword" | "delete" => k.set_value(self.name(), &number()?),
            "binary" if v.is_ascii() && v.len() % 2 == 0 => {
                let bytes = (0..v.len())
                    .step_by(2)
                    .map(|i| u8::from_str_radix(&v[i..i + 2], 16))
                    .collect::<Result<Vec<_>, _>>()
                    .map_err(|_| UNFAMILIAR)?;
                k.set_raw_value(
                    self.name(),
                    &RegValue {
                        bytes,
                        vtype: REG_BINARY,
                    },
                )
            }
            _ => return Err(UNFAMILIAR.into()),
        }
        .map_err(refused)
    }
}

fn set_service(name: &str, start: u32) -> R<()> {
    if !(2..=4).contains(&start) {
        return Err(UNFAMILIAR.into());
    }
    // Leave the running instance and all other service properties alone.
    unsafe {
        let manager = OpenSCManagerW(null(), null(), SC_MANAGER_CONNECT);
        if manager.is_null() {
            return Err(refused(Error::last_os_error()));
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
            Err(refused(Error::last_os_error()))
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

fn system_tool(tool: &str) -> R<Command> {
    let mut buf = [0u16; 1024];
    let n = unsafe { GetSystemDirectoryW(buf.as_mut_ptr(), buf.len() as u32) } as usize;
    if n == 0 || n >= buf.len() {
        return Err(refused(Error::last_os_error()));
    }
    let path = std::path::PathBuf::from(String::from_utf16_lossy(&buf[..n])).join(tool);
    let mut cmd = Command::new(path);
    cmd.creation_flags(0x08000000);
    Ok(cmd)
}

/// How long a tool that only reads may take. A slow PC can need seconds just after sign-in.
const PATIENCE: Duration = Duration::from_secs(10);

/// What a tool that only reads prints, or None when it reports a failure. A tool that hangs is
/// ended, so never use this for a tool that changes something.
fn read_tool(cmd: &mut Command, limit: Duration) -> R<Option<Vec<u8>>> {
    let start = Instant::now();
    let ended = |child: &Child, limit: Duration| {
        // SAFETY: the handle stays open as long as `child`.
        unsafe {
            WaitForSingleObject(child.as_raw_handle(), limit.as_millis() as u32) == WAIT_OBJECT_0
        }
    };
    let mut child = cmd
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(refused)?;
    let mut pipe = child.stdout.take().unwrap();
    let (send, printed) = mpsc::channel();
    // Read on another thread, so neither a full pipe nor one that never closes blocks this one.
    std::thread::spawn(move || {
        let mut bytes = vec![];
        let _ = send.send(pipe.read_to_end(&mut bytes).map(|_| bytes));
    });
    let printed = printed.recv_timeout(limit);
    let (Ok(printed), true) = (
        printed,
        ended(&child, limit.saturating_sub(start.elapsed())),
    ) else {
        let _ = child.kill();
        ended(&child, Duration::from_secs(1));
        return Err("Windows took too long to report this setting. Scan again.".into());
    };
    let status = child.wait().map_err(refused)?;
    let printed = printed.map_err(refused)?;
    Ok(status.success().then_some(printed))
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
        Err(UNFAMILIAR.into())
    }
}
pub(super) fn tcp_state(name: &str, dump: &str) -> R<String> {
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
        .ok_or("Windows didn't report this network setting.")?;
    tcp_value(name, value)
}
/// Every TCP setting as Windows has it now.
pub(super) fn tcp_dump() -> R<String> {
    let mut netsh = system_tool("netsh.exe")?;
    let out = read_tool(netsh.args(["interface", "tcp", "dump"]), PATIENCE)?
        .ok_or("Windows didn't report its network settings.")?;
    Ok(String::from_utf8_lossy(&out)
        .replace('\0', "")
        .to_lowercase())
}
fn tcp(name: &str, set: Option<&str>) -> R<String> {
    if let Some(v) = set {
        let v = tcp_value(name, v)?;
        let output = system_tool("netsh.exe")?
            .args(["interface", "tcp", "set", "global"])
            .arg(format!("{name}={v}"))
            .output()
            .map_err(refused)?;
        if !output.status.success() {
            return Err("Windows refused to change this network setting.".into());
        }
        return Ok(v);
    }
    tcp_state(name, &tcp_dump()?)
}

#[test]
fn tcp_only_accepts_known_global_values() {
    let text="set supplemental autotuninglevel=disabled\nset global rss=enabled autotuninglevel=restricted ecncapability=enabled";
    assert_eq!(tcp_state("autotuninglevel", text).unwrap(), "restricted");
    assert!(tcp_state("rss", text).is_err());
    assert!(tcp_value("ecncapability", "malformed").is_err());
}

const NO_TASK: &str = "This PC doesn't have this scheduled task, or Windows hides it.";

fn task(name: &str, set: Option<&str>) -> R<String> {
    let args = match set {
        None => return read_task(name),
        Some("0") => ["/Change", "/TN", name, "/Disable"],
        Some("1") => ["/Change", "/TN", name, "/Enable"],
        _ => return Err(UNFAMILIAR.into()),
    };
    let out = system_tool("schtasks.exe")?
        .args(args)
        .output()
        .map_err(refused)?;
    if !out.status.success() {
        return Err("Windows refused to change this scheduled task.".into());
    }
    Ok(set.unwrap_or_default().into())
}
fn read_task(name: &str) -> R<String> {
    from_library(tasks::xml(name), || query_task(name))
}
fn from_library(
    answer: Result<Option<String>, i32>,
    tool: impl FnOnce() -> R<String>,
) -> R<String> {
    match answer {
        Ok(xml) => task_state(&xml.ok_or(NO_TASK)?),
        // The library didn't start or connect. The command-line tool may still work.
        Err(_) => tool(),
    }
}
fn query_task(name: &str) -> R<String> {
    let mut schtasks = system_tool("schtasks.exe")?;
    let out =
        read_tool(schtasks.args(["/Query", "/TN", name, "/XML"]), PATIENCE)?.ok_or(NO_TASK)?;
    task_state(&String::from_utf8_lossy(&out).replace('\0', ""))
}
fn task_state(xml: &str) -> R<String> {
    // Look only inside task Settings. A Trigger can have its own Enabled flag.
    let settings = xml
        .split_once("<Settings>")
        .and_then(|(_, s)| s.split_once("</Settings>"))
        .ok_or(UNFAMILIAR)?
        .0;
    if settings.contains("<Enabled>false</Enabled>") {
        Ok("0".into())
    } else if settings.contains("<Enabled>true</Enabled>") || !settings.contains("<Enabled>") {
        // Windows leaves the element out while a task is on, which is its default.
        Ok("1".into())
    } else {
        Err(UNFAMILIAR.into())
    }
}
fn taskbar(set: Option<u32>) -> R<String> {
    unsafe {
        let mut d: APPBARDATA = std::mem::zeroed();
        d.cbSize = std::mem::size_of::<APPBARDATA>() as u32;
        d.hWnd = FindWindowW(wide("Shell_TrayWnd").as_ptr(), null());
        if d.hWnd.is_null() {
            return Err("Windows Explorer isn't running, so the taskbar can't be read.".into());
        }
        if let Some(state) = set {
            if state > 3 {
                return Err(UNFAMILIAR.into());
            }
            d.lParam = state as isize;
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
            return Err("Windows didn't report an active power plan.".into());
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
        Err(refused(Error::from_raw_os_error(code as i32)))
    }
}
fn power(name: &str, set: Option<&str>) -> R<String> {
    const PLAN_CHANGED: &str = "The power plan changed in the meantime. Scan again.";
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
        _ => return Err(UNFAMILIAR.into()),
    };
    let (group, item) = (GUID::from_u128(sub), GUID::from_u128(setting));
    let (plan, id) = active()?;
    let battery = name == "battery-display";
    unsafe {
        if let Some(v) = set {
            let (key, n) = v.split_once('|').ok_or(UNFAMILIAR)?;
            if key != id {
                return Err(PLAN_CHANGED.into());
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
                n.parse().map_err(|_| UNFAMILIAR)?,
            ))?;
            if active()?.1 != id {
                return Err(PLAN_CHANGED.into());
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
    assert_eq!(
        task_state("<Settings><Hidden>true</Hidden></Settings>").unwrap(),
        "1"
    );
    assert_eq!(
        task_state("<Settings><Enabled>false</Enabled></Settings>").unwrap(),
        "0"
    );
    assert!(task_state("<Settings><Enabled>maybe</Enabled></Settings>").is_err());
    assert!(task_state("<Task></Task>").is_err());
}

#[test]
fn a_missing_task_reads_the_same_either_way() {
    let missing = r"\Atrium\No such task";
    assert_eq!(read_task(missing), Err(NO_TASK.into()));
    assert_eq!(query_task(missing), Err(NO_TASK.into()));
}

#[test]
fn only_a_library_that_fails_falls_back_to_the_tool() {
    let off = "<Settings><Enabled>false</Enabled></Settings>".to_owned();
    let unused = || panic!("the library answered");
    assert_eq!(from_library(Ok(Some(off)), unused), Ok("0".into()));
    assert_eq!(from_library(Ok(None), unused), Err(NO_TASK.into()));
    assert_eq!(from_library(Err(-1), || Ok("1".into())), Ok("1".into()));
}

#[test]
fn a_tool_that_hangs_is_ended() {
    let run = |tool: &str, args: &str, limit: Duration| {
        let start = Instant::now();
        let out = read_tool(system_tool(tool).unwrap().raw_arg(args), limit);
        (out, start.elapsed())
    };
    let (short, long) = (Duration::from_millis(500), Duration::from_secs(60));
    let flood = "for /L %i in (1,1,3000) do @echo 0123456789012345678901234567890123456789";

    // More than a pipe holds, and the exit code.
    let (out, _) = run("cmd.exe", &format!("/d /c {flood}"), long);
    assert_eq!(out.unwrap().unwrap().len(), 3000 * 42);
    assert_eq!(run("cmd.exe", "/d /c exit 1", long).0, Ok(None));

    // It never answers, or its own child keeps the pipe open, also after filling it.
    for (tool, args) in [
        ("ping.exe", "-n 30 127.0.0.1".to_owned()),
        ("cmd.exe", "/d /c ping -n 6 127.0.0.1".to_owned()),
        ("cmd.exe", format!("/d /c ({flood}) & ping -n 6 127.0.0.1")),
    ] {
        let (out, took) = run(tool, &args, short);
        assert!(out.unwrap_err().contains("too long"), "{args}");
        assert!(took < Duration::from_secs(4), "{args} took {took:?}");
    }
}

#[test]
#[ignore = "read-only native compatibility probe"]
fn both_ways_to_read_tasks_agree() {
    let fields = super::OPTIONS.iter().flat_map(|d| &d.fields);
    for name in fields.filter(|f| f.kind == "task").map(|f| &f.name) {
        assert!(tasks::xml(name).is_ok(), "the library didn't start");
        assert_eq!(read_task(name), query_task(name), "{name}");
    }
}
