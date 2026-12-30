//! This allowlist is part of the executable. Profiles can only opt in by ID.
mod helper;
mod native;
mod tasks;
mod vault;
use crate::{
    err,
    history::{Change, History, Outcome, Undone},
    specs::{self, Specs},
    Pick, R,
};
pub use helper::run as helper;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    cell::LazyCell,
    collections::{BTreeMap, HashSet},
    path::Path,
    sync::LazyLock,
};
use vault::Vault;

type State = Option<String>;
/// Why changes were refused, by setting ID.
type Refusals = BTreeMap<String, String>;

const UNFAMILIAR: &str =
    "Windows stores this setting in a form Atrium doesn't recognize, so it was left alone.";
const UNKNOWN: &str = "This version of Atrium doesn't know this setting, so it stays as it is.";
const OLD_BACKUP: &str = "The backup of this setting doesn't match this version of Atrium.";

/// Everything a change does to Windows. Tests swap in a PC that only exists in memory.
trait Windows {
    fn read(&self, d: &Definition) -> R<State>;
    fn write(&self, d: &Definition, from: &State, to: &State) -> R<()>;
    /// The protected original of a machine-wide setting.
    fn backup(&self, hash: &str) -> R<State>;
    /// Make machine-wide changes with administrator rights and return why any were refused. An
    /// error means nothing was changed.
    fn elevated(&self, undo: bool, changes: &[&Change]) -> R<Refusals>;
}

struct ThisPc;

impl Windows for ThisPc {
    fn read(&self, d: &Definition) -> R<State> {
        d.pack(d.fields.iter().map(Field::read).collect::<R<_>>()?)
    }
    fn write(&self, d: &Definition, from: &State, to: &State) -> R<()> {
        transaction(
            &d.unpack(from)?,
            &d.unpack(to)?,
            |i| d.fields[i].read(),
            |i, v| d.fields[i].write(v),
        )
    }
    fn backup(&self, hash: &str) -> R<State> {
        Vault::open().original(hash)
    }
    fn elevated(&self, undo: bool, changes: &[&Change]) -> R<Refusals> {
        if changes.is_empty() {
            return Ok(Refusals::new());
        }
        helper::elevate(undo, changes)
    }
}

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

/// What undo would leave in Windows, and what it has to say about values it keeps.
struct Rollback {
    target: State,
    note: Option<String>,
}

fn lookup(id: &str) -> R<&'static Definition> {
    OPTIONS
        .iter()
        .find(|d| d.id == id && !d.fields.is_empty())
        .ok_or_else(|| "This version of Atrium can't change this setting.".into())
}
impl Field {
    /// The part of a value that belongs to Atrium. Windows keeps every DirectX preference in one
    /// value, so there it's a single flag.
    fn own<'v>(&self, value: &'v State) -> Option<&'v str> {
        match (self.kind.as_str(), value) {
            ("merge", Some(preferences)) => {
                let name = self.set.as_deref()?.split_once('=')?.0;
                preferences
                    .split(';')
                    .filter_map(|p| p.split_once('='))
                    .find(|(k, _)| k.trim().eq_ignore_ascii_case(name))
                    .map(|(_, v)| v.trim())
            }
            _ => value.as_deref(),
        }
    }
    /// The value from before. Of the DirectX preferences only Atrium's own flag goes back once
    /// another one has changed.
    fn original(&self, old: &State, now: &State) -> R<State> {
        if let ("merge", Some(flag), Some(preferences)) = (self.kind.as_str(), &self.set, now) {
            if merge(old.as_deref().unwrap_or_default(), flag)? != *preferences {
                return Ok(Some(unmerge(preferences, flag, self.own(old))));
            }
        }
        Ok(old.clone())
    }
    /// What to call this value where a card's name covers several.
    fn label(&self) -> &str {
        match (self.kind.as_str(), self.name.as_str()) {
            ("power", "max") => "maximum speed",
            ("power", "min") => "minimum speed",
            ("power", "parking") => "core parking",
            ("power", "display") => "on AC power",
            ("power", "battery-display") => "on battery",
            (_, "") => "(Default)",
            (_, name) => name,
        }
    }
}
fn merge(old: &str, flag: &str) -> R<String> {
    let name = flag.split_once('=').ok_or(UNFAMILIAR)?.0;
    let mut found = false;
    let mut parts = vec![];
    for piece in old.split_inclusive(';') {
        let item = piece.trim_end_matches(';').trim();
        if let Some((k, v)) = item.split_once('=') {
            if k.trim().eq_ignore_ascii_case(name) {
                if found || !matches!(v.trim(), "1" | "0") {
                    return Err(UNFAMILIAR.into());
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
            return Err(UNFAMILIAR.into());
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
/// Give one flag its old value back, or drop it when there was none.
fn unmerge(preferences: &str, flag: &str, old: Option<&str>) -> String {
    let name = flag.split_once('=').map_or(flag, |(name, _)| name);
    preferences
        .split_inclusive(';')
        .filter_map(|piece| match piece.split_once('=') {
            Some((k, _)) if k.trim().eq_ignore_ascii_case(name) => {
                old.map(|value| format!("{name}={value};"))
            }
            _ => Some(piece.into()),
        })
        .collect()
}
impl Definition {
    fn compatible(&self, hw: &Specs) -> R<()> {
        if self.id == "kernel-memory" {
            let Some(ram_gb) = hw.ram_gb else {
                return Err(
                    "This needs at least 8 GB of memory, and Atrium couldn't read how much this PC has."
                        .into(),
                );
            };
            if ram_gb < 8 {
                return Err("This needs at least 8 GB of memory.".into());
            }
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
            return Err("Atrium leaves core parking alone on this processor.".into());
        }
        Ok(())
    }
    // Preserve 0.2 single-value backups including the difference between missing and empty.
    fn simple(&self) -> bool {
        self.fields.len() == 1 && self.fields[0].kind != "delete"
    }
    fn pack(&self, values: Vec<State>) -> R<State> {
        if values.len() != self.fields.len() || values.is_empty() {
            return Err(UNFAMILIAR.into());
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
            serde_json::from_str(s.as_deref().ok_or(OLD_BACKUP)?).map_err(|_| OLD_BACKUP)?;
        if values.len() != self.fields.len() {
            return Err(OLD_BACKUP.into());
        }
        Ok(values)
    }
    fn desired(&self, before: &State) -> R<String> {
        if self.id == "classic-menu" && before.as_ref().is_some_and(|s| !s.is_empty()) {
            return Err("Another program customized this menu, so Atrium leaves it alone.".into());
        }
        let mut values = self.unpack(before)?;
        let mut scheme = None;
        for (f, old) in self.fields.iter().zip(&mut values) {
            let v = old.as_deref().unwrap_or_default();
            let set = f.set.as_deref().unwrap_or_default();
            *old = match f.kind.as_str() {
                "merge" => Some(merge(v, set)?),
                "power" => {
                    let id = v.split_once('|').ok_or(UNFAMILIAR)?.0;
                    if scheme.replace(id.to_owned()).is_some_and(|s| s != id) {
                        return Err("The power plan changed during the scan. Scan again.".into());
                    }
                    Some(format!("{id}|{set}"))
                }
                "shell" => Some((v.parse::<u32>().map_err(|_| UNFAMILIAR)? | 1).to_string()),
                "binary" if old.is_some() && v.len() != set.len() => return Err(UNFAMILIAR.into()),
                _ => f.set.clone(),
            }
        }
        self.pack(values)?.ok_or_else(|| UNFAMILIAR.into())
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
    /// What a backup holds, so the user can set it by hand.
    fn saved(&self, before: &State) -> Vec<String> {
        let Ok(values) = self.unpack(before) else {
            return before.iter().cloned().collect();
        };
        let raw = |(f, v): (&Field, &State)| {
            format!("{}: {}", f.label(), v.as_deref().unwrap_or("not set"))
        };
        let described = self.describe(before);
        match self.fields[0].kind.as_str() {
            "power" | "service" | "task" | "tcp" | "shell" => vec![described],
            _ if values.len() > 1 => self.fields.iter().zip(&values).map(raw).collect(),
            _ => vec![format!(
                "{described} ({})",
                raw((&self.fields[0], &values[0]))
            )],
        }
    }
    /// What undo writes. Each value that is still the one Atrium wrote gets its original back, and
    /// one that something else has changed since stays.
    fn roll_back(&self, original: &State, wrote: &State, now: &State) -> R<Rollback> {
        let (old, wrote, now) = (
            self.unpack(original)?,
            self.unpack(wrote)?,
            self.unpack(now)?,
        );
        let mut values = now.clone();
        let (mut restored, mut kept) = (0, vec![]);
        for (i, f) in self.fields.iter().enumerate() {
            let (was, set, is) = (f.own(&old[i]), f.own(&wrote[i]), f.own(&now[i]));
            if is == was {
                // Back already, or never different.
                restored += usize::from(was != set);
            } else if is == set {
                values[i] = f.original(&old[i], &now[i])?;
                restored += 1;
            } else if was != set || self.inseparable() {
                if !kept.contains(&f.label()) {
                    kept.push(f.label());
                }
            }
        }
        let note = match kept.len() {
            0 => None,
            _ if restored == 0 || self.inseparable() => {
                values = now;
                Some("This changed after Atrium set it, so the newer setting was kept.".into())
            }
            1 => Some(format!(
                "The value {} changed after Atrium set it, so the newer one was kept. The rest is back.",
                kept[0]
            )),
            _ => {
                Some(format!(
                    "The values {} changed after Atrium set them, so the newer ones were kept. The rest is back.",
                    kept.join(", ")
                ))
            }
        };
        let target = self.pack(values)?;
        Ok(Rollback { target, note })
    }
    /// Groups that hold one choice in several values. Half an old one mixed with half a newer one
    /// would be a choice nobody made, so they go back together or not at all.
    fn inseparable(&self) -> bool {
        matches!(
            self.id.as_str(),
            "mouse-accel-off" | "visual-effects" | "updates"
        )
    }
    /// The power plan a value belongs to. None for anything but power settings.
    fn plan(&self, state: &State) -> Option<String> {
        let first = self.unpack(state).ok()?.into_iter().next()??;
        let (plan, _) = first
            .split_once('|')
            .filter(|_| self.fields[0].kind == "power")?;
        Some(plan.into())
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
                return Err("This setting changed after the scan. Scan again.".into());
            }
            if from[i] != to[i] {
                touched.push(i);
                write(i, &to[i])?;
            }
        }
        for (i, expected) in to.iter().enumerate() {
            if read(i)? != *expected {
                return Err("Windows accepted this change but didn't keep it.".into());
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
fn eligible(d: &Definition, hw: &Specs, h: &History, now: &State) -> R<()> {
    d.compatible(hw)?;
    if alternate(&d.id).is_some_and(|other| h.original.contains_key(other)) {
        return Err("Undo the other display timeout first.".into());
    }
    if let Some(original) = h.original.get(&d.id) {
        if d.plan(&original.before) != d.plan(now) {
            return Err(
                "Atrium changed this in another power plan. Switch back to that plan, or forget that change in History.".into(),
            );
        }
    }
    Ok(())
}
/// Every setting as it is now, and the changes that can't be undone right now.
pub fn scan(hw: &Specs, h: &History) -> (Vec<Value>, Vec<Value>) {
    // Starting COM once is quicker than once per task. If it fails, each read copes on its own.
    let _com = tasks::Com::start();
    // One answer for every TCP field of this scan only: whatever changes Windows reads it again.
    let dump = LazyCell::new(native::tcp_dump);
    let backup = |hash: &str| ThisPc.backup(hash);
    scan_with(|f| read_shared(f, &dump), backup, hw, h)
}
fn read_shared<F: FnOnce() -> R<String>>(f: &Field, dump: &LazyCell<R<String>, F>) -> R<State> {
    match f.kind.as_str() {
        "tcp" => native::tcp_state(&f.name, (**dump).as_ref()?).map(Some),
        _ => f.read(),
    }
}
fn scan_with(
    read: impl Fn(&Field) -> R<State>,
    backup: impl Fn(&str) -> R<State>,
    hw: &Specs,
    h: &History,
) -> (Vec<Value>, Vec<Value>) {
    let mut blocked = vec![];
    let rows = OPTIONS
        .iter()
        .map(|d| {
            let now = match d.fields.is_empty() {
                true => Err("Guide only".into()),
                false => d.fields.iter().map(&read).collect::<R<_>>(),
            };
            let now = now.and_then(|values| d.pack(values));
            // A session can be stuck on its own, when only its backup is missing. What Windows
            // refused to put back only shows in a try, so the last one counts.
            let (mut stuck, mut left) = (None, false);
            for c in h.changes_of(&d.id) {
                match plan_undo(d, c, now.clone(), &backup) {
                    Err(Undone::Blocked(why)) => stuck = stuck.or(Some(why)),
                    Err(_) => {}
                    Ok(_) => left = true,
                }
            }
            if let (None, true, Some(why)) = (&stuck, left, h.refused.get(&d.id)) {
                stuck = Some(why.trim_start_matches(&format!("{}: ", d.name)).into());
            }
            if let (Some(why), Some(first)) = (stuck, h.changes_of(&d.id).next()) {
                blocked.push(first.blocked(&why, d.saved(&first.before)));
            }
            scan_one(d, now, hw, h).unwrap_or_else(
                |why| json!({"id":d.id,"now":null,"want":"","supported":false,"issue":why}),
            )
        })
        .collect();
    let unknown = h
        .original
        .values()
        .filter(|c| !c.is_game() && lookup(&c.id).is_err());
    blocked.extend(unknown.map(|c| c.blocked(UNKNOWN, c.before.iter().cloned().collect())));
    (rows, blocked)
}
fn scan_one(d: &Definition, now: R<State>, hw: &Specs, h: &History) -> R<Value> {
    let now = now?;
    eligible(d, hw, h, &now)?;
    let want = d.desired(&now)?;
    let reset = changed_back(d, h, &now, &want);
    Ok(
        json!({"id":d.id,"now":now,"want":want,"supported":true,"current":d.describe(&now),"reset":reset}),
    )
}
// True when Atrium still has this choice applied and Windows no longer has it. Comparing with
// the current target rather than the stored string ignores unrelated edits to a merged value,
// such as another DirectX preference.
fn changed_back(d: &Definition, h: &History, now: &State, want: &str) -> bool {
    h.original.get(&d.id).is_some_and(|o| {
        let applied = Some(o.after.clone());
        now.as_deref() != Some(want) && d.desired(&applied).ok() == applied
    })
}

/// Machine-wide changes that can still be undone when the journal is lost.
pub fn protected_originals() -> Vec<Change> {
    originals_in(&ThisPc, &Vault::open())
}
fn originals_in(pc: &impl Windows, vault: &Vault) -> Vec<Change> {
    let mut found = BTreeMap::new();
    for (hash, original) in vault.originals() {
        let owner = OPTIONS
            .iter()
            .find(|d| d.admin && helper::fingerprint(&d.id, &original) == hash);
        let Some(d) = owner else { continue };
        let wrote = vault
            .written(&hash)
            .or_else(|| d.desired(&original).ok().map(Some));
        let (Ok(now), Some(wrote)) = (pc.read(d), wrote) else {
            continue;
        };
        let left = d.roll_back(&original, &wrote, &now);
        if left.is_ok_and(|undo| undo.target != now) {
            // Windows lists the oldest backup first, and that's the original.
            found
                .entry(&d.id)
                .or_insert_with(|| Change::setting(&d.id, original, wrote.unwrap_or_default()));
        }
    }
    found.into_values().collect()
}

/// Decide from what Windows holds now, not from what a write reported. `why` only explains it.
fn judge(before: &State, wanted: &State, now: R<State>, why: Option<String>) -> Outcome {
    match now {
        Ok(now) if now == *wanted => Outcome::Verified,
        Ok(now) if now == *before => Outcome::NotChanged(
            why.unwrap_or_else(|| "Windows kept the old setting and gave no reason.".into()),
        ),
        Ok(_) => Outcome::CheckSettings(
            "Windows confirmed only part of this change, so undo it in Recovery or check it in Windows."
                .into(),
        ),
        Err(_) => Outcome::CheckSettings(
            "Atrium couldn't read this setting back, so check it in Windows.".into(),
        ),
    }
}

fn row(d: &Definition, c: &Change, outcome: &Outcome) -> Value {
    outcome.row(json!({"id":d.id,"label":d.name,"before":d.describe(&c.before),"after":d.target}))
}

type Planned = (&'static Definition, Change);

/// Check every pick against Windows as it is now.
fn review(pc: &impl Windows, hw: &Specs, h: &History, picks: &[Pick]) -> R<Vec<Planned>> {
    let mut seen = HashSet::new();
    let mut planned = vec![];
    for p in picks {
        let d = lookup(&p.id)?;
        if !seen.insert(p.id.as_str()) || alternate(&p.id).is_some_and(|s| seen.contains(s)) {
            return Err("Choose only one display timeout.".into());
        }
        let named = |why: String| format!("{}: {why}", d.name);
        let before = pc.read(d).map_err(named)?;
        eligible(d, hw, h, &before).map_err(named)?;
        if before != p.now || d.desired(&before).map_err(named)? != p.value {
            return Err(named("This changed after the scan. Scan again.".into()));
        }
        if before.as_ref() != Some(&p.value) {
            planned.push((d, Change::setting(&d.id, before, p.value.clone())));
        }
    }
    if planned.is_empty() {
        return Err("Windows already has these settings. Scan again.".into());
    }
    Ok(planned)
}

/// Apply the chosen settings. An error means nothing changed.
pub fn apply(dir: &Path, history: History, picks: &[Pick]) -> R<Vec<String>> {
    apply_on(&ThisPc, &specs::read(), dir, history, picks)
}
fn apply_on(
    pc: &impl Windows,
    hw: &Specs,
    dir: &Path,
    mut history: History,
    picks: &[Pick],
) -> R<Vec<String>> {
    let planned = review(pc, hw, &history, picks)?;
    // Save every original before the first write, so an interrupted apply can still be undone.
    let mut pending = history.clone();
    pending.record(
        planned.iter().map(|(_, c)| c.clone()).collect(),
        planned
            .iter()
            .map(|(d, c)| row(d, c, &Outcome::interrupted()))
            .collect(),
    );
    pending
        .save(dir)
        .map_err(|why| format!("{why} Nothing was changed."))?;

    // Administrator rights come first, because declining them cancels everything.
    let machine_wide: Vec<_> = planned
        .iter()
        .filter(|(d, _)| d.admin)
        .map(|(_, c)| c)
        .collect();
    let mut refusals = match pc.elevated(false, &machine_wide) {
        Ok(refusals) => refusals,
        Err(why) => {
            history.save(dir)?;
            return Err(why);
        }
    };
    let (mut changes, mut report, mut warnings) = (vec![], vec![], vec![]);
    for (d, c) in planned {
        let wanted = Some(c.after.clone());
        let why = if d.admin {
            refusals.remove(&c.id)
        } else {
            pc.write(d, &c.before, &wanted).err()
        };
        let outcome = judge(&c.before, &wanted, pc.read(d), why);
        report.push(row(d, &c, &outcome));
        warnings.extend(outcome.detail().map(|why| format!("{}: {why}", d.name)));
        if !matches!(outcome, Outcome::NotChanged(_)) {
            changes.push(c);
        }
    }
    if changes.is_empty() {
        history.save(dir)?;
        return Err(warnings.join(" "));
    }
    history.record(changes, report);
    history.evict();
    history.save(dir)?;
    Ok(warnings)
}

struct Restore {
    d: &'static Definition,
    now: State,
    undo: Rollback,
}

/// Put settings back, each on its own, so one that can't go back doesn't stop the rest. An error
/// means nothing changed.
pub fn undo(changes: Vec<Change>) -> R<Vec<(Change, Undone)>> {
    undo_on(&ThisPc, changes)
}
fn undo_on(pc: &impl Windows, changes: Vec<Change>) -> R<Vec<(Change, Undone)>> {
    let planned: Vec<_> = changes
        .into_iter()
        .map(|c| {
            let plan = match lookup(&c.id) {
                Ok(d) => plan_undo(d, &c, pc.read(d), |hash| pc.backup(hash))
                    .map_err(|settled| settled.named(&d.name)),
                Err(_) => Err(Undone::Blocked(UNKNOWN.into()).named(&c.id)),
            };
            (c, plan)
        })
        .collect();
    let machine_wide: Vec<_> = planned
        .iter()
        .filter(|(_, plan)| plan.as_ref().is_ok_and(|r| r.d.admin))
        .map(|(c, _)| c)
        .collect();
    let mut refusals = pc.elevated(true, &machine_wide)?;
    Ok(planned
        .into_iter()
        .map(|(c, plan)| {
            let undone = plan.map_or_else(
                |settled| settled,
                |restore| {
                    let name = &restore.d.name;
                    finish_undo(pc, restore, refusals.remove(&c.id)).named(name)
                },
            );
            (c, undone)
        })
        .collect())
}

/// Look before writing. An error is the final result, because there is nothing to write.
fn plan_undo(
    d: &'static Definition,
    c: &Change,
    now: R<State>,
    backup: impl Fn(&str) -> R<State>,
) -> Result<Restore, Undone> {
    let now = now.map_err(Undone::Blocked)?;
    if d.plan(&now) != d.plan(&c.before) {
        let why = "This belongs to another power plan. Switch back to that plan and undo again, or forget this change in History.";
        return Err(Undone::Blocked(why.into()));
    }
    let undo = d
        .roll_back(&c.before, &Some(c.after.clone()), &now)
        .map_err(Undone::Blocked)?;
    if now == undo.target {
        return Err(settled(undo.note));
    }
    // The elevated copy trusts nothing else, so don't ask for permission in vain.
    if d.admin {
        let hash = helper::fingerprint(&c.id, &c.before);
        let intact = backup(&hash).and_then(|original| helper::check(d, &original, &hash));
        intact.map_err(|why| {
            Undone::Blocked(format!(
                "{why} The value before Atrium was {}. Set it yourself, then forget this change in History.",
                d.saved(&c.before).join(", ")
            ))
        })?;
    }
    Ok(Restore { d, now, undo })
}

/// Windows holds what this undo was meant to leave.
fn settled(note: Option<String>) -> Undone {
    note.map_or(Undone::Restored, Undone::Kept)
}

fn finish_undo(pc: &impl Windows, restore: Restore, refusal: Option<String>) -> Undone {
    let Restore { d, now, undo } = restore;
    let why = if d.admin {
        refusal
    } else {
        pc.write(d, &now, &undo.target).err()
    };
    if pc.read(d) == Ok(undo.target) {
        return settled(undo.note);
    }
    Undone::Refused(
        why.unwrap_or_else(|| "Windows didn't put this back and gave no reason.".into()),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        cell::{Cell, RefCell},
        fs,
        path::PathBuf,
    };
    use vault::tests::TestVault;
    use windows_sys::Win32::Foundation::ERROR_CANCELLED;

    const DENIED: &str = "Windows denied access to this setting.";

    /// A PC in memory. Its elevated step runs the real helper against a private vault.
    struct FakePc {
        dir: PathBuf,
        vault: TestVault,
        values: RefCell<BTreeMap<String, State>>,
        protected: Vec<&'static str>,
        declines: bool,
    }
    impl Windows for FakePc {
        fn read(&self, d: &Definition) -> R<State> {
            let value = self.values.borrow().get(&d.id).cloned();
            value.ok_or_else(|| "This PC doesn't have this setting.".into())
        }
        fn write(&self, d: &Definition, from: &State, to: &State) -> R<()> {
            let saved = self.journal().original;
            assert!(saved.contains_key(&d.id), "wrote {} without a backup", d.id);
            assert_eq!(self.read(d).as_ref(), Ok(from));
            if self.protected.contains(&d.id.as_str()) {
                return Err(DENIED.into());
            }
            self.set(&d.id, to.clone());
            Ok(())
        }
        fn backup(&self, hash: &str) -> R<State> {
            self.vault.vault.original(hash)
        }
        fn elevated(&self, undo: bool, changes: &[&Change]) -> R<Refusals> {
            if changes.is_empty() {
                return Ok(Refusals::new());
            }
            if self.declines {
                return Err(helper::launch_error(ERROR_CANCELLED));
            }
            let scope = helper::request(changes);
            let entries = helper::validate(if undo { "undo" } else { "apply" }, &scope)?;
            let vault = &self.vault.vault;
            let refusals = helper::perform(self, vault, &Specs::default(), undo, &entries);
            vault.refuse(7, &refusals).unwrap();
            Ok(vault.refusals(7))
        }
    }
    impl FakePc {
        fn new(name: &str, values: &[(&str, &str)]) -> Self {
            let dir =
                std::env::temp_dir().join(format!("atrium-system-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            let values = values
                .iter()
                .map(|(id, value)| (id.to_string(), some(value)))
                .collect();
            Self {
                dir,
                vault: TestVault::new(name),
                values: RefCell::new(values),
                protected: vec![],
                declines: false,
            }
        }
        fn set(&self, id: &str, value: State) {
            self.values.borrow_mut().insert(id.into(), value);
        }
        fn get(&self, id: &str) -> State {
            self.values.borrow()[id].clone()
        }
        /// What a scan says can't be undone: the ID, the reason and what was saved.
        fn blocked(&self) -> Vec<(String, String, Value)> {
            let read = |f: &Field| {
                let d = OPTIONS
                    .iter()
                    .find(|d| d.fields.iter().any(|x| std::ptr::eq(x, f)));
                let d = d.unwrap();
                let at = d.fields.iter().position(|x| std::ptr::eq(x, f)).unwrap();
                Ok(d.unpack(&self.read(d)?)?[at].clone())
            };
            let backup = |hash: &str| self.backup(hash);
            let (_, blocked) = scan_with(read, backup, &Specs::default(), &self.journal());
            let text = |v: &Value| v.as_str().unwrap().to_owned();
            blocked
                .into_iter()
                .map(|b| (text(&b["id"]), text(&b["why"]), b["saved"].clone()))
                .collect()
        }
        fn journal(&self) -> History {
            let (journal, notice) = History::open(&self.dir, Vec::new).unwrap();
            assert_eq!(notice, None);
            journal
        }
        fn apply(&self, ids: &[&str]) -> R<Vec<String>> {
            let picks: Vec<_> = ids
                .iter()
                .map(|id| Pick {
                    id: id.to_string(),
                    now: self.get(id),
                    value: lookup(id).unwrap().desired(&self.get(id)).unwrap(),
                })
                .collect();
            apply_on(self, &Specs::default(), &self.dir, self.journal(), &picks)
        }
        fn undo(&self, original: bool) -> R<Vec<String>> {
            let mut journal = self.journal();
            let results = undo_on(self, journal.to_undo(original, None)?)?;
            let notes = journal.settle(original, results);
            journal.save(&self.dir)?;
            notes
        }
    }
    impl Drop for FakePc {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.dir);
        }
    }

    fn some(value: &str) -> State {
        Some(value.into())
    }
    fn statuses(journal: &History) -> Vec<(&str, &str, Option<&str>)> {
        journal.sessions[0]
            .report
            .iter()
            .map(|row| {
                (
                    row["id"].as_str().unwrap(),
                    row["status"].as_str().unwrap(),
                    row["detail"].as_str(),
                )
            })
            .collect()
    }

    #[test]
    fn declining_the_prompt_changes_nothing() {
        let mut pc = FakePc::new(
            "declined",
            &[("gpu-scheduling", "1"), ("game-mode-on", "0")],
        );
        pc.declines = true;
        let declined = Err("You declined the Windows prompt. Nothing was changed.".to_string());
        assert_eq!(pc.apply(&["game-mode-on", "gpu-scheduling"]), declined);
        assert_eq!(pc.get("game-mode-on"), some("0"));
        assert!(pc.journal().original.is_empty());

        pc.declines = false;
        assert_eq!(pc.apply(&["game-mode-on", "gpu-scheduling"]), Ok(vec![]));
        pc.declines = true;
        assert_eq!(pc.undo(false).map(|_| vec![]), declined);
        assert_eq!(pc.get("game-mode-on"), some("1"));
        assert_eq!(pc.journal().sessions.len(), 1, "still there to undo");
    }

    #[test]
    fn a_refused_change_says_why_and_the_rest_still_applies() {
        let mut pc = FakePc::new(
            "refused",
            &[
                ("gpu-scheduling", "1"),
                ("game-mode-on", "0"),
                ("power-display", "plan|900"),
            ],
        );
        pc.protected = vec!["gpu-scheduling"];
        let name = &lookup("gpu-scheduling").unwrap().name;
        let warnings = pc.apply(&["gpu-scheduling", "game-mode-on", "power-display"]);
        assert_eq!(warnings, Ok(vec![format!("{name}: {DENIED}")]));
        let journal = pc.journal();
        assert_eq!(
            statuses(&journal),
            [
                ("gpu-scheduling", "Not changed", Some(DENIED)),
                ("game-mode-on", "Verified", None),
                ("power-display", "Verified", None),
            ]
        );
        // Only what really changed is there to undo.
        assert!(!journal.original.contains_key("gpu-scheduling"));
        assert_eq!(pc.undo(false), Ok(vec![]));
        assert_eq!(pc.get("power-display"), some("plan|900"));
        assert!(pc.journal().sessions.is_empty());
    }

    #[test]
    fn when_nothing_applies_the_error_gives_every_reason() {
        let mut pc = FakePc::new("nothing", &[("gpu-scheduling", "1"), ("game-mode-on", "0")]);
        pc.protected = vec!["gpu-scheduling", "game-mode-on"];
        let error = pc.apply(&["gpu-scheduling", "game-mode-on"]).unwrap_err();
        assert_eq!(error.matches(DENIED).count(), 2);
        assert!(pc.journal().sessions.is_empty());
        assert!(pc.journal().original.is_empty());
    }

    #[test]
    fn results_come_from_reading_windows_again() {
        let (before, wanted, mixed) = (some("0"), some("1"), some("2"));
        let judge =
            |now: R<State>, why: Option<&str>| judge(&before, &wanted, now, why.map(String::from));
        // A step that reported an error may still have worked, and the other way around.
        assert_eq!(judge(Ok(wanted.clone()), Some(DENIED)), Outcome::Verified);
        assert_eq!(
            judge(Ok(before.clone()), Some(DENIED)),
            Outcome::NotChanged(DENIED.into())
        );
        for outcome in [
            judge(Ok(before.clone()), None),
            judge(Ok(mixed.clone()), None),
            judge(Err(DENIED.into()), None),
        ] {
            assert!(
                outcome.detail().is_some_and(|why| why.ends_with('.')),
                "{outcome:?}"
            );
        }
        assert!(matches!(judge(Ok(mixed), None), Outcome::CheckSettings(_)));
    }

    #[test]
    fn one_newer_setting_does_not_stop_the_rest_of_an_undo() {
        let pc = FakePc::new(
            "newer",
            &[
                ("game-mode-on", "0"),
                ("classic-menu", ""),
                ("power-display", "home|900"),
                ("gpu-scheduling", "1"),
            ],
        );
        pc.set("classic-menu", None);
        let all = [
            "game-mode-on",
            "classic-menu",
            "power-display",
            "gpu-scheduling",
        ];
        assert_eq!(pc.apply(&all), Ok(vec![]));
        // The user picked another value for one setting and another power plan.
        pc.set("game-mode-on", some("5"));
        pc.set("power-display", some("travel|60"));

        let notes = pc.undo(true).unwrap();
        assert_eq!(notes.len(), 2, "{notes:?}");
        let note = |id: &str| {
            let name = &lookup(id).unwrap().name;
            notes.iter().find(|n| n.starts_with(name.as_str())).unwrap()
        };
        assert!(note("game-mode-on").contains("the newer setting was kept"));
        assert!(note("power-display").contains("Switch back to that plan"));
        assert_eq!(pc.get("game-mode-on"), some("5"));
        assert_eq!(pc.get("power-display"), some("travel|60"));
        assert_eq!(pc.get("classic-menu"), None);
        assert_eq!(pc.get("gpu-scheduling"), some("1"));

        // The power plan's setting can still be undone once that plan is back.
        assert_eq!(
            pc.journal().original.keys().collect::<Vec<_>>(),
            ["power-display"]
        );
        assert!(pc.undo(true).is_err());
        pc.set("power-display", some("home|0"));
        assert_eq!(pc.undo(true), Ok(vec![]));
        assert_eq!(pc.get("power-display"), some("home|900"));
        assert!(pc.journal().original.is_empty());
    }

    #[test]
    fn undo_of_a_group_keeps_only_the_values_that_changed() {
        // One in the user's own registry, one machine-wide that goes through the helper.
        for (id, kept) in [
            ("game-capture-off", "AppCaptureEnabled"),
            ("activity", "PublishUserActivities"),
        ] {
            let pc = FakePc::new("group", &[(id, r#"["1",null]"#)]);
            assert_eq!(pc.apply(&[id]), Ok(vec![]));
            assert_eq!(pc.get(id), some(r#"["0","0"]"#));
            // The user turned one of the two back on, which is neither value Atrium knows.
            pc.set(id, some(r#"["0","1"]"#));
            let notes = pc.undo(false).unwrap();
            assert_eq!(pc.get(id), some(r#"["1","1"]"#));
            assert_eq!(notes.len(), 1);
            assert!(notes[0].contains(kept), "{notes:?}");
            assert!(notes[0].ends_with("The rest is back."), "{notes:?}");
            assert!(pc.journal().original.is_empty());
        }
    }

    #[test]
    fn values_that_belong_together_are_kept_together() {
        let id = "mouse-accel-off";
        let pc = FakePc::new("together", &[(id, r#"["1","6","10"]"#)]);
        pc.apply(&[id]).unwrap();
        // Another program set its own curve. Mixing in the old one would give neither.
        let theirs = some(r#"["2","4","0"]"#);
        pc.set(id, theirs.clone());
        let notes = pc.undo(false).unwrap();
        assert_eq!(pc.get(id), theirs);
        assert!(notes[0].ends_with("so the newer setting was kept."));
    }

    #[test]
    fn forgetting_a_blocked_change_frees_the_sessions_before_it() {
        let pc = FakePc::new(
            "forget",
            &[("game-mode-on", "0"), ("power-display", "home|900")],
        );
        pc.apply(&["game-mode-on"]).unwrap();
        pc.apply(&["power-display"]).unwrap();
        assert!(pc.blocked().is_empty());
        // The plan is gone, or just not active. Windows doesn't say which.
        pc.set("power-display", some("travel|60"));
        assert!(pc.undo(false).is_err());
        assert!(pc.undo(false).is_err(), "still in the way");
        let blocked = pc.blocked();
        let [(id, why, saved)] = &blocked[..] else {
            panic!("{blocked:?}")
        };
        assert_eq!((id.as_str(), saved), ("power-display", &json!(["900 sec"])));
        assert!(why.contains("another power plan"));

        let mut journal = pc.journal();
        journal.forget(id).unwrap();
        assert!(journal.forget(id).is_err(), "only once");
        journal.save(&pc.dir).unwrap();
        assert!(pc.blocked().is_empty());
        assert_eq!(pc.get("power-display"), some("travel|60"));
        // The same setting can change again, and the older session is in reach.
        pc.apply(&["power-display"]).unwrap();
        assert_eq!(pc.undo(false), Ok(vec![]));
        assert_eq!(pc.get("power-display"), some("travel|60"));
        assert_eq!(pc.undo(false), Ok(vec![]));
        assert_eq!(pc.get("game-mode-on"), some("0"));
    }

    #[test]
    fn a_setting_this_version_does_not_know_can_be_forgotten() {
        let pc = FakePc::new("unknown", &[]);
        let mut journal = pc.journal();
        journal.record(
            vec![Change::setting("retired", some("7"), "8".into())],
            vec![],
        );
        journal.save(&pc.dir).unwrap();
        let blocked = pc.blocked();
        assert_eq!(blocked[0].0, "retired");
        assert_eq!(blocked[0].2, json!(["7"]));
        assert_eq!(pc.undo(false), Err(format!("retired: {UNKNOWN}")));
    }

    /// A policy can refuse one setting for good, which only a try shows.
    #[test]
    fn a_change_windows_will_not_take_back_can_be_forgotten() {
        for id in ["gpu-scheduling", "menu-delay-off"] {
            let mut pc = FakePc::new("refused-undo", &[("game-mode-on", "0"), (id, "1")]);
            pc.apply(&["game-mode-on"]).unwrap();
            pc.apply(&[id]).unwrap();
            pc.protected = vec![if id == "gpu-scheduling" {
                "gpu-scheduling"
            } else {
                "menu-delay-off"
            }];
            assert!(pc.undo(false).is_err());
            let blocked = pc.blocked();
            assert_eq!((blocked[0].0.as_str(), blocked[0].1.as_str()), (id, DENIED));
            // Once the value is back by other means, there is nothing left to refuse.
            let written = pc.get(id);
            pc.set(id, some("1"));
            assert!(pc.blocked().is_empty());
            pc.set(id, written);
            assert_eq!(pc.blocked().len(), 1);
            // Trying again works once Windows allows it, and then nothing is blocked.
            pc.protected.clear();
            assert_eq!(pc.undo(false), Ok(vec![]));
            assert!(pc.blocked().is_empty());
            assert_eq!(pc.undo(false), Ok(vec![]));
        }
    }

    #[test]
    fn a_damaged_protected_backup_is_noticed_before_the_prompt() {
        let mut pc = FakePc::new("damaged-backup", &[("gpu-scheduling", "1")]);
        pc.apply(&["gpu-scheduling"]).unwrap();
        let hash = helper::fingerprint("gpu-scheduling", &some("1"));
        pc.vault.vault.save(&hash, &some("9"), &some("2")).unwrap();
        pc.declines = true; // Fails the undo if it asks.
        assert!(pc.undo(false).unwrap_err().contains("is damaged"));
        assert!(pc.blocked()[0].1.contains("is damaged"));
    }

    #[test]
    fn a_missing_protected_backup_names_the_old_value() {
        let mut pc = FakePc::new("missing-backup", &[("gpu-scheduling", "1")]);
        pc.apply(&["gpu-scheduling"]).unwrap();
        pc.vault = TestVault::new("missing-backup-empty");
        let error = pc.undo(false).unwrap_err();
        assert!(error.contains("backup of this setting is missing"));
        assert!(error.contains("Off (HwSchMode: 1)"), "{error}");
        assert_eq!(pc.blocked()[0].2, json!(["Off (HwSchMode: 1)"]));
        assert_eq!(pc.get("gpu-scheduling"), some("2"), "nothing was written");
        assert_eq!(pc.journal().sessions.len(), 1);
    }

    #[test]
    fn an_unreadable_memory_size_is_not_called_too_small() {
        let d = lookup("kernel-memory").unwrap();
        let with = |ram_gb| {
            let hw = Specs {
                ram_gb,
                ..Default::default()
            };
            d.compatible(&hw)
        };
        assert!(with(None).unwrap_err().contains("couldn't read"));
        assert!(with(Some(4)).unwrap_err().contains("at least 8 GB"));
        assert_eq!(with(Some(8)), Ok(()));
    }

    #[test]
    fn a_refused_undo_says_why_and_can_be_tried_again() {
        let mut pc = FakePc::new("stuck", &[("gpu-scheduling", "1"), ("game-mode-on", "0")]);
        pc.apply(&["gpu-scheduling", "game-mode-on"]).unwrap();
        pc.protected = vec!["gpu-scheduling"];
        let notes = pc.undo(false).unwrap();
        assert_eq!(notes.len(), 1);
        assert!(notes[0].ends_with(DENIED));
        assert_eq!(pc.get("game-mode-on"), some("0"));
        pc.protected.clear();
        assert_eq!(pc.undo(false), Ok(vec![]));
        assert_eq!(pc.get("gpu-scheduling"), some("1"));
    }

    #[test]
    fn the_helper_trusts_only_fresh_reads_and_its_own_backups() {
        let pc = FakePc::new("helper", &[("gpu-scheduling", "1")]);
        let vault = &pc.vault.vault;
        let hw = Specs::default();
        let run = |undo: bool, hash: &str| {
            let d = lookup("gpu-scheduling").unwrap();
            helper::perform(&pc, vault, &hw, undo, &[(d, hash)]).remove("gpu-scheduling")
        };
        let hash = helper::fingerprint("gpu-scheduling", &some("1"));
        // Nothing to go back to, and a request made for another state.
        assert!(run(true, &hash).is_some());
        assert!(run(false, &helper::fingerprint("gpu-scheduling", &some("9"))).is_some());
        // A backup that belongs to another setting.
        let foreign = "a".repeat(64);
        vault.save(&foreign, &some("7"), &some("2")).unwrap();
        assert!(run(true, &foreign).is_some());
        assert_eq!(pc.get("gpu-scheduling"), some("1"));

        // A value the catalog would no longer choose can still be undone.
        vault.save(&hash, &some("1"), &some("8")).unwrap();
        let mut pending = pc.journal();
        pending.record(
            vec![Change::setting("gpu-scheduling", some("1"), "8".into())],
            vec![],
        );
        pending.save(&pc.dir).unwrap();
        pc.set("gpu-scheduling", some("8"));
        assert_eq!(run(true, &hash), None);
        assert_eq!(pc.get("gpu-scheduling"), some("1"));
        // Anything else was chosen by someone else.
        pc.set("gpu-scheduling", some("5"));
        assert!(run(true, &hash).is_some());
        assert_eq!(pc.get("gpu-scheduling"), some("5"));
    }

    #[test]
    fn machine_wide_originals_survive_a_lost_journal() {
        let pc = FakePc::new(
            "lost",
            &[("gpu-scheduling", "1"), ("power-display", "plan|900")],
        );
        pc.apply(&["gpu-scheduling", "power-display"]).unwrap();
        pc.set("power-display", some("plan|60"));
        fs::write(pc.dir.join("history.json"), "damaged").unwrap();

        let recovered = || originals_in(&pc, &pc.vault.vault);
        let (journal, notice) = History::open(&pc.dir, recovered).unwrap();
        // The other one was changed since, so there is nothing of Atrium's left to undo.
        assert_eq!(
            journal.original.keys().collect::<Vec<_>>(),
            ["gpu-scheduling"]
        );
        assert!(notice.unwrap().contains("1 machine-wide change"));
        assert_eq!(pc.undo(true), Ok(vec![]));
        assert_eq!(pc.get("gpu-scheduling"), some("1"));
    }

    #[test]
    fn undo_gives_back_only_its_own_directx_flag() {
        let undo = |original: State, now: &str| {
            let pc = FakePc::new("directx", &[("windowed-games", now)]);
            let wrote = lookup("windowed-games")
                .unwrap()
                .desired(&original)
                .unwrap();
            let mut journal = pc.journal();
            journal.record(
                vec![Change::setting("windowed-games", original, wrote)],
                vec![],
            );
            journal.save(&pc.dir).unwrap();
            pc.undo(false)
                .map(|notes| (pc.get("windowed-games"), notes.len()))
        };
        // Nothing else changed: the exact original comes back.
        assert_eq!(undo(None, "SwapEffectUpgradeEnable=1;"), Ok((None, 0)));
        // The user turned off variable refresh rate in the meantime.
        assert_eq!(
            undo(some("VRR=1;"), "VRR=0;SwapEffectUpgradeEnable=1;"),
            Ok((some("VRR=0;"), 0))
        );
        assert_eq!(
            undo(
                some("SwapEffectUpgradeEnable=0;VRR=1;"),
                "SwapEffectUpgradeEnable=1;VRR=0;"
            ),
            Ok((some("SwapEffectUpgradeEnable=0;VRR=0;"), 0))
        );
        // The user turned Atrium's own flag off.
        assert_eq!(
            undo(some("VRR=1;"), "VRR=1;SwapEffectUpgradeEnable=0;"),
            Ok((some("VRR=1;SwapEffectUpgradeEnable=0;"), 1))
        );
    }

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
            let change = Change::setting(&d.id, before, after);
            let scope = helper::request(&[&change]);
            assert_eq!(helper::validate("apply", &scope).is_ok(), d.admin)
        }
        assert!(helper::validate("apply", "disable-vbs:x").is_err());
        assert!(helper::validate("undo", "gpu-scheduling:bad").is_err());
        let key = format!("gpu-scheduling:{}", "a".repeat(64));
        assert!(helper::validate("apply", &format!("{key},{key}")).is_err());
        assert!(helper::validate("run", &key).is_err());
        assert!(lookup("power-processor")
            .unwrap()
            .compatible(&Specs {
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
        let wrote = Some(d.desired(&original).unwrap());
        let partial = d.pack(vec![Some("0".into()), None]).unwrap();
        let undo = d.roll_back(&original, &wrote, &partial).unwrap();
        assert_eq!((undo.target, undo.note), (original.clone(), None));
        // Both values are someone else's now.
        let external = d.pack(vec![Some("3".into()), Some("7".into())]).unwrap();
        let undo = d.roll_back(&original, &wrote, &external).unwrap();
        assert_eq!(undo.target, external);
        assert!(undo.note.is_some());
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
        let check = |id: &str, before: State, after: &str, now: State| {
            let d = lookup(id).unwrap();
            let mut h = History::default();
            h.record(vec![Change::setting(id, before, after.into())], vec![]);
            let want = d.desired(&now).unwrap();
            changed_back(d, &h, &now, &want)
        };
        // Applied, then Windows put the old value back or removed it.
        assert!(check("game-mode-on", some("0"), "1", some("0")));
        assert!(check("game-mode-on", None, "1", None));
        assert!(check("classic-menu", None, "", None));
        // Still applied.
        assert!(!check("game-mode-on", some("0"), "1", some("1")));
        // Another DirectX preference changed but ours is still set.
        let (before, wrote) = (some("VRR=1;"), "VRR=1;SwapEffectUpgradeEnable=1;");
        let now = some("VRR=0;SwapEffectUpgradeEnable=1;");
        assert!(!check("windowed-games", before.clone(), wrote, now));
        let now = some("VRR=1;SwapEffectUpgradeEnable=0;");
        assert!(check("windowed-games", before, wrote, now));
        // Never applied, or undone.
        let d = lookup("game-mode-on").unwrap();
        assert!(!changed_back(d, &History::default(), &some("0"), "1"));
    }
    #[test]
    fn partial_failure_rolls_back_without_touching_new_edits() {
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
    /// Reading back can time out. Then a change is undone only once Windows shows it is ours.
    #[test]
    fn a_read_back_that_times_out_never_writes_blindly() {
        for (recovers, left) in [(true, "old"), (false, "new")] {
            let actual = RefCell::new(some("old"));
            let reads = Cell::new(0);
            let read = |_: usize| {
                reads.set(reads.get() + 1);
                if reads.get() == 1 || (recovers && reads.get() > 2) {
                    return Ok(actual.borrow().clone());
                }
                Err("too long".into())
            };
            let write = |_: usize, v: &State| {
                *actual.borrow_mut() = v.clone();
                Ok(())
            };
            let result = transaction(&[some("old")], &[some("new")], read, write);
            assert_eq!(result, Err("too long".into()));
            assert_eq!(*actual.borrow(), some(left));
        }
    }
    /// Both TCP rows of one scan, and how often it asked netsh.
    fn tcp_rows(answer: R<String>) -> (Vec<Value>, usize) {
        let asked = Cell::new(0);
        let dump = LazyCell::new(|| {
            asked.set(asked.get() + 1);
            answer
        });
        let tcp_only = |f: &Field| match f.kind.as_str() {
            "tcp" => read_shared(f, &dump),
            _ => Err("not in this test".into()),
        };
        let is_tcp = |id: &str| lookup(id).is_ok_and(|d| d.fields[0].kind == "tcp");
        let no_backup = |_: &str| Err("not in this test".into());
        let h = History::default();
        let (rows, blocked) = scan_with(tcp_only, no_backup, &Specs::default(), &h);
        assert!(blocked.is_empty());
        assert_eq!(rows.len(), OPTIONS.len());
        let rows = rows
            .into_iter()
            .filter(|r| is_tcp(r["id"].as_str().unwrap()));
        (rows.collect(), asked.get())
    }
    #[test]
    fn one_scan_asks_netsh_once() {
        let dump = "set global autotuninglevel=restricted ecncapability=enabled";
        let (rows, asked) = tcp_rows(Ok(dump.into()));
        let mut now: Vec<_> = rows.iter().map(|r| r["now"].as_str().unwrap()).collect();
        now.sort_unstable();
        assert_eq!((now, asked), (vec!["enabled", "restricted"], 1));

        // When it fails, only the settings that need it are unavailable, and they say why.
        let (rows, asked) = tcp_rows(Err(DENIED.into()));
        assert!(rows
            .iter()
            .all(|r| r["supported"] == false && r["issue"] == DENIED));
        assert_eq!((rows.len(), asked), (2, 1));
    }
    #[test]
    #[ignore = "read-only native compatibility probe"]
    fn probe() {
        let hw = specs::read();
        println!("Device type {}", hw.device);
        let (rows, _) = scan(&hw, &History::default());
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
