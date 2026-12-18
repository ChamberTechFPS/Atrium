//! This allowlist is part of the executable. Profiles can only opt in by ID.
mod native;
use crate::{digest, err, specs, Change, History, Pick, R};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{collections::HashSet, path::Path, sync::LazyLock};
use winreg::{enums::*, RegKey};
type State = Option<String>;

#[derive(Deserialize)]
struct Field {
    hive: String,
    key: String,
    name: String,
    #[serde(rename = "type")]
    kind: String,
    set: State,
}
#[derive(Deserialize)]
struct Definition {
    id: String,
    name: String,
    target: String,
    admin: bool,
    fields: Vec<Field>,
}
static OPTIONS: LazyLock<Vec<Definition>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../src/windows.json")).expect("compiled PC catalog")
});

fn lookup(id: &str) -> R<&'static Definition> {
    OPTIONS
        .iter()
        .find(|d| d.id == id && !d.fields.is_empty())
        .ok_or_else(|| "Unknown or reference-only PC setting".into())
}
fn merge(old: &str, flag: &str) -> R<String> {
    let name = flag.split_once('=').ok_or("Missing flag")?.0;
    let mut found = false;
    let mut parts = vec![];
    for piece in old.split_inclusive(';') {
        let item = piece.trim_end_matches(';').trim();
        if let Some((k, v)) = item.split_once('=') {
            if k.trim().eq_ignore_ascii_case(name) {
                if found || !matches!(v.trim(), "1" | "0") {
                    return Err("Unrecognized DirectX preference".into());
                }
                found = true;
                if v.trim() == "1" {
                    parts.push(piece)
                } else {
                    parts.push(flag);
                    if piece.ends_with(';') {
                        parts.push(";")
                    }
                }
                continue;
            }
        } else if !item.is_empty() {
            return Err("Unknown DirectX format".into());
        }
        parts.push(piece)
    }
    let mut out = parts.concat();
    if !found {
        if !out.is_empty() && !out.ends_with(';') {
            out.push(';')
        }
        out.push_str(flag);
        out.push(';');
    }
    Ok(out)
}
impl Definition {
    fn compatible(&self, hw: &specs::Specs) -> R<()> {
        if self.id == "kernel-memory" && hw.ram_gb.unwrap_or_default() < 8 {
            return Err("Requires at least 8 GB of RAM".into());
        }
        if self.id == "power-processor"
            && (hw.cores == 0
                || hw.cpu.is_none()
                || hw.cores > 8
                    && hw
                        .cpu
                        .as_ref()
                        .is_some_and(|s| s.to_ascii_uppercase().contains("X3D")))
        {
            return Err("Keeping the CPU’s core parking policy for this processor".into());
        }
        Ok(())
    }
    // Preserve 0.2 single-value backups including the difference between missing and empty.
    fn simple(&self) -> bool {
        self.fields.len() == 1 && self.fields[0].kind != "delete"
    }
    fn pack(&self, values: Vec<State>) -> R<State> {
        if values.len() != self.fields.len() || values.is_empty() {
            return Err("Incomplete PC setting".into());
        }
        if self.simple() {
            Ok(values.into_iter().next().unwrap())
        } else {
            Ok(Some(serde_json::to_string(&values).map_err(err)?))
        }
    }
    fn unpack(&self, s: &State) -> R<Vec<State>> {
        if self.simple() {
            return Ok(vec![s.clone()]);
        }
        let values: Vec<State> =
            serde_json::from_str(s.as_deref().ok_or("Missing backup")?).map_err(err)?;
        if values.len() != self.fields.len() {
            return Err("Backup format changed".into());
        }
        Ok(values)
    }
    fn read(&self) -> R<State> {
        self.pack(self.fields.iter().map(Field::read).collect::<R<_>>()?)
    }
    fn desired(&self, before: &State) -> R<String> {
        if self.id == "classic-menu" && before.as_ref().is_some_and(|s| !s.is_empty()) {
            return Err("A custom menu handler is installed. Keeping it in place.".into());
        }
        let mut values = self.unpack(before)?;
        let mut scheme = None;
        for (f, old) in self.fields.iter().zip(&mut values) {
            let v = old.as_deref().unwrap_or_default();
            let set = f.set.as_deref().unwrap_or_default();
            *old = match f.kind.as_str() {
                "merge" => Some(merge(v, set)?),
                "power" => {
                    let id = v.split_once('|').ok_or("Missing active power plan")?.0;
                    if scheme.replace(id.to_owned()).is_some_and(|s| s != id) {
                        return Err("Power plan changed during scan".into());
                    }
                    Some(format!("{id}|{set}"))
                }
                "shell" => Some((v.parse::<u32>().map_err(err)? | 1).to_string()),
                "binary" if old.is_some() && v.len() != set.len() => {
                    return Err("Unexpected visual preferences format".into())
                }
                _ => f.set.clone(),
            }
        }
        self.pack(values)?.ok_or_else(|| "No target".into())
    }
    fn describe(&self, before: &State) -> String {
        let Ok(values) = self.unpack(before) else {
            return "Unknown".into();
        };
        if self.desired(before).ok().as_ref() == before.as_ref() {
            return self.target.clone();
        }
        if values.iter().all(Option::is_none) {
            return "Windows default".into();
        }
        if self.fields[0].kind == "power" {
            let labels: Vec<_> = values
                .iter()
                .flatten()
                .filter_map(|s| s.split_once('|'))
                .map(|(_, v)| match self.id.as_str() {
                    "power-processor" => format!("{v}%"),
                    "power-usb" | "power-pcie" => "Power saving on".into(),
                    _ if v == "0" => "Never".into(),
                    _ => format!("{v} sec"),
                })
                .collect();
            return labels.join(" / ");
        }
        if values.len() > 1 {
            let all = |v: &str| values.iter().all(|s| s.as_deref() == Some(v));
            if all("1") && self.target == "Off" {
                return "On".into();
            }
            if self.id == "dark" && all("1") {
                return "Light".into();
            }
            if self.id == "mouse-accel-off" && matches!(values[0].as_deref(), Some("1" | "2")) {
                return "On".into();
            }
            let count = self
                .fields
                .iter()
                .zip(&values)
                .filter(|(f, v)| &f.set == *v)
                .count();
            return format!("{count} of {} already match", values.len());
        }
        let v = values[0].as_deref().unwrap_or_default();
        match self.fields[0].kind.as_str() {
            "service" => match v {
                "2" => "Automatic",
                "3" => "Manual",
                _ => "Disabled",
            }
            .into(),
            "task" => "Enabled".into(),
            "tcp" => match v {
                "highlyrestricted" => "Highly restricted",
                "enabled" => "Enabled",
                "disabled" => "Disabled",
                "experimental" => "Experimental",
                "restricted" => "Restricted",
                _ => "Windows default",
            }
            .into(),
            "shell" => "Always visible".into(),
            "delete" => "Custom override".into(),
            "merge" => if v.to_lowercase().contains("swapeffectupgradeenable") {
                "Off"
            } else {
                "Windows default"
            }
            .into(),
            _ => match self.id.as_str() {
                "menu-delay-off" | "hung-app" | "app-timeout" | "service-timeout" => {
                    format!("{v} ms")
                }
                "min-animate" => "Standard".into(),
                "taskbar-left" if v == "1" => "Centered".into(),
                "file-ext" if v == "1" => "Hidden".into(),
                "hidden" if v == "2" => "Hidden".into(),
                "this-pc" if v == "2" => "Quick access".into(),
                "gpu-scheduling" if v == "1" => "Off".into(),
                "capture-policy" if v == "1" => "Allowed".into(),
                "background" if v == "1" => "Allowed".into(),
                "network-throttle-off" => format!("Limit {v}"),
                "classic-menu" => "Custom menu".into(),
                _ if self.target == "Off"
                    && v == "0"
                    && self.fields[0].set.as_deref() == Some("1") =>
                {
                    "On".into()
                }
                "game-mode-on" | "auto-game-mode" | "vbs-on" | "memory-integrity-on"
                    if v == "0" =>
                {
                    "Off".into()
                }
                _ if self.target == "Off"
                    && v == "1"
                    && self.fields[0].set.as_deref() == Some("0") =>
                {
                    "On".into()
                }
                _ if self.target == "Hidden" && v == "1" => "Visible".into(),
                _ => "Custom setting".into(),
            },
        }
    }
    // A crash or denied write can leave a mix of original and applied values.
    // Preserve any other value as an external change, including a switched plan.
    fn check_restore(&self, original: &State, current: &State) -> R<()> {
        let start = self.unpack(original)?;
        let wanted = self.unpack(&Some(self.desired(original)?))?;
        let now = self.unpack(current)?;
        if now
            .iter()
            .enumerate()
            .any(|(i, x)| x != &start[i] && x != &wanted[i])
        {
            return Err(format!(
                "{} changed outside Atrium. Kept your newer settings.",
                self.name
            ));
        }
        Ok(())
    }
    fn commit(&self, from: &State, to: &State) -> R<()> {
        transaction(
            &self.unpack(from)?,
            &self.unpack(to)?,
            |i| self.fields[i].read(),
            |i, v| self.fields[i].write(v),
        )
    }
}

// Every field in a card is a single transaction. Only roll back values that still
// match our attempted write, leaving concurrent edits to other values intact.
fn transaction(
    from: &[State],
    to: &[State],
    read: impl Fn(usize) -> R<State>,
    write: impl Fn(usize, &State) -> R<()>,
) -> R<()> {
    let mut touched = Vec::new();
    let attempt = (|| {
        for i in 0..from.len() {
            if read(i)? != from[i] {
                return Err("Windows changed during review. Scan again.".into());
            }
            if from[i] != to[i] {
                touched.push(i);
                write(i, &to[i])?;
            }
        }
        for (i, expected) in to.iter().enumerate() {
            if read(i)? != *expected {
                return Err("Windows did not keep this choice".into());
            }
        }
        Ok(())
    })();
    if attempt.is_err() {
        for i in touched.into_iter().rev() {
            if read(i).as_ref() == Ok(&to[i]) {
                let _ = write(i, &from[i]);
            }
        }
    }
    attempt
}

fn alternate(id: &str) -> Option<&'static str> {
    match id {
        "power-oled" => Some("power-display"),
        "power-display" => Some("power-oled"),
        _ => None,
    }
}
fn eligible(d: &Definition, hw: &specs::Specs, h: &History, now: &State) -> R<()> {
    d.compatible(hw)?;
    if let Some(other) = alternate(&d.id).and_then(|id| h.original.get(id)) {
        if other.before.as_ref() != Some(&other.after) && !other.after.is_empty() {
            return Err("Restore the previous display timeout before switching".into());
        }
    }
    if d.fields[0].kind == "power" {
        if let Some(original) = h.original.get(&d.id) {
            let scheme = |s: &State| -> R<String> {
                Ok(d.unpack(s)?[0]
                    .as_deref()
                    .and_then(|s| s.split_once('|'))
                    .ok_or("Unknown power plan")?
                    .0
                    .into())
            };
            if scheme(&original.before)? != scheme(now)? {
                return Err("Switch back to the power plan used for the original backup".into());
            }
        }
    }
    Ok(())
}
pub fn scan(hw: &specs::Specs, h: &History) -> Vec<Value> {
    OPTIONS
        .iter()
        .map(|d| {
            scan_one(d, hw, h).unwrap_or_else(
                |why| json!({"id":d.id,"now":null,"want":"","supported":false,"issue":why}),
            )
        })
        .collect()
}
fn scan_one(d: &Definition, hw: &specs::Specs, h: &History) -> R<Value> {
    if d.fields.is_empty() {
        return Err("Guide only".into());
    }
    let now = d.read()?;
    eligible(d, hw, h, &now)?;
    let want = d.desired(&now)?;
    let reset = changed_back(d, h, &now, &want);
    Ok(
        json!({"id":d.id,"now":now,"want":want,"supported":true,"current":d.describe(&now),"reset":reset}),
    )
}
// True when Atrium's last write for this choice was an apply and Windows no longer has it.
// `after` is the last value Atrium wrote. An apply only records values that meet the target, so
// the target check also excludes undos recorded before the `restored` flag existed. Comparing
// with the current target rather than the stored string ignores unrelated edits to a merged
// value, such as another DirectX preference.
fn changed_back(d: &Definition, h: &History, now: &State, want: &str) -> bool {
    h.original.get(&d.id).is_some_and(|o| {
        let applied = Some(o.after.clone());
        !o.restored && now.as_deref() != Some(want) && d.desired(&applied).ok() == applied
    })
}

// A privileged request contains IDs and fingerprints only. Derive writes from
// a fresh machine read and derive undo from a separately protected snapshot.
// The per-user history file never supplies values to a privileged write.
fn fingerprint(id: &str, before: &State) -> String {
    digest(serde_json::to_string(&(id, before)).unwrap().as_bytes())
}
fn admin_change(d: &Definition, hash: &str, undo: bool, hw: &specs::Specs) -> R<()> {
    let current = d.read()?;
    let path = r"SOFTWARE\Atrium\Recovery";
    let root = RegKey::predef(HKEY_LOCAL_MACHINE);
    if undo {
        let prior: String = root
            .open_subkey_with_flags(path, KEY_QUERY_VALUE)
            .map_err(err)?
            .get_value(hash)
            .map_err(err)?;
        let original: State = serde_json::from_str(&prior).map_err(err)?;
        if fingerprint(&d.id, &original) != hash {
            return Err("Invalid recovery snapshot".into());
        }
        if original == current {
            return Ok(());
        }
        d.check_restore(&original, &current)?;
        d.commit(&current, &original)
    } else {
        d.compatible(hw)?;
        if fingerprint(&d.id, &current) != hash {
            return Err("Machine settings changed".into());
        }
        let after = Some(d.desired(&current)?);
        let (recovery, _) = root
            .create_subkey_with_flags(path, KEY_SET_VALUE | KEY_QUERY_VALUE)
            .map_err(err)?;
        let prior = serde_json::to_string(&current).map_err(err)?;
        recovery.set_value(hash, &prior).map_err(err)?;
        if recovery.get_value::<String, _>(hash).map_err(err)? != prior {
            return Err("Could not verify machine backup".into());
        }
        d.commit(&current, &after)
    }
}
fn validate<'a>(action: &str, scope: &'a str) -> R<Vec<(&'static Definition, &'a str)>> {
    if !matches!(action, "apply" | "undo") {
        return Err("Invalid action".into());
    }
    let mut seen = HashSet::new();
    scope
        .split(',')
        .map(|entry| {
            let (id, hash) = entry.split_once(':').ok_or("Malformed request")?;
            let d = lookup(id)?;
            if !d.admin
                || hash.len() != 64
                || !hash.bytes().all(|b| b.is_ascii_hexdigit())
                || !seen.insert(id)
                || alternate(id).is_some_and(|s| seen.contains(s))
            {
                return Err("Invalid machine selection".into());
            }
            Ok((d, hash))
        })
        .collect()
}
pub fn helper(args: &[String]) -> Option<i32> {
    if args.get(1).map(String::as_str) != Some("--atrium-windows") {
        return None;
    }
    let [_, _, action, scope] = args else {
        return Some(1);
    };
    let Ok(entries) = validate(action, scope) else {
        return Some(1);
    };
    let hw = specs::read();
    let mut failed = false;
    for (d, hash) in entries {
        failed |= admin_change(d, hash, action == "undo", &hw).is_err();
    }
    Some(if failed { 1 } else { 0 })
}
fn machine(changes: &[Change], undo: bool) -> R<()> {
    let keys: Vec<_> = changes
        .iter()
        .filter(|c| lookup(&c.id).is_ok_and(|d| d.admin))
        .map(|c| format!("{}:{}", c.id, fingerprint(&c.id, &c.before)))
        .collect();
    if keys.is_empty() {
        return Ok(());
    }
    let scope = keys.join(",");
    let action = if undo { "undo" } else { "apply" };
    validate(action, &scope)?;
    elevate(action, &scope)
}

// Adapted from GameOptimizer, src-tauri/src/tweaks.rs.
// The action, allowlisted IDs and pre-change hashes are the only arguments.
fn elevate(action: &str, scope: &str) -> Result<(), String> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_CANCELLED};
    use windows_sys::Win32::System::Threading::{
        GetExitCodeProcess, WaitForSingleObject, INFINITE,
    };
    use windows_sys::Win32::UI::Shell::{
        ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW,
    };

    let wide = |s: &std::ffi::OsStr| s.encode_wide().chain(Some(0)).collect::<Vec<u16>>();
    let exe = wide(
        std::env::current_exe()
            .map_err(|e| e.to_string())?
            .as_os_str(),
    );
    // The complete request has already passed validate().
    let params = wide(format!("--atrium-windows {action} {scope}").as_ref());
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
            return Err(if GetLastError() == ERROR_CANCELLED {
                "You said no at the Windows permission prompt, so the whole-PC tweaks weren't changed.".into()
            } else {
                "Windows couldn't start the step that needs administrator rights.".into()
            });
        }
        WaitForSingleObject(info.hProcess, INFINITE);
        let mut code = 1u32;
        GetExitCodeProcess(info.hProcess, &mut code);
        CloseHandle(info.hProcess);
        if code != 0 {
            return Err(
                "Windows refused some of the changes that need administrator rights.".into(),
            );
        }
    }
    Ok(())
}

fn reports(changes: &[Change]) -> R<Vec<Value>> {
    changes.iter().map(|c|{
   let d=lookup(&c.id)?;
   Ok(json!({"id":d.id,"label":d.name,"before":d.describe(&c.before),"after":d.target,"status":"Check settings"}))
 }).collect()
}
pub fn apply(dir: &Path, picks: &[Pick]) -> R<Vec<String>> {
    let old = History::read(dir)?;
    let hw = specs::read();
    let mut seen = HashSet::new();
    let mut changes = vec![];
    for p in picks {
        let d = lookup(&p.id)?;
        if !seen.insert(p.id.as_str()) || alternate(&p.id).is_some_and(|s| seen.contains(s)) {
            return Err("Select just one display timeout and remove duplicates.".into());
        }
        let before = d.read()?;
        eligible(d, &hw, &old, &before)?;
        if before != p.now || d.desired(&before)? != p.value {
            return Err(format!("{} changed. Scan again.", d.name));
        }
        if before.as_ref() != Some(&p.value) {
            changes.push(Change {
                id: p.id.clone(),
                before,
                after: p.value.clone(),
                location: String::new(),
                restored: false,
            });
        }
    }
    if changes.is_empty() {
        return Err("No applicable changes.".into());
    }
    let mut pending = old.clone();
    pending.record(changes.clone());
    // Delay eviction of the tenth session until the new write is confirmed.
    pending
        .sessions
        .extend_from_slice(old.sessions.get(9..).unwrap_or_default());
    pending.sessions[0].report = reports(&changes)?;
    pending.save(dir)?;
    let admin_error = machine(&changes, false).err();
    let mut warnings = vec![];
    if let Some(message) = &admin_error {
        warnings.push(message.clone())
    }
    let mut retained = vec![];
    let mut statuses = vec![];
    for c in changes {
        let d = lookup(&c.id)?;
        let desired = Some(c.after.clone());
        if !d.admin && admin_error.is_none() {
            if let Err(e) = d.commit(&c.before, &desired) {
                warnings.push(format!("{} — {e}", d.name))
            }
        }
        let after = d.read();
        if after.as_ref() == Ok(&c.before) {
            warnings.push(format!("{} stayed unchanged.", d.name));
            continue;
        }
        if after.as_ref() == Ok(&desired) {
            statuses.push("Verified")
        } else {
            warnings.push(format!(
                "Check {}. Windows did not confirm all values. The backup was kept.",
                d.name
            ));
            statuses.push("Check settings")
        }
        retained.push(c);
    }
    let mut history = old;
    if retained.is_empty() {
        history.save(dir)?;
        return Err(warnings
            .into_iter()
            .next()
            .unwrap_or_else(|| "Windows kept the previous settings.".into()));
    }
    let mut report = reports(&retained)?;
    for (r, status) in report.iter_mut().zip(statuses) {
        r["status"] = json!(status)
    }
    history.record(retained);
    history.sessions[0].report = report;
    history.save(dir)?;
    Ok(warnings)
}

pub fn restore(changes: &[Change]) -> R<()> {
    let mut active = vec![];
    for c in changes.iter().filter(|c| c.location.is_empty()) {
        let d = lookup(&c.id)?;
        if d.fields[0].kind == "power" && c.before.as_ref() == Some(&c.after) {
            continue;
        }
        let now = d.read()?;
        if now == c.before {
            continue;
        }
        if d.desired(&c.before)? != c.after {
            return Err(format!(
                "The saved target for {} changed. Kept the current setting.",
                d.name
            ));
        }
        d.check_restore(&c.before, &now)?;
        active.push(c.clone())
    }
    machine(&active, true)?;
    for c in active {
        let d = lookup(&c.id)?;
        if !d.admin {
            let current = d.read()?;
            d.check_restore(&c.before, &current)?;
            d.commit(&current, &c.before)?
        }
        if d.read()? != c.before {
            return Err(format!("Could not verify restoration of {}.", d.name));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn catalog_scope_and_recovery() {
        for d in OPTIONS.iter().filter(|d| !d.fields.is_empty()) {
            let values: Vec<State> = d
                .fields
                .iter()
                .map(|f| {
                    assert_eq!(d.admin, f.hive == "HKLM");
                    match f.kind.as_str() {
                        "power" => Some("scheme|900".into()),
                        "shell" => Some("2".into()),
                        "delete" => Some("43".into()),
                        "task" | "service" => Some("3".into()),
                        _ => None,
                    }
                })
                .collect();
            let before = d.pack(values.clone()).unwrap();
            assert_eq!(d.unpack(&before).unwrap(), values);
            let after = d.desired(&before).unwrap();
            assert_eq!(d.desired(&Some(after.clone())).unwrap(), after);
            let scope = format!("{}:{}", d.id, fingerprint(&d.id, &before));
            assert_eq!(validate("apply", &scope).is_ok(), d.admin)
        }
        assert!(validate("apply", "disable-vbs:x").is_err());
        assert!(validate("undo", "gpu-scheduling:bad").is_err());
        let key = format!("gpu-scheduling:{}", "a".repeat(64));
        assert!(validate("apply", &format!("{key},{key}")).is_err());
        assert!(validate("run", &key).is_err());
        assert!(lookup("power-processor")
            .unwrap()
            .compatible(&specs::Specs {
                cpu: Some("Ryzen 9 9950X3D".into()),
                cores: 16,
                ..Default::default()
            })
            .is_err());
    }
    #[test]
    fn interrupted_groups_allow_safe_retry() {
        let d = lookup("game-capture-off").unwrap();
        let original = d.pack(vec![Some("1".into()), None]).unwrap();
        let partial = d.pack(vec![Some("0".into()), None]).unwrap();
        let external = d.pack(vec![Some("0".into()), Some("7".into())]).unwrap();
        assert!(d.check_restore(&original, &partial).is_ok());
        assert!(d.check_restore(&original, &external).is_err());
        let power = lookup("power-display").unwrap();
        assert!(power
            .check_restore(&Some("planA|30".into()), &Some("planB|0".into()))
            .is_err());
    }
    #[test]
    fn preserves_graphics_preferences() {
        let f = "SwapEffectUpgradeEnable=1";
        assert_eq!(
            merge("VRR=1;SwapEffectUpgradeEnable=0;HDR=0;", f).unwrap(),
            "VRR=1;SwapEffectUpgradeEnable=1;HDR=0;"
        );
        assert_eq!(
            merge("HDR=0", f).unwrap(),
            "HDR=0;SwapEffectUpgradeEnable=1;"
        );
        assert!(merge("SwapEffectUpgradeEnable=unknown;", f).is_err())
    }
    #[test]
    fn notices_settings_changed_back() {
        let check = |id: &str, before: State, after: &str, restored: bool, now: State| {
            let d = lookup(id).unwrap();
            let mut h = History::default();
            h.original.insert(
                id.into(),
                Change {
                    id: id.into(),
                    before,
                    after: after.into(),
                    location: String::new(),
                    restored,
                },
            );
            let want = d.desired(&now).unwrap();
            changed_back(d, &h, &now, &want)
        };
        let on = || Some("1".to_string());
        let off = || Some("0".to_string());
        // Applied, then Windows put the old value back or removed it.
        assert!(check("game-mode-on", off(), "1", false, off()));
        assert!(check("game-mode-on", None, "1", false, None));
        // Still applied.
        assert!(!check("game-mode-on", off(), "1", false, on()));
        // Undone, in this version and in journals written before the restored flag.
        assert!(!check("game-mode-on", off(), "1", true, off()));
        assert!(!check("game-mode-on", off(), "0", false, off()));
        // Undoing a missing value stores "", which is this setting's target.
        assert!(!check("classic-menu", None, "", true, None));
        assert!(check("classic-menu", None, "", false, None));
        // Another DirectX preference changed but ours is still set.
        let dx = |s: &str| Some(s.to_string());
        let wrote = "VRR=1;SwapEffectUpgradeEnable=1;";
        assert!(!check(
            "windowed-games",
            dx("VRR=1;"),
            wrote,
            false,
            dx("VRR=0;SwapEffectUpgradeEnable=1;")
        ));
        assert!(check(
            "windowed-games",
            dx("VRR=1;"),
            wrote,
            false,
            dx("VRR=1;SwapEffectUpgradeEnable=0;")
        ));
        // Never applied.
        let d = lookup("game-mode-on").unwrap();
        assert!(!changed_back(d, &History::default(), &off(), "1"));
    }
    #[test]
    fn partial_failure_rolls_back_without_touching_new_edits() {
        use std::cell::RefCell;
        let from = [None, Some("2".into())];
        let to = [Some("1".into()), Some("1".into())];
        let actual = RefCell::new(from.clone());
        let read = |i: usize| Ok(actual.borrow()[i].clone());
        let fail = |i: usize, v: &State| {
            if i == 1 {
                return Err("denied".into());
            }
            actual.borrow_mut()[i] = v.clone();
            Ok(())
        };
        assert!(transaction(&from, &to, read, fail).is_err());
        assert_eq!(*actual.borrow(), from);
        actual.borrow_mut()[1] = Some("new".into());
        assert!(transaction(&from, &to, read, fail).is_err());
        assert_eq!(*actual.borrow(), [None, Some("new".into())]);
    }
    #[test]
    #[ignore = "read-only native compatibility probe"]
    fn probe() {
        let hw = specs::read();
        println!("Device type {}", hw.device);
        let rows = scan(&hw, &History::default());
        for r in &rows {
            if r["supported"] == false && lookup(r["id"].as_str().unwrap()).is_ok() {
                println!("{} {}", r["id"], r["issue"])
            }
        }
        println!(
            "{} readable",
            rows.iter().filter(|r| r["supported"] == true).count()
        );
    }
}
