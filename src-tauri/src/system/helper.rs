//! Machine-wide changes run in a second, elevated copy of Atrium. Its request holds setting IDs
//! and fingerprints only: writes come from a fresh read and undo from the protected vault, so a
//! file the user can edit never supplies a value. The copy leaves its reasons in the vault, and
//! the app reads every setting again to decide what happened.
use super::{alternate, lookup, vault::Vault, Definition, Refusals, State, ThisPc, Windows};
use crate::{
    digest,
    history::Change,
    specs::{self, Specs},
    R,
};
use std::collections::HashSet;

const FLAG: &str = "--atrium-windows";

type Entry<'a> = (&'static Definition, &'a str);

pub fn fingerprint(id: &str, before: &State) -> String {
    digest(serde_json::to_string(&(id, before)).unwrap().as_bytes())
}

/// Do the work when this process is the elevated copy. None when it's the app.
pub fn run(args: &[String]) -> Option<i32> {
    if args.get(1).map(String::as_str) != Some(FLAG) {
        return None;
    }
    let [_, _, action, scope] = args else {
        return Some(1);
    };
    let Ok(entries) = validate(action, scope) else {
        return Some(1);
    };
    let vault = Vault::open();
    let refusals = perform(&ThisPc, &vault, &specs::read(), action == "undo", &entries);
    if refusals.is_empty() {
        return Some(0);
    }
    // If this fails the app still sees what didn't change, only without the reason.
    let _ = vault.refuse(std::process::id(), &refusals);
    Some(1)
}

pub(super) fn perform(
    pc: &impl Windows,
    vault: &Vault,
    hw: &Specs,
    undo: bool,
    entries: &[Entry],
) -> Refusals {
    entries
        .iter()
        .filter_map(|(d, hash)| {
            let done = if undo {
                restore(pc, vault, d, hash)
            } else {
                apply(pc, vault, hw, d, hash)
            };
            done.err().map(|why| (d.id.clone(), why))
        })
        .collect()
}

fn apply(pc: &impl Windows, vault: &Vault, hw: &Specs, d: &Definition, hash: &str) -> R<()> {
    let current = pc.read(d)?;
    d.compatible(hw)?;
    if fingerprint(&d.id, &current) != hash {
        return Err("This setting changed after the scan. Scan again.".into());
    }
    let after = Some(d.desired(&current)?);
    vault.save(hash, &current, &after)?;
    pc.write(d, &current, &after)
}

/// The fingerprint a backup is filed under proves which setting it belongs to and what it held.
pub(super) fn check(d: &Definition, original: &State, hash: &str) -> R<()> {
    if fingerprint(&d.id, original) != hash {
        return Err("The protected backup of this setting is damaged.".into());
    }
    Ok(())
}

fn restore(pc: &impl Windows, vault: &Vault, d: &Definition, hash: &str) -> R<()> {
    let current = pc.read(d)?;
    let original = vault.original(hash)?;
    check(d, &original, hash)?;
    // Backups from before 0.8 don't say what was written, so assume today's target.
    let wrote = match vault.written(hash) {
        Some(wrote) => wrote,
        None => Some(d.desired(&original)?),
    };
    let undo = d.roll_back(&original, &wrote, &current)?;
    if current != undo.target {
        return pc.write(d, &current, &undo.target);
    }
    match undo.note {
        Some(_) => Err("This setting changed after Atrium set it, so it was left alone.".into()),
        None => Ok(()),
    }
}

/// The complete command line of one request: setting IDs and what they held before.
pub(super) fn request(changes: &[&Change]) -> String {
    let entries: Vec<_> = changes
        .iter()
        .map(|c| format!("{}:{}", c.id, fingerprint(&c.id, &c.before)))
        .collect();
    entries.join(",")
}

pub(super) fn validate<'a>(action: &str, scope: &'a str) -> R<Vec<Entry<'a>>> {
    let invalid = || "Atrium refused an invalid request.".to_string();
    if !matches!(action, "apply" | "undo") {
        return Err(invalid());
    }
    let mut seen = HashSet::new();
    scope
        .split(',')
        .map(|entry| {
            let (id, hash) = entry.split_once(':').ok_or_else(invalid)?;
            let d = lookup(id)?;
            if !d.admin
                || hash.len() != 64
                || !hash.bytes().all(|b| b.is_ascii_hexdigit())
                || !seen.insert(id)
                || alternate(id).is_some_and(|s| seen.contains(s))
            {
                return Err(invalid());
            }
            Ok((d, hash))
        })
        .collect()
}

/// Ask Windows for permission, run the elevated copy and wait for it. An error means it never
/// started, so nothing changed.
pub(super) fn elevate(undo: bool, changes: &[&Change]) -> R<Refusals> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Foundation::{CloseHandle, GetLastError};
    use windows_sys::Win32::System::Threading::{
        GetExitCodeProcess, GetProcessId, WaitForSingleObject, INFINITE,
    };
    use windows_sys::Win32::UI::Shell::{
        ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW,
    };

    let action = if undo { "undo" } else { "apply" };
    let scope = request(changes);
    validate(action, &scope)?;
    let wide = |s: &std::ffi::OsStr| s.encode_wide().chain(Some(0)).collect::<Vec<u16>>();
    let exe = std::env::current_exe().map_err(|_| "Atrium can't find its own program file.")?;
    let exe = wide(exe.as_os_str());
    let params = wide(format!("{FLAG} {action} {scope}").as_ref());
    let verb = wide("runas".as_ref());
    // SAFETY: a zeroed SHELLEXECUTEINFOW with cbSize set is the documented call; the three
    // strings are NUL-terminated and outlive it, and the process handle is closed below.
    unsafe {
        let mut info: SHELLEXECUTEINFOW = std::mem::zeroed();
        info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
        info.fMask = SEE_MASK_NOCLOSEPROCESS;
        info.lpVerb = verb.as_ptr();
        info.lpFile = exe.as_ptr();
        info.lpParameters = params.as_ptr();
        if ShellExecuteExW(&mut info) == 0 || info.hProcess.is_null() {
            return Err(launch_error(GetLastError()));
        }
        WaitForSingleObject(info.hProcess, INFINITE);
        let mut code = 1;
        GetExitCodeProcess(info.hProcess, &mut code);
        let helper = GetProcessId(info.hProcess);
        CloseHandle(info.hProcess);
        Ok(match code {
            0 => Refusals::new(),
            _ => Vault::open().refusals(helper),
        })
    }
}

pub(super) fn launch_error(code: u32) -> String {
    use windows_sys::Win32::Foundation::ERROR_CANCELLED;
    match code {
        ERROR_CANCELLED => "You declined the Windows prompt. Nothing was changed.".into(),
        code => format!("Windows couldn't start the step that needs administrator rights (error {code}). Nothing was changed."),
    }
}
