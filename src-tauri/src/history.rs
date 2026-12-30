//! The recovery journal: the last ten sessions, and what every setting and game file held before
//! Atrium changed it. It is saved before the first write, so an interrupted apply can be undone.
use crate::{catalog::Catalog, digest, engine, patch, R};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, HashSet},
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

const FILE: &str = "history.json";
/// Raise this when an older Atrium would misread the file. It then sets the file aside instead.
const FORMAT: u64 = 1;
const SESSIONS: usize = 10;

#[derive(Serialize, Deserialize, Default, Clone)]
pub struct History {
    /// Everything Atrium still has applied: the value from before its first write, and its last.
    pub original: BTreeMap<String, Change>,
    /// Newest first.
    pub sessions: Vec<Session>,
    /// Why Windows didn't put a setting back when an undo last tried, by its ID.
    #[serde(default)]
    pub refused: BTreeMap<String, String>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Session {
    pub at: u64,
    pub changes: Vec<Change>,
    #[serde(default)]
    pub report: Vec<Value>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Change {
    /// A PC setting, or the game a settings file belongs to.
    pub id: String,
    /// The old value. For a game, the name of the backup file.
    pub before: Option<String>,
    /// The new value. For a game, the digest of the file Atrium wrote.
    pub after: String,
    /// The game's settings file. Empty for a PC setting.
    pub location: String,
    /// Every value written to the game's file. Versions before 0.8 didn't save this.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub keys: Option<Vec<KeyEdit>>,
    /// Only read, never written: versions before 0.8 left undone entries in `original`.
    #[serde(default, skip_serializing)]
    restored: bool,
}

/// One value Atrium wrote inside a game's settings file.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct KeyEdit {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub section: Option<String>,
    pub key: String,
    /// None when the file didn't have this key, so undo removes it again.
    pub before: Option<String>,
    pub after: String,
}

/// How a change turned out, judged by reading it back. Anything but a verified change says why.
#[derive(Clone, Debug, PartialEq)]
pub enum Outcome {
    Verified,
    CheckSettings(String),
    NotChanged(String),
}

/// What undo did with one change.
#[derive(Debug, PartialEq)]
pub enum Undone {
    Restored,
    /// Something changed it since, and the newer value was left alone. Nothing more to undo.
    Kept(String),
    /// The change is still applied. It stays in the journal, so undo can be tried again.
    Blocked(String),
    /// Like `Blocked`, but Windows was asked and didn't put it back.
    Refused(String),
}

impl Undone {
    /// Say which setting or game the note is about.
    pub fn named(self, name: &str) -> Self {
        match self {
            Self::Restored => Self::Restored,
            Self::Kept(note) => Self::Kept(format!("{name}: {note}")),
            Self::Blocked(why) => Self::Blocked(format!("{name}: {why}")),
            Self::Refused(why) => Self::Refused(format!("{name}: {why}")),
        }
    }
}

enum Unreadable {
    Damaged,
    Newer,
}

impl Change {
    pub fn setting(id: &str, before: Option<String>, after: String) -> Self {
        Self {
            id: id.into(),
            before,
            after,
            location: String::new(),
            keys: None,
            restored: false,
        }
    }

    pub fn game(id: &str, file: &Path, backup: String, wrote: &[u8], keys: Vec<KeyEdit>) -> Self {
        Self {
            id: id.into(),
            before: Some(backup),
            after: digest(wrote),
            location: file.to_string_lossy().into_owned(),
            keys: Some(keys),
            restored: false,
        }
    }

    /// Tells the app that this can't be undone right now, and what was saved.
    pub fn blocked(&self, why: &str, saved: Vec<String>) -> Value {
        json!({"id": self.id, "why": why, "saved": saved})
    }

    pub fn is_game(&self) -> bool {
        !self.location.is_empty()
    }

    /// Add a newer change to the same target: the oldest values stay and the latest writes win.
    fn extend(&mut self, newer: &Change) {
        self.after = newer.after.clone();
        // A game's file can have moved with its folder since the first write.
        self.location = newer.location.clone();
        if let (Some(keys), Some(more)) = (&mut self.keys, &newer.keys) {
            for edit in more {
                match keys.iter_mut().find(|k| k.same_key(edit)) {
                    Some(known) => known.after = edit.after.clone(),
                    None => keys.push(edit.clone()),
                }
            }
        }
    }

    /// Drop what was undone. False when nothing is left of this change.
    fn drop_undone(&mut self, undone: &Change) -> bool {
        match (&mut self.keys, &undone.keys) {
            (Some(keys), Some(undone)) => {
                keys.retain(|k| !undone.iter().any(|u| u.same_key(k)));
                !keys.is_empty()
            }
            _ => false,
        }
    }

    fn covers(&self, row: &Value) -> bool {
        row["id"] == self.id.as_str()
            && match (&self.keys, row["key"].as_str()) {
                (Some(keys), Some(key)) => keys.iter().any(|k| k.key == key),
                _ => true,
            }
    }
}

impl KeyEdit {
    fn same_key(&self, other: &KeyEdit) -> bool {
        self.key == other.key && self.section == other.section
    }
}

impl Outcome {
    /// Saved before the first write. It only survives when Atrium never got to replace it.
    pub fn interrupted() -> Self {
        Self::CheckSettings(
            "Atrium closed before it could confirm this change, so undo it or check the setting."
                .into(),
        )
    }

    /// Why this isn't a verified change.
    pub fn detail(&self) -> Option<&str> {
        match self {
            Self::Verified => None,
            Self::CheckSettings(why) | Self::NotChanged(why) => Some(why),
        }
    }

    /// Complete a report row with how the change turned out.
    pub fn row(&self, mut row: Value) -> Value {
        let status = match self {
            Self::Verified => "Verified",
            Self::CheckSettings(_) => "Check settings",
            Self::NotChanged(_) => "Not changed",
        };
        if let Some(row) = row.as_object_mut() {
            row.insert("status".into(), json!(status));
            row.remove("detail");
            if let Some(why) = self.detail() {
                row.insert("detail".into(), json!(why));
            }
        }
        row
    }
}

impl History {
    /// Read the journal. One that can't be read is set aside, never deleted, so a bad file can't
    /// stop a scan, an apply or an undo. `protected` then supplies the machine-wide originals
    /// Windows still holds, and the returned notice tells the user once.
    pub fn open(dir: &Path, protected: impl FnOnce() -> Vec<Change>) -> R<(Self, Option<String>)> {
        let path = dir.join(FILE);
        let bytes = match fs::read(&path) {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok((Self::default(), None)),
            Err(_) => {
                return Err(format!(
                "Atrium can't open its change history. Close any program using {}, then try again.",
                path.display()
            ))
            }
        };
        let problem = match Self::parse(&bytes) {
            Ok(history) => return Ok((history, None)),
            Err(problem) => problem,
        };
        let mut history = Self::default();
        for c in protected() {
            history.original.insert(c.id.clone(), c);
        }
        let aside = set_aside(&path, &problem)?;
        if let Err(why) = history.save(dir) {
            // Put it back, so the next scan can try again and still tell the user.
            let _ = fs::rename(&aside, &path);
            return Err(why);
        }
        let notice = notice(&problem, &aside, history.original.len());
        Ok((history, Some(notice)))
    }

    fn parse(bytes: &[u8]) -> Result<Self, Unreadable> {
        let mut file: Value = serde_json::from_slice(bytes).map_err(|_| Unreadable::Damaged)?;
        if file["format"].as_u64().unwrap_or_default() > FORMAT {
            return Err(Unreadable::Newer);
        }
        // Early previews encoded undo of an absent value as an empty string.
        // A surviving session still takes precedence in upgrade().
        if file.get("format").is_none() {
            if let Some(rows) = file.get_mut("original").and_then(Value::as_object_mut) {
                for row in rows.values_mut() {
                    if row.get("restored").is_none()
                        && row["before"].is_null()
                        && row["after"] == ""
                    {
                        row["restored"] = json!(true);
                    }
                }
            }
        }
        let mut history: Self = serde_json::from_value(file).map_err(|_| Unreadable::Damaged)?;
        history.upgrade();
        Ok(history)
    }

    /// Bring a journal from an older version in line. Repeating it changes nothing.
    fn upgrade(&mut self) {
        self.sessions.retain(|s| !s.changes.is_empty());
        let sessions = &self.sessions;
        self.original
            .retain(|id, o| match changes_to(sessions, id).next() {
                Some(last) => {
                    o.after = last.after.clone();
                    true
                }
                None => !o.restored && o.before.as_ref() != Some(&o.after),
            });
        for row in self.sessions.iter_mut().flat_map(|s| &mut s.report) {
            let why = row["detail"]
                .as_str()
                .unwrap_or("An older version of Atrium saved this result without a reason.")
                .to_owned();
            let outcome = match row["status"].as_str() {
                Some("Verified") => Outcome::Verified,
                Some("Not changed" | "Restored") => Outcome::NotChanged(why),
                _ => Outcome::CheckSettings(why),
            };
            *row = outcome.row(row.take());
        }
    }

    /// Versions 0.6 and 0.7 only listed the values written to a game in the report, so they could
    /// only put back whole files. Rebuild the list from there, with the old values from the
    /// backups. Anything that doesn't add up stays as it was.
    pub fn adopt_keys(&mut self, dir: &Path, catalog: &Catalog) {
        for s in &mut self.sessions {
            for c in s.changes.iter_mut().filter(|c| c.is_game()) {
                if c.keys.is_none() {
                    c.keys = keys_from_report(dir, catalog, c, &s.report);
                }
            }
        }
        for (id, o) in self.original.iter_mut().filter(|(_, o)| o.is_game()) {
            let mut writes: Vec<_> = changes_to(&self.sessions, id).collect();
            writes.reverse();
            // The first write is still listed only if it started from the same backup.
            let complete = writes.first().is_some_and(|first| first.before == o.before)
                && writes.iter().all(|c| c.keys.is_some());
            if o.keys.is_none() && complete {
                o.keys = Some(vec![]);
                writes.into_iter().for_each(|c| o.extend(c));
            }
        }
    }

    pub fn save(&self, dir: &Path) -> R<()> {
        let path = dir.join(FILE);
        let previous: Self = fs::read(&path)
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        let file = json!({"format": FORMAT, "original": self.original, "sessions": self.sessions, "refused": self.refused});
        patch::write_atomic(&path, file.to_string().as_bytes()).map_err(|_| {
            format!(
                "Atrium couldn't save its change history to {}. Check that the disk isn't full.",
                dir.display()
            )
        })?;
        // Delete only verified backups that the previous journal needed and this one doesn't.
        for name in previous.backups().difference(&self.backups()) {
            if read_backup(dir, name).is_ok() {
                let _ = fs::remove_file(dir.join(name));
            }
        }
        Ok(())
    }

    fn backups(&self) -> HashSet<&str> {
        self.original
            .values()
            .chain(self.sessions.iter().flat_map(|s| &s.changes))
            .filter(|c| c.is_game())
            .filter_map(|c| c.before.as_deref())
            .collect()
    }

    /// Add a session. Save it before the first write, and `evict` only after the last one, so a
    /// failed apply never costs the oldest session its backups.
    pub fn record(&mut self, changes: Vec<Change>, report: Vec<Value>) {
        for c in &changes {
            self.refused.remove(&c.id);
            self.original
                .entry(c.id.clone())
                .and_modify(|o| o.extend(c))
                .or_insert_with(|| c.clone());
        }
        let at = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        self.sessions.insert(
            0,
            Session {
                at,
                changes,
                report,
            },
        );
    }

    pub fn evict(&mut self) {
        self.sessions.truncate(SESSIONS);
    }

    /// The changes one undo covers: every original, the latest session, or one item in it. An
    /// item is a PC setting, a game, or one setting of a game such as `cs2/setting.mat_vsync`.
    pub fn to_undo(&self, original: bool, only: Option<&str>) -> R<Vec<Change>> {
        if original {
            return match only {
                Some(_) => Err("Restore every original or undo one change, not both.".into()),
                None if self.original.is_empty() => Err("There is nothing to restore.".into()),
                None => Ok(self.original.values().cloned().collect()),
            };
        }
        let latest = &self.sessions.first().ok_or("There is nothing to undo.")?;
        let Some(item) = only else {
            return Ok(latest.changes.clone());
        };
        let (id, key) = match item.split_once('/') {
            Some((id, key)) => (id, Some(key)),
            None => (item, None),
        };
        let change = latest.changes.iter().find(|c| c.id == id);
        change
            .and_then(|c| match key {
                Some(key) => only_key(c, key),
                None => Some(c.clone()),
            })
            .map(|c| vec![c])
            .ok_or_else(|| "This change isn't part of the latest session. Scan again.".into())
    }

    /// The original values of just these settings.
    pub fn originals_of(&self, ids: &[String]) -> R<Vec<Change>> {
        let wanted: Vec<_> = self
            .original
            .iter()
            .filter(|(id, _)| ids.contains(id))
            .map(|(_, change)| change.clone())
            .collect();
        if wanted.is_empty() {
            return Err("Atrium has no earlier values for these settings. Scan again.".into());
        }
        Ok(wanted)
    }

    /// Everything an undo of this setting or game could start from, the original first.
    pub fn changes_of<'s>(&'s self, id: &'s str) -> impl Iterator<Item = &'s Change> {
        let original = self.original.get(id).into_iter();
        original.chain(changes_to(&self.sessions, id))
    }

    /// Give up on undoing one setting or game, so it no longer stands before older sessions or
    /// keeps the setting from changing again. Nothing on the PC changes.
    pub fn forget(&mut self, id: &str) -> R<()> {
        if self.changes_of(id).next().is_none() {
            return Err("This change isn't in the history anymore. Scan again.".into());
        }
        self.forget_everywhere(&HashSet::from([id]));
        Ok(())
    }

    /// Update the journal to match an undo and collect what the user should know. An error means
    /// nothing was undone, and the journal only gains the reasons Windows gave.
    pub fn settle(&mut self, original: bool, results: Vec<(Change, Undone)>) -> R<Vec<String>> {
        let mut finished = vec![];
        let mut notes = vec![];
        for (change, result) in results {
            self.refused.remove(&change.id);
            match result {
                Undone::Restored => finished.push(change),
                Undone::Kept(note) => {
                    notes.push(note);
                    finished.push(change);
                }
                Undone::Blocked(why) => notes.push(why),
                Undone::Refused(why) => {
                    notes.push(why.clone());
                    self.refused.insert(change.id, why);
                }
            }
        }
        if finished.is_empty() {
            return Err(notes.join(" "));
        }
        if original {
            self.forget_everywhere(&finished.iter().map(|c| c.id.as_str()).collect());
        } else {
            self.forget_latest(&finished);
        }
        Ok(notes)
    }

    fn forget_everywhere(&mut self, ids: &HashSet<&str>) {
        self.original.retain(|id, _| !ids.contains(id.as_str()));
        self.refused.retain(|id, _| !ids.contains(id.as_str()));
        for s in &mut self.sessions {
            s.changes.retain(|c| !ids.contains(c.id.as_str()));
            s.report
                .retain(|row| !row["id"].as_str().is_some_and(|id| ids.contains(id)));
        }
        self.sessions.retain(|s| !s.changes.is_empty());
    }

    fn forget_latest(&mut self, finished: &[Change]) {
        let latest = &mut self.sessions[0];
        for c in finished {
            latest
                .changes
                .retain_mut(|x| x.id != c.id || x.drop_undone(c));
            latest.report.retain(|row| !c.covers(row));
        }
        if latest.changes.is_empty() {
            self.sessions.remove(0);
        }
        for c in finished {
            self.narrow_original(c);
        }
    }

    /// Reduce an original to what the remaining sessions still have applied.
    fn narrow_original(&mut self, undone: &Change) {
        let Some(original) = self.original.get_mut(&undone.id) else {
            return;
        };
        let earlier: Vec<_> = changes_to(&self.sessions, &undone.id).collect();
        let last_write = earlier.first().map(|c| &c.after);
        let applied = match (&mut original.keys, &undone.keys) {
            (Some(keys), Some(undone)) => {
                keys.retain_mut(|k| {
                    let Some(edit) = undone.iter().find(|u| u.same_key(k)) else {
                        return true;
                    };
                    let last_write = earlier
                        .iter()
                        .flat_map(|c| c.keys.iter().flatten())
                        .find(|e| e.same_key(k))
                        .map(|e| &e.after);
                    still_applied(&mut k.after, last_write, &k.before, &edit.before)
                });
                original.after = last_write.cloned().unwrap_or_default();
                !keys.is_empty()
            }
            _ => still_applied(
                &mut original.after,
                last_write,
                &original.before,
                &undone.before,
            ),
        };
        if !applied {
            self.original.remove(&undone.id);
        }
    }
}

/// The changes to one setting or game that haven't been undone, newest first.
fn changes_to<'s>(sessions: &'s [Session], id: &'s str) -> impl Iterator<Item = &'s Change> {
    sessions
        .iter()
        .flat_map(|s| &s.changes)
        .filter(move |c| c.id == id)
}

/// Point `after` at what Atrium still has applied now that its latest write is undone. False when
/// nothing is.
fn still_applied(
    after: &mut String,
    last_write: Option<&String>,
    first: &Option<String>,
    put_back: &Option<String>,
) -> bool {
    *after = match (last_write, put_back) {
        (Some(earlier), _) => earlier.clone(),
        // The session that wrote this value has dropped out of the journal.
        (None, Some(old)) if first != put_back => old.clone(),
        _ => return false,
    };
    true
}

fn only_key(change: &Change, key: &str) -> Option<Change> {
    let mut change = change.clone();
    let keys = change.keys.as_mut()?;
    keys.retain(|k| k.key == key);
    (!keys.is_empty()).then_some(change)
}

fn keys_from_report(
    dir: &Path,
    catalog: &Catalog,
    change: &Change,
    report: &[Value],
) -> Option<Vec<KeyEdit>> {
    let file = catalog.game(&change.id).ok()?.files.first()?;
    let backup = read_backup(dir, change.before.as_deref()?).ok()?;
    let (_, text) = patch::decode(&backup).ok()?;
    let keys = report
        .iter()
        .filter(|row| row["id"] == change.id.as_str())
        .map(|row| {
            let setting = file
                .settings
                .iter()
                .find(|s| row["key"] == s.key.as_str())?;
            let section = setting.section.as_deref();
            Some(KeyEdit {
                section: setting.section.clone(),
                key: setting.key.clone(),
                before: engine::get(file.format, &text, section, &setting.key),
                after: row["value"].as_str()?.into(),
            })
        })
        .collect::<Option<Vec<_>>>()?;
    (!keys.is_empty()).then_some(keys)
}

/// Rename the file to a name that isn't taken, so nothing is ever replaced.
fn set_aside(path: &Path, problem: &Unreadable) -> R<PathBuf> {
    let kind = match problem {
        Unreadable::Damaged => "damaged",
        Unreadable::Newer => "newer",
    };
    let free = (1..)
        .map(|n| path.with_file_name(format!("history-{kind}-{n}.json")))
        .find(|p| !p.exists())
        .expect("an unused file name");
    fs::rename(path, &free).map_err(|_| {
        format!(
            "Atrium can't read its change history and couldn't move it out of the way. Rename {}, then scan again.",
            path.display()
        )
    })?;
    Ok(free)
}

fn notice(problem: &Unreadable, aside: &Path, machine_wide: usize) -> String {
    let what = match problem {
        Unreadable::Damaged => "Your change history is damaged and can't be read.",
        Unreadable::Newer => {
            "Your change history was saved by a newer version of Atrium, which this one can't read."
        }
    };
    let left = match machine_wide {
        0 => "Changes made before now can't be undone from here.".into(),
        1 => "Restore originals can still undo 1 machine-wide change.".into(),
        n => format!("Restore originals can still undo {n} machine-wide changes."),
    };
    format!(
        "{what} Atrium started a new one and kept the old file as {}. {left}",
        aside.display()
    )
}

/// Save a copy of a game's file, named by its digest, and prove it can be read back.
pub fn back_up(dir: &Path, bytes: &[u8]) -> R<String> {
    let name = digest(bytes);
    let saved = read_backup(dir, &name).is_ok()
        || patch::write_atomic(&dir.join(&name), bytes).is_ok() && read_backup(dir, &name).is_ok();
    saved.then_some(name).ok_or_else(|| {
        format!(
            "Atrium couldn't save a backup to {}. Check that the disk isn't full.",
            dir.display()
        )
    })
}

pub fn read_backup(dir: &Path, name: &str) -> R<Vec<u8>> {
    if name.len() != 64 || !name.bytes().all(|c| c.is_ascii_hexdigit()) {
        return Err("The saved backup of this file has an invalid name.".into());
    }
    let bytes =
        fs::read(dir.join(name)).map_err(|_| "The saved backup of this file is missing.")?;
    if digest(&bytes) != name {
        return Err("The saved backup of this file is damaged.".into());
    }
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Folder(PathBuf);
    impl Folder {
        fn new(name: &str) -> Self {
            let dir =
                std::env::temp_dir().join(format!("atrium-history-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }
        fn write(&self, journal: &[u8]) {
            fs::write(self.0.join(FILE), journal).unwrap();
        }
        fn open(&self) -> (History, Option<String>) {
            History::open(&self.0, Vec::new).unwrap()
        }
        fn read(&self, name: &str) -> Vec<u8> {
            fs::read(self.0.join(name)).unwrap()
        }
    }
    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn setting(before: &str, after: &str) -> Change {
        Change::setting("x", Some(before.into()), after.into())
    }

    #[test]
    fn an_unreadable_journal_is_set_aside_and_mentioned_once() {
        let folder = Folder::new("damaged");
        let damaged: [&[u8]; 4] = [
            b"",
            &[0; 512],                          // a power cut
            br#"{"original":{"x":{"id""#,       // cut short
            br#"{"original":[],"sessions":1}"#, // valid JSON, but not a journal
        ];
        for (i, bytes) in damaged.into_iter().enumerate() {
            folder.write(bytes);
            let (journal, notice) = folder.open();
            assert!(journal.original.is_empty() && journal.sessions.is_empty());
            let name = format!("history-damaged-{}.json", i + 1);
            let notice = notice.unwrap();
            assert!(notice.contains(&name), "says where it went: {notice}");
            assert_eq!(folder.read(&name), bytes);
            assert_eq!(folder.open().1, None, "only mentioned once");
        }
        // Earlier files are still there.
        assert_eq!(folder.read("history-damaged-2.json"), damaged[1]);
    }

    #[test]
    fn a_journal_from_a_newer_version_is_kept_for_it() {
        let folder = Folder::new("newer");
        let newer = br#"{"format":2,"original":{},"sessions":[]}"#;
        folder.write(newer);
        let (_, notice) = folder.open();
        assert!(notice.unwrap().contains("newer version of Atrium"));
        assert_eq!(folder.read("history-newer-1.json"), newer);
    }

    #[test]
    fn machine_wide_originals_are_adopted_when_the_journal_is_lost() {
        let folder = Folder::new("protected");
        folder.write(b"damaged");
        let (journal, notice) = History::open(&folder.0, || vec![setting("1", "2")]).unwrap();
        assert_eq!(journal.original["x"].before.as_deref(), Some("1"));
        assert!(notice
            .unwrap()
            .ends_with("can still undo 1 machine-wide change."));
        // They were saved, so they are still there next time.
        assert_eq!(folder.open().0.original["x"].after, "2");
    }

    #[test]
    fn a_journal_in_use_is_not_mistaken_for_a_damaged_one() {
        use std::os::windows::fs::OpenOptionsExt;
        let folder = Folder::new("locked");
        let mut journal = History::default();
        journal.record(vec![setting("1", "2")], vec![]);
        journal.save(&folder.0).unwrap();
        let locked = fs::OpenOptions::new()
            .read(true)
            .share_mode(0)
            .open(folder.0.join(FILE))
            .unwrap();
        assert!(History::open(&folder.0, Vec::new).is_err());
        drop(locked);
        assert_eq!(folder.open().0.sessions.len(), 1);
    }

    #[test]
    fn older_journals_are_brought_in_line() {
        let folder = Folder::new("older");
        let journal = json!({
            "original": {
                "applied": {"id":"applied","before":"0","after":"1","location":""},
                "undone": {"id":"undone","before":"0","after":"0","location":"","restored":true},
                "undone-early": {"id":"undone-early","before":"0","after":"0","location":""},
            },
            "sessions": [{
                "at": 5,
                "changes": [{"id":"applied","before":"0","after":"1","location":""}],
                "report": [
                    {"id":"applied","before":"Off","after":"On","status":"Verified"},
                    {"id":"partly","before":"Off","after":"On","status":"Check settings"},
                    {"id":"failed","before":"Off","after":"On","status":"Restored"},
                    {"id":"unknown","before":"Off","after":"On"},
                ],
            }],
        });
        folder.write(journal.to_string().as_bytes());
        let (journal, notice) = folder.open();
        assert_eq!(notice, None);
        assert_eq!(journal.original.keys().collect::<Vec<_>>(), ["applied"]);
        let rows = &journal.sessions[0].report;
        let statuses: Vec<_> = rows.iter().map(|r| r["status"].as_str().unwrap()).collect();
        assert_eq!(
            statuses,
            [
                "Verified",
                "Check settings",
                "Not changed",
                "Check settings"
            ]
        );
        for row in rows {
            assert_eq!(
                row["detail"].is_null(),
                row["status"] == "Verified",
                "{row}"
            );
        }
        // Saving and opening it again changes nothing.
        journal.save(&folder.0).unwrap();
        assert_eq!(folder.open().0.sessions[0].report, *rows);
    }

    #[test]
    fn keeps_ten_sessions_and_the_first_original() {
        let mut h = History::default();
        for i in 0..12 {
            h.record(vec![setting(&i.to_string(), &(i + 1).to_string())], vec![]);
            h.evict();
        }
        assert_eq!(h.sessions.len(), 10);
        assert_eq!(h.original["x"].before.as_deref(), Some("0"));
        assert_eq!(h.original["x"].after, "12");
    }

    #[test]
    fn preview_undo_of_an_absent_value_does_not_claim_a_later_user_change() {
        let row = json!({"id":"classic-menu","before":null,"after":"","location":""});
        let mut file = json!({"original":{"classic-menu":row},"sessions":[]});
        let read = |v: &Value| {
            History::parse(&serde_json::to_vec(v).unwrap())
                .ok()
                .unwrap()
        };
        assert!(read(&file).original.is_empty());
        file["sessions"] = json!([{"at":1,"changes":[row]}]);
        assert_eq!(read(&file).original.len(), 1);
        file["sessions"] = json!([]);
        file["format"] = json!(FORMAT);
        assert_eq!(read(&file).original.len(), 1);
    }

    #[test]
    fn originals_only_list_what_is_still_applied() {
        let mut h = History::default();
        h.record(vec![setting("0", "1")], vec![]);
        h.record(vec![setting("1", "2")], vec![]);
        let undo_latest = |h: &mut History| {
            let latest = h.to_undo(false, None).unwrap().remove(0);
            h.settle(false, vec![(latest, Undone::Restored)]).unwrap();
        };
        undo_latest(&mut h);
        // The first session is still applied, so its value is the one to compare with.
        assert_eq!(h.original["x"].before.as_deref(), Some("0"));
        assert_eq!(h.original["x"].after, "1");
        undo_latest(&mut h);
        assert!(h.original.is_empty());
        assert!(h.to_undo(false, None).is_err());

        // The session that wrote 1 has dropped out of the journal, but 1 is still applied.
        h.record(vec![setting("0", "1")], vec![]);
        h.record(vec![setting("1", "2")], vec![]);
        h.sessions.truncate(1);
        undo_latest(&mut h);
        assert_eq!(h.original["x"].before.as_deref(), Some("0"));
        assert_eq!(h.original["x"].after, "1");
    }

    #[test]
    fn chosen_originals_leave_the_other_settings_applied() {
        let setting = |id: &str| Change::setting(id, Some("0".into()), "1".into());
        let mut h = History::default();
        h.record(vec![setting("x"), setting("y")], vec![]);
        h.record(vec![setting("z")], vec![]);
        assert!(h.originals_of(&["other".into()]).is_err());
        let chosen = h
            .originals_of(&["x".into(), "z".into(), "other".into()])
            .unwrap();
        assert_eq!(chosen.len(), 2);
        let undone = chosen.into_iter().map(|c| (c, Undone::Restored)).collect();
        h.settle(true, undone).unwrap();
        assert_eq!(h.original.keys().collect::<Vec<_>>(), ["y"]);
        assert_eq!(h.sessions.len(), 1);
        assert_eq!(h.sessions[0].changes[0].id, "y");
    }

    #[test]
    fn backups_go_only_when_nothing_needs_them() {
        let folder = Folder::new("backups");
        let backup = back_up(&folder.0, b"original").unwrap();
        let damaged = back_up(&folder.0, b"second").unwrap();
        let game = |backup: &str| {
            Change::game(
                "game",
                Path::new("C:/game.ini"),
                backup.into(),
                b"new",
                vec![],
            )
        };
        let mut h = History::default();
        h.record(vec![game(&backup)], vec![]);
        h.record(vec![game(&damaged)], vec![]);
        h.save(&folder.0).unwrap();
        fs::write(folder.0.join(&damaged), "edited by hand").unwrap();
        History::default().save(&folder.0).unwrap();
        assert!(!folder.0.join(&backup).exists());
        assert!(folder.0.join(&damaged).exists(), "not what Atrium saved");
        assert!(read_backup(&folder.0, &damaged).is_err());
        assert!(read_backup(&folder.0, "../history.json").is_err());
    }
}
