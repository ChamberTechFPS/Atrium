//! Game settings files: find them, show what can change, write the chosen values and put the old
//! ones back.
use crate::{
    catalog::{self, Catalog, FileTarget, Game, Setting},
    detect::{self, Pc},
    digest, discovery, engine,
    history::{self, Change, History, KeyEdit, Outcome, Undone},
    patch,
    specs::Specs,
    Pick, R,
};
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    fs,
    io::{self, ErrorKind},
    path::{Path, PathBuf},
};

const CHANGED: &str = "The settings file changed after the scan. Scan again.";
const SCREEN_CHANGED: &str = "Your main screen changed after the scan. Scan again.";
const NO_MONITOR: &str = "Atrium fills this in from your monitor, but the main screen isn't one it can read, such as Parsec, Remote Desktop or a USB display. Make your own monitor the main screen, then scan again.";
const OTHER_FILE: &str =
    "Recovery is linked to another settings file. Select the original in Games → Library folders, or forget that change in History.";
const FILE_GONE: &str =
    "The settings file Atrium changed is gone, and this one isn't the same file. Forget that change in History to use this one.";

pub fn has_nvidia(hw: &Specs) -> bool {
    hw.gpus
        .iter()
        .any(|g| g.name.to_lowercase().contains("nvidia"))
}

pub fn target<'a>(g: &'a Game, pc: &Pc) -> R<(&'a FileTarget, PathBuf)> {
    if g.files.len() != 1 {
        return Err("This game needs manual changes.".into());
    }
    let f = &g.files[0];
    let paths = discovery::selected(g, pc)?;
    if paths.len() > 1 {
        return Err("Select a settings file in Games → Library folders.".into());
    }
    let p = paths
        .first()
        .filter(|p| p.is_file())
        .ok_or("Launch the game once to create its settings file.")?;
    let info = fs::symlink_metadata(p).map_err(file_problem)?;
    if !p.is_absolute() || !catalog::is_config_file(p) || info.file_type().is_symlink() {
        return Err("Atrium doesn't edit settings files in this location.".into());
    }
    if patch::is_read_only(p) {
        return Err("The settings file is read-only. Clear Read-only in its properties.".into());
    }
    if info.len() > 1_000_000 {
        return Err("The settings file is larger than expected, so Atrium leaves it alone.".into());
    }
    Ok((f, p.clone()))
}

fn compatible(s: &Setting, nvidia: bool) -> bool {
    let label = s.label.to_lowercase();
    nvidia || (!label.contains("reflex") && !label.contains("nvidia"))
}

fn known(s: &Setting, v: &str) -> bool {
    s.values.keys().any(|x| patch::same_value(v, x))
        || (s.values.is_empty() && !v.contains(['\r', '\n']) && v.len() < 100 && !v.is_empty())
}

/// The catalog's value for this PC. None when it needs a screen size or rate that isn't known, which
/// `fill` leaves as a placeholder.
fn recommended(s: &Setting, pc: &Pc) -> Option<String> {
    Some(catalog::fill(&s.value, &pc.vars)).filter(|value| !value.contains('{'))
}

/// Raw values Atrium last wrote to a game, from verified sessions still in the journal. Undo
/// removes its session, so undone writes drop out. Sessions older than the journal's ten are
/// forgotten, and reports from before 0.6 have no raw values.
fn applied(h: &History, slug: &str) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    for s in h.sessions.iter().rev() {
        for r in s
            .report
            .iter()
            .filter(|r| r["id"] == slug && r["status"] == "Verified")
        {
            if let (Some(k), Some(v)) = (r["key"].as_str(), r["value"].as_str()) {
                out.insert(k.to_owned(), v.to_owned());
            }
        }
    }
    out
}

/// An error when a change was made to another file than `path`, such as another Steam account's
/// settings. A file that moved along with its folder is still the same one.
fn same_file(file: &FileTarget, change: &Change, path: &Path) -> R<()> {
    let old = Path::new(&change.location);
    if catalog::same_path(old, path) {
        return Ok(());
    }
    match old.try_exists() {
        Ok(false) if file.same_below_root(old, path) => Ok(()),
        Ok(false) => Err(FILE_GONE.into()),
        _ => Err(OTHER_FILE.into()),
    }
}

/// An error when Atrium's backup of this game belongs to another file.
fn linked_here(h: &History, slug: &str, file: &FileTarget, path: &Path) -> R<()> {
    h.original
        .get(slug)
        .map_or(Ok(()), |change| same_file(file, change, path))
}

pub fn rows(g: &Game, pc: &Pc, nvidia: bool, h: &History) -> Value {
    let applied = applied(h, &g.slug);
    let file = target(g, pc);
    let has_file = file.is_ok();
    let data = file
        .and_then(|(f, path)| {
            linked_here(h, &g.slug, f, &path)?;
            fs::read(path).map_err(file_problem)
        })
        .and_then(|bytes| patch::decode(&bytes).map(|(_, text)| text));
    let found = pc.install_location(g).is_some()
        || g.find
            .paths
            .iter()
            .any(|p| catalog::expand(p, &pc.roots).is_ok_and(|p| p.exists()))
        || has_file;
    let mut rows = vec![];
    for f in &g.files {
        for s in &f.settings {
            let now = data
                .as_ref()
                .ok()
                .and_then(|text| engine::get(f.format, text, s.section.as_deref(), &s.key));
            let want = recommended(s, pc);
            let supported = compatible(s, nvidia)
                && now
                    .as_deref()
                    .zip(want.as_deref())
                    .is_some_and(|(now, want)| known(s, now) || patch::same_value(now, want));
            let issue = want.is_none().then_some(NO_MONITOR);
            // A game update, the in-game menu or another tool changed what Atrium wrote.
            let reset = now
                .as_deref()
                .zip(applied.get(&s.key))
                .is_some_and(|(now, wrote)| !patch::same_value(now, wrote));
            rows.push(json!({"id":s.key,"name":s.label,"why":s.why,"now":now,"want":want.unwrap_or_default(),"values":s.values,"supported":supported,"issue":issue,"reset":reset}));
        }
    }
    json!({"slug":g.slug,"name":g.name,"found":found,"running":pc.is_running(g),"issue":data.err(),"rows":rows,"manual":g.manual})
}

/// Write the chosen values. `probe` looks at the PC again right before the write, because the
/// player may have started the game since the review. An error means the file wasn't changed.
pub fn apply(
    dir: &Path,
    cat: &Catalog,
    mut history: History,
    slug: &str,
    picks: &[Pick],
    nvidia: bool,
    probe: impl Fn() -> R<Pc>,
) -> R<Vec<String>> {
    let game = cat.game(slug)?;
    let closed_target = |pc: &Pc| {
        if pc.is_running(game) {
            return Err(detect::close_before_applying(&game.name));
        }
        target(game, pc)
    };
    let pc = probe()?;
    let (file, path) = closed_target(&pc)?;
    linked_here(&history, slug, file, &path)?;
    let old = fs::read(&path).map_err(file_problem)?;
    let (new, keys) = edit(file, &old, &pc, picks, nvidia)?;
    if new == old {
        return Err("The settings file already has these values. Scan again.".into());
    }

    // Save the original before the write, so an interrupted apply can still be undone.
    history.adopt_keys(dir, cat);
    let unchanged = history.clone();
    let backup = history::back_up(dir, &old)?;
    let change = Change::game(slug, &path, backup, &new, keys.clone());
    history.record(
        vec![change],
        report(slug, file, &keys, &Outcome::interrupted()),
    );
    history
        .save(dir)
        .map_err(|why| format!("{why} Nothing was changed."))?;

    let written = probe()
        .and_then(|pc| closed_target(&pc))
        .and_then(|(_, now)| {
            if now != path {
                return Err(OTHER_FILE.into());
            }
            replace(&path, &old, &new)
        });
    if let Err(why) = written {
        unchanged.save(dir)?;
        return Err(format!("{}: {why} Nothing was changed.", game.name));
    }
    let outcome = if holds(&path, &new) {
        Outcome::Verified
    } else {
        Outcome::CheckSettings(
            "Another program changed this file right after Atrium did, so check the game's settings.".into(),
        )
    };
    history.sessions[0].report = report(slug, file, &keys, &outcome);
    history.evict();
    history.save(dir)?;
    let warning = outcome.detail().map(|why| format!("{}: {why}", game.name));
    Ok(warning.into_iter().collect())
}

/// Check every pick against the file and the catalog, then return the new file and its edits.
fn edit(
    file: &FileTarget,
    bytes: &[u8],
    pc: &Pc,
    picks: &[Pick],
    nvidia: bool,
) -> R<(Vec<u8>, Vec<KeyEdit>)> {
    let (encoding, text) = patch::decode(bytes)?;
    let keys = picks
        .iter()
        .map(|pick| {
            let s = file
                .settings
                .iter()
                .find(|s| s.key == pick.id)
                .ok_or(CHANGED)?;
            let now = engine::get(file.format, &text, s.section.as_deref(), &s.key);
            if now.is_none() || now != pick.now || !compatible(s, nvidia) {
                return Err(CHANGED.into());
            }
            let recommended = recommended(s, pc).ok_or(NO_MONITOR)?;
            if !now
                .as_deref()
                .is_some_and(|v| known(s, v) || patch::same_value(v, &recommended))
            {
                return Err(format!(
                    "{} has a value Atrium doesn't recognize, so it was left alone.",
                    s.label
                ));
            }
            if pick.value != recommended && !s.values.contains_key(&pick.value) {
                // The recommendation moves with the main screen, so the review is out of date.
                if s.value.contains('{') {
                    return Err(SCREEN_CHANGED.into());
                }
                return Err(format!("{} can't be set to that value.", s.label));
            }
            Ok(KeyEdit {
                section: s.section.clone(),
                key: s.key.clone(),
                before: now,
                after: pick.value.clone(),
            })
        })
        .collect::<R<Vec<_>>>()?;
    let new = engine::replay(file.format, &text, &keys).ok_or(CHANGED)?;
    let took = keys.iter().all(|k| {
        engine::get(file.format, &new, k.section.as_deref(), &k.key)
            .is_some_and(|v| patch::same_value(&v, &k.after))
    });
    if !took {
        return Err("Atrium couldn't edit this file safely, so it was left alone.".into());
    }
    Ok((patch::encode(encoding, &new), keys))
}

fn report(slug: &str, file: &FileTarget, keys: &[KeyEdit], outcome: &Outcome) -> Vec<Value> {
    keys.iter()
        .map(|k| {
            let names = setting(file, k).map(|s| &s.values);
            let display = |v: &String| names.and_then(|n| n.get(v)).unwrap_or(v).clone();
            // key and value are the raw write, used to notice when it's changed back.
            outcome.row(json!({"id":slug,"label":label(file, k),"before":k.before.as_ref().map(display),"after":display(&k.after),"key":k.key,"value":k.after}))
        })
        .collect()
}

fn setting<'f>(file: &'f FileTarget, k: &KeyEdit) -> Option<&'f Setting> {
    file.settings
        .iter()
        .find(|s| s.key == k.key && s.section == k.section)
}

/// The name the review used. A newer catalog may have dropped the setting.
fn label<'a>(file: &'a FileTarget, k: &'a KeyEdit) -> &'a str {
    setting(file, k).map_or(&k.key, |s| &s.label)
}

/// Put one game's settings back.
pub fn undo(dir: &Path, cat: &Catalog, pc: &Pc, change: &Change) -> Undone {
    let Ok(game) = cat.game(&change.id) else {
        return Undone::Blocked(format!(
            "This game catalog doesn't cover {}, so its settings stay as they are.",
            change.id
        ));
    };
    if pc.is_running(game) {
        return Undone::Blocked(format!("{}: Close the game, then undo again.", game.name));
    }
    let undone = plan_undo(dir, game, pc, change).and_then(|plan| {
        if let Some(restored) = plan.restored {
            put_back(&plan.path, &plan.current, &restored)?;
        }
        Ok(plan.note)
    });
    match undone {
        Ok(None) => Undone::Restored,
        Ok(Some(note)) => Undone::Kept(format!("{}: {note}", game.name)),
        Err(why) => Undone::Blocked(format!("{}: {why}", game.name)),
    }
}

/// The games whose changes can't be undone right now. A running game isn't one: it only has to
/// close first.
pub fn blocked(dir: &Path, cat: &Catalog, pc: &Pc, h: &History) -> Vec<Value> {
    h.original
        .values()
        .filter(|c| c.is_game())
        .filter_map(|c| {
            let game = cat.game(&c.id).ok();
            let why = match game {
                Some(game) => h
                    .changes_of(&c.id)
                    .find_map(|c| plan_undo(dir, game, pc, c).err())?,
                None => {
                    "This game catalog doesn't cover this game, so its settings stay as they are."
                        .into()
                }
            };
            let file = game.and_then(|g| g.files.first());
            let saved = c.keys.iter().flatten().map(|k| {
                let known = file.and_then(|f| setting(f, k));
                let name = known.map_or(&k.key, |s| &s.label);
                let before = k.before.as_deref().unwrap_or("not set");
                let shown = known.and_then(|s| s.values.get(before));
                format!("{name}: {}", shown.map_or(before, String::as_str))
            });
            let mut saved: Vec<String> = saved.collect();
            // Forgetting deletes the backup, and without a list of values it is the only copy.
            if let (None, Some(name)) = (&c.keys, &c.before) {
                let path = dir.join(name);
                saved.push(format!(
                    "The whole settings file, saved as {}. Copy it somewhere else first.",
                    path.display()
                ));
            }
            Some(c.blocked(&why, saved))
        })
        .collect()
}

/// What undo does to a game's file.
struct Plan {
    path: PathBuf,
    current: Vec<u8>,
    /// None when there is nothing to write.
    restored: Option<Vec<u8>>,
    /// What was kept.
    note: Option<String>,
}

/// When only Atrium changed the file, put back every byte of the backup. Otherwise put back each
/// value that is still the one Atrium wrote, leave the rest alone and say what was kept.
fn plan_undo(dir: &Path, game: &Game, pc: &Pc, change: &Change) -> R<Plan> {
    let (file, path) = target(game, pc)?;
    same_file(file, change, &path)?;
    let current = fs::read(&path).map_err(file_problem)?;
    let name = change
        .before
        .as_deref()
        .ok_or("The saved backup is missing.")?;
    let backup = history::read_backup(dir, name)?;
    let plan = |restored: Vec<u8>, note| Plan {
        restored: (restored != current).then_some(restored),
        path: path.clone(),
        current: current.clone(),
        note,
    };
    if current == backup {
        return Ok(plan(backup, None));
    }
    let Some(keys) = &change.keys else {
        if digest(&current) != change.after {
            return Err(format!(
                "The game has saved its settings since, and this backup from an older version of Atrium only covers the whole file. To go back to it, copy {} over {}.",
                dir.join(name).display(),
                path.display()
            ));
        }
        return Ok(plan(backup, None));
    };
    if rewrite(file, &backup, keys).as_ref() == Some(&current) {
        return Ok(plan(backup, None));
    }
    let (encoding, text) = patch::decode(&current)?;
    let (text, kept) = engine::undo(file.format, &text, keys)?;
    let restored = patch::encode(encoding, &text);
    let names: Vec<_> = kept.iter().map(|k| label(file, k)).collect();
    let note = match names.len() {
        0 => None,
        n if n == keys.len() => Some(format!(
            "Kept the newer {}, so there was nothing to put back.",
            list(&names)
        )),
        _ => Some(format!(
            "Kept the newer {}. Everything else is back.",
            list(&names)
        )),
    };
    Ok(plan(restored, note))
}

/// The file Atrium would have written over `backup`. None when these edits didn't start from it.
fn rewrite(file: &FileTarget, backup: &[u8], keys: &[KeyEdit]) -> Option<Vec<u8>> {
    let (encoding, text) = patch::decode(backup).ok()?;
    engine::replay(file.format, &text, keys).map(|text| patch::encode(encoding, &text))
}

/// "value for Shadows" or "values for Shadows, V-Sync and Effects", cut short past four names.
fn list(names: &[&str]) -> String {
    match names {
        [one] => format!("value for {one}"),
        [first @ .., last] if names.len() <= 4 => {
            format!("values for {} and {last}", first.join(", "))
        }
        _ => format!(
            "values for {} and {} more",
            names[..3].join(", "),
            names.len() - 3
        ),
    }
}

fn put_back(path: &Path, current: &[u8], restored: &[u8]) -> R<()> {
    replace(path, current, restored)?;
    if holds(path, restored) {
        Ok(())
    } else {
        Err("Another program changed the settings file right after Atrium did. Undo again.".into())
    }
}

/// Write the file if it still holds `old`. An error means it wasn't touched.
fn replace(path: &Path, old: &[u8], new: &[u8]) -> R<()> {
    if fs::read(path).map_err(file_problem)? != old {
        return Err(
            "Another program is changing the settings file. Close it and try again.".into(),
        );
    }
    patch::write_atomic(path, new).map_err(file_problem)
}

fn holds(path: &Path, bytes: &[u8]) -> bool {
    fs::read(path).is_ok_and(|now| now == bytes)
}

/// Controlled folder access is the usual reason Windows blocks a settings file in Documents.
fn file_problem(e: io::Error) -> String {
    match (e.kind(), e.raw_os_error()) {
        (ErrorKind::PermissionDenied, _) => "Windows blocked access to the settings file. If Controlled folder access is on in Windows Security, allow Atrium there.".into(),
        (ErrorKind::NotFound, _) => "The settings file is missing. Launch the game once to create it.".into(),
        (ErrorKind::StorageFull, _) => "The disk is full.".into(),
        (_, Some(32 | 33)) => "Another program is using the settings file. Close it and try again.".into(),
        (_, code) => format!("Windows couldn't access the settings file (error {}).", code.unwrap_or_default()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{bundled, history::Session, patch::Encoding};
    use std::cell::Cell;

    const SHADOWS: &str = "sg.ShadowQuality";
    const VSYNC: &str = "bUseVSync";
    const LIMIT: &str = "FrameRateLimit";
    const SETTINGS: &str = "[/Script/FortniteGame.FortGameUserSettings]\r\nbUseVSync=True\r\nFrameRateLimit=0.000000\r\nMasterVolume=1.000000\r\n\r\n[ScalabilityGroups]\r\nsg.ShadowQuality=3\r\nsg.EffectsQuality=2\r\n";

    /// Fortnite's settings file and Atrium's data in a folder of their own.
    struct Sandbox {
        dir: PathBuf,
        /// Where Windows says local app data is.
        root: PathBuf,
        file: PathBuf,
        catalog: Catalog,
    }
    impl Sandbox {
        fn new(name: &str, bytes: impl AsRef<[u8]>) -> Self {
            let dir =
                std::env::temp_dir().join(format!("atrium-games-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            let file = dir.join("FortniteGame/Saved/Config/WindowsClient/GameUserSettings.ini");
            fs::create_dir_all(file.parent().unwrap()).unwrap();
            fs::write(&file, bytes).unwrap();
            let catalog = bundled().unwrap();
            Self {
                root: dir.clone(),
                dir,
                file,
                catalog,
            }
        }
        fn pc(&self, running: bool) -> Pc {
            let mut pc = Pc::default();
            pc.roots.insert("localappdata", self.root.clone());
            if running {
                let process = &self.catalog.game("fortnite").unwrap().process[0];
                pc.running.insert(process.to_lowercase());
            }
            pc
        }
        fn journal(&self) -> History {
            let (mut journal, notice) = History::open(&self.dir, Vec::new).unwrap();
            assert_eq!(notice, None);
            journal.adopt_keys(&self.dir, &self.catalog);
            journal
        }
        fn text(&self) -> String {
            fs::read_to_string(&self.file).unwrap()
        }
        /// Change the file the way a player does in the game's own menu.
        fn play(&self, from: &str, to: &str) {
            let text = self.text();
            assert!(text.contains(from), "{from} in {text}");
            fs::write(&self.file, text.replace(from, to)).unwrap();
        }
        fn apply(&self, picks: &[(&str, &str, &str)]) -> R<Vec<String>> {
            self.apply_with(picks, || Ok(self.pc(false)))
        }
        fn apply_with(
            &self,
            picks: &[(&str, &str, &str)],
            probe: impl Fn() -> R<Pc>,
        ) -> R<Vec<String>> {
            let picks: Vec<_> = picks
                .iter()
                .map(|(id, now, value)| Pick {
                    id: id.to_string(),
                    now: Some(now.to_string()),
                    value: value.to_string(),
                })
                .collect();
            let journal = self.journal();
            super::apply(
                &self.dir,
                &self.catalog,
                journal,
                "fortnite",
                &picks,
                true,
                probe,
            )
        }
        fn undo(&self, original: bool, only: Option<&str>) -> R<Vec<String>> {
            let mut journal = self.journal();
            let results = journal
                .to_undo(original, only)?
                .into_iter()
                .map(|c| {
                    let undone = super::undo(&self.dir, &self.catalog, &self.pc(false), &c);
                    (c, undone)
                })
                .collect();
            let notes = journal.settle(original, results)?;
            journal.save(&self.dir)?;
            Ok(notes)
        }
        /// Backups are named by their digest.
        fn backups(&self) -> usize {
            let entries = fs::read_dir(&self.dir).unwrap().flatten();
            entries.filter(|e| e.file_name().len() == 64).count()
        }
    }
    impl Drop for Sandbox {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.dir);
        }
    }

    #[test]
    fn an_untouched_file_gets_every_byte_back() {
        // Two copies of a key with different values, and spacing the edit doesn't keep.
        let original = SETTINGS.replace(
            "sg.ShadowQuality=3",
            "sg.ShadowQuality=1\r\nsg.ShadowQuality = 3  ",
        );
        let game = Sandbox::new("bytes", &original);
        assert_eq!(game.apply(&[(SHADOWS, "3", "0")]), Ok(vec![]));
        assert_eq!(game.text().matches("0\r\n").count(), 4);
        assert_eq!(game.undo(false, None), Ok(vec![]));
        assert_eq!(game.text(), original);
        assert_eq!(game.backups(), 0);
        assert!(game.journal().original.is_empty());
    }

    #[test]
    fn undo_works_after_the_game_saved_its_own_file() {
        let encode = |text: &str| patch::encode(Encoding::Utf16Le, text);
        let game = Sandbox::new("played", encode(SETTINGS));
        let picks = [
            (SHADOWS, "3", "0"),
            (VSYNC, "True", "False"),
            (LIMIT, "0.000000", "60.000000"),
        ];
        assert_eq!(game.apply(&picks), Ok(vec![]));
        // On exit the game reorders its sections, respells values, and adds and changes others.
        let played = |shadows: &str, vsync: &str, limit: &str| {
            format!("[ScalabilityGroups]\r\nsg.EffectsQuality=0\r\nsg.ShadowQuality={shadows}\r\n\r\n[/Script/FortniteGame.FortGameUserSettings]\r\nLastPlayed=2026-12-21\r\nFrameRateLimit={limit}\r\nbUseVSync={vsync}\r\nMasterVolume=0.350000\r\n")
        };
        fs::write(&game.file, encode(&played("0", "false", "60"))).unwrap();
        assert_eq!(game.undo(false, None), Ok(vec![]));
        assert_eq!(
            fs::read(&game.file).unwrap(),
            encode(&played("3", "True", "0.000000"))
        );
    }

    #[test]
    fn undo_keeps_what_the_player_changed_and_names_it() {
        let game = Sandbox::new("kept", SETTINGS);
        game.apply(&[(SHADOWS, "3", "0"), (VSYNC, "True", "False")])
            .unwrap();
        game.play("sg.ShadowQuality=0", "sg.ShadowQuality=1");
        assert_eq!(
            game.undo(false, None),
            Ok(vec![
                "Fortnite: Kept the newer value for Shadows. Everything else is back.".into()
            ])
        );
        assert_eq!(game.text(), SETTINGS.replace("Quality=3", "Quality=1"));
        assert!(game.journal().original.is_empty(), "nothing left to undo");

        game.apply(&[(SHADOWS, "1", "0"), (VSYNC, "True", "False")])
            .unwrap();
        game.play("sg.ShadowQuality=0", "sg.ShadowQuality=2");
        game.play("bUseVSync=False\r\n", "");
        let before = game.text();
        assert_eq!(
            game.undo(false, None),
            Ok(vec![
                "Fortnite: Kept the newer values for Shadows and V-Sync, so there was nothing to put back.".into()
            ])
        );
        assert_eq!(game.text(), before);
    }

    #[test]
    fn long_lists_of_kept_settings_are_cut_short() {
        let names = ["A", "B", "C", "D", "E", "F"];
        assert_eq!(list(&names[..1]), "value for A");
        assert_eq!(list(&names[..2]), "values for A and B");
        assert_eq!(list(&names[..4]), "values for A, B, C and D");
        assert_eq!(list(&names), "values for A, B, C and 3 more");
    }

    #[test]
    fn a_key_the_file_did_not_have_is_removed_again() {
        let game = Sandbox::new("added", SETTINGS);
        let added = SETTINGS.replace("[Scal", "bMotionBlur=False\r\n[Scal");
        let edits = vec![KeyEdit {
            section: Some("/Script/FortniteGame.FortGameUserSettings".into()),
            key: "bMotionBlur".into(),
            before: None,
            after: "False".into(),
        }];
        let backup = history::back_up(&game.dir, SETTINGS.as_bytes()).unwrap();
        let change = Change::game("fortnite", &game.file, backup, added.as_bytes(), edits);
        fs::write(&game.file, added.replace("=1.000000", "=0.500000")).unwrap();
        let undone = super::undo(&game.dir, &game.catalog, &game.pc(false), &change);
        assert_eq!(undone, Undone::Restored);
        assert_eq!(game.text(), SETTINGS.replace("=1.000000", "=0.500000"));
    }

    #[test]
    fn restore_originals_reaches_back_through_every_session() {
        let game = Sandbox::new("originals", SETTINGS);
        game.apply(&[(SHADOWS, "3", "0")]).unwrap();
        game.play("MasterVolume=1.000000", "MasterVolume=0.350000");
        game.apply(&[(SHADOWS, "0", "2"), (VSYNC, "True", "False")])
            .unwrap();
        game.play("sg.EffectsQuality=2", "sg.EffectsQuality=0");
        assert_eq!(game.undo(true, None), Ok(vec![]));
        let expected = SETTINGS
            .replace("MasterVolume=1.000000", "MasterVolume=0.350000")
            .replace("sg.EffectsQuality=2", "sg.EffectsQuality=0");
        assert_eq!(game.text(), expected);
        let journal = game.journal();
        assert!(journal.original.is_empty() && journal.sessions.is_empty());
        assert_eq!(game.backups(), 0);
    }

    #[test]
    fn one_setting_can_be_undone_before_the_rest() {
        let game = Sandbox::new("single", SETTINGS);
        game.apply(&[(SHADOWS, "3", "0")]).unwrap();
        game.apply(&[(SHADOWS, "0", "2"), (VSYNC, "True", "False")])
            .unwrap();
        let item = format!("fortnite/{SHADOWS}");
        assert_eq!(game.undo(false, Some(&item)), Ok(vec![]));
        assert!(game.text().contains("ShadowQuality=0"), "{}", game.text());
        assert!(game.text().contains("bUseVSync=False"));
        assert!(game.undo(false, Some(&item)).is_err(), "already undone");
        let journal = game.journal();
        assert_eq!(journal.sessions[0].report.len(), 1);
        // The first session's shadows are still there to undo, down to the original.
        assert_eq!(game.undo(false, Some("fortnite")), Ok(vec![]));
        assert!(game.text().contains("bUseVSync=True"));
        assert_eq!(game.undo(false, None), Ok(vec![]));
        assert_eq!(game.text(), SETTINGS);
        assert!(game.journal().original.is_empty());
    }

    #[test]
    fn a_running_game_is_left_alone_and_can_be_undone_later() {
        let game = Sandbox::new("running", SETTINGS);
        assert!(game
            .apply_with(&[(SHADOWS, "3", "0")], || Ok(game.pc(true)))
            .is_err());
        assert_eq!(game.text(), SETTINGS);
        game.apply(&[(SHADOWS, "3", "0")]).unwrap();
        let mut journal = game.journal();
        let change = journal.to_undo(false, None).unwrap().remove(0);
        let undone = super::undo(&game.dir, &game.catalog, &game.pc(true), &change);
        let why = "Fortnite: Close the game, then undo again.";
        assert_eq!(undone, Undone::Blocked(why.into()));
        assert_eq!(
            journal.settle(false, vec![(change, undone)]),
            Err(why.into())
        );
        assert_eq!(journal.sessions.len(), 1);
        assert_eq!(game.undo(false, None), Ok(vec![]));
        assert_eq!(game.text(), SETTINGS);
    }

    /// Windows moves Documents when OneDrive starts to back it up, and the game's file with it.
    #[test]
    fn a_settings_file_that_moved_can_still_be_undone_and_tuned() {
        let mut game = Sandbox::new("moved", SETTINGS);
        game.apply(&[(SHADOWS, "3", "0")]).unwrap();
        let moved = game.dir.join("OneDrive");
        fs::create_dir(&moved).unwrap();
        fs::rename(game.dir.join("FortniteGame"), moved.join("FortniteGame")).unwrap();
        game.root = moved.clone();
        game.file = moved.join("FortniteGame/Saved/Config/WindowsClient/GameUserSettings.ini");
        let fortnite = game.catalog.game("fortnite").unwrap();
        let shown = rows(fortnite, &game.pc(false), true, &game.journal());
        assert_eq!(shown["issue"], Value::Null);
        // A new change and both ways to undo reach the file where it is now.
        assert_eq!(game.apply(&[(VSYNC, "True", "False")]), Ok(vec![]));
        assert_eq!(game.undo(false, None), Ok(vec![]));
        game.play("MasterVolume=1.000000", "MasterVolume=0.350000");
        assert_eq!(game.undo(true, None), Ok(vec![]));
        let expected = SETTINGS.replace("MasterVolume=1.000000", "MasterVolume=0.350000");
        assert_eq!(game.text(), expected);
        assert!(game.journal().original.is_empty());
    }

    #[test]
    fn the_original_file_wins_while_it_exists() {
        let mut game = Sandbox::new("two-files", SETTINGS);
        game.apply(&[(SHADOWS, "3", "0")]).unwrap();
        let written = game.text();
        let other = game.dir.join("other");
        let file = other.join("FortniteGame/Saved/Config/WindowsClient/GameUserSettings.ini");
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(&file, &written).unwrap();
        assert!(blocked(&game.dir, &game.catalog, &game.pc(true), &game.journal()).is_empty());
        game.root = other;
        assert!(game.undo(true, None).is_err());
        assert!(game.apply(&[(VSYNC, "True", "False")]).is_err());
        assert_eq!(fs::read_to_string(&file).unwrap(), written);
        assert_eq!(game.text(), written);
        // The scan names the saved value, and forgetting it makes the other file usable.
        let mut journal = game.journal();
        let blocked = blocked(&game.dir, &game.catalog, &game.pc(false), &journal);
        assert_eq!(blocked[0]["saved"], json!(["Shadows: Epic"]));
        assert!(blocked[0]["why"].as_str().unwrap().contains("in History"));
        journal.forget("fortnite").unwrap();
        journal.save(&game.dir).unwrap();
        assert_eq!(game.apply(&[(VSYNC, "True", "False")]), Ok(vec![]));
        assert!(fs::read_to_string(file)
            .unwrap()
            .contains("bUseVSync=False"));
        assert_eq!(game.text(), written);
    }

    #[test]
    fn a_deleted_steam_account_never_lends_its_values_to_another() {
        let dir = std::env::temp_dir().join(format!("atrium-games-steam-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let of = |id: u32| dir.join(format!("userdata/{id}/730/local/cfg/cs2_video.txt"));
        for id in [101, 102] {
            fs::create_dir_all(of(id).parent().unwrap()).unwrap();
            fs::write(
                of(id),
                "\"video.cfg\"\n{\n\t\"setting.mat_vsync\"\t\t\"0\"\n}\n",
            )
            .unwrap();
        }
        let edit = KeyEdit {
            section: None,
            key: "setting.mat_vsync".into(),
            before: Some("1".into()),
            after: "0".into(),
        };
        let backup = history::back_up(&dir, b"whatever 101 had").unwrap();
        let change = Change::game("cs2", &of(101), backup, b"", vec![edit]);
        fs::remove_dir_all(dir.join("userdata/101")).unwrap();
        let mut pc = Pc::default();
        pc.steam_libraries.push(dir.clone());
        let before = fs::read(of(102)).unwrap();
        let undone = super::undo(&dir, &bundled().unwrap(), &pc, &change);
        assert_eq!(
            undone,
            Undone::Blocked(format!("Counter-Strike 2: {FILE_GONE}"))
        );
        assert_eq!(fs::read(of(102)).unwrap(), before);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn letter_case_does_not_make_another_file() {
        let mut game = Sandbox::new("letter-case", SETTINGS);
        game.apply(&[(SHADOWS, "3", "0")]).unwrap();
        game.root = PathBuf::from(game.dir.to_string_lossy().to_uppercase());
        let fortnite = game.catalog.game("fortnite").unwrap();
        let shown = rows(fortnite, &game.pc(false), true, &game.journal());
        assert_eq!(shown["issue"], Value::Null);
        assert_eq!(game.undo(false, None), Ok(vec![]));
        assert_eq!(game.text(), SETTINGS);
    }

    #[test]
    fn a_write_that_never_happened_leaves_no_trace() {
        let game = Sandbox::new("unwritten", SETTINGS);
        game.apply(&[(VSYNC, "True", "False")]).unwrap();
        let journal = || fs::read(game.dir.join("history.json")).unwrap();
        let (before, text) = (journal(), game.text());
        // The player starts the game between the review and the write.
        let calls = Cell::new(0);
        let starts = || {
            calls.set(calls.get() + 1);
            if calls.get() == 2 {
                let pending = game.journal();
                let row = &pending.sessions[0].report[0];
                assert_eq!(row["status"], "Check settings", "saved before the write");
                assert!(row["detail"].is_string());
            }
            Ok(game.pc(calls.get() == 2))
        };
        let error = game.apply_with(&[(SHADOWS, "3", "0")], starts).unwrap_err();
        assert!(error.ends_with("Nothing was changed."), "{error}");
        assert_eq!(game.text(), text);
        assert_eq!(journal(), before);
        assert_eq!(game.backups(), 1);
        // Another program saves the file at the same moment.
        let calls = Cell::new(0);
        let edits = || {
            calls.set(calls.get() + 1);
            if calls.get() == 2 {
                game.play("MasterVolume=1.000000", "MasterVolume=0.350000");
            }
            Ok(game.pc(false))
        };
        assert!(game.apply_with(&[(SHADOWS, "3", "0")], edits).is_err());
        assert!(game.text().contains("ShadowQuality=3"));
        assert!(game.text().contains("MasterVolume=0.350000"));
        assert_eq!(journal(), before);
    }

    /// The journal versions 0.5 to 0.7 left after one change to Fortnite's shadows.
    fn older_journal(game: &Sandbox, row: Value) {
        let backup = history::back_up(&game.dir, SETTINGS.as_bytes()).unwrap();
        let written = SETTINGS.replace("Quality=3", "Quality=0");
        let change = json!({"id":"fortnite","before":backup,"after":digest(written.as_bytes()),"location":game.file});
        let journal = json!({"original":{"fortnite":change},"sessions":[{"at":1,"changes":[change],"report":[row]}]});
        fs::write(game.dir.join("history.json"), journal.to_string()).unwrap();
        fs::write(&game.file, written).unwrap();
    }

    #[test]
    fn journals_from_0_7_can_undo_after_the_game_saved_its_file() {
        for original in [false, true] {
            let game = Sandbox::new("version-0-7", SETTINGS);
            older_journal(
                &game,
                json!({"id":"fortnite","label":"Shadows","before":"Epic","after":"Off","key":SHADOWS,"value":"0","status":"Verified"}),
            );
            game.play("MasterVolume=1.000000", "MasterVolume=0.350000");
            assert_eq!(game.undo(original, None), Ok(vec![]));
            let expected = SETTINGS.replace("MasterVolume=1.000000", "MasterVolume=0.350000");
            assert_eq!(game.text(), expected);
        }
    }

    #[test]
    fn journals_without_a_list_of_values_say_what_to_do() {
        let row =
            json!({"id":"fortnite","label":"Shadows","before":"3","after":"0","status":"Verified"});
        let game = Sandbox::new("version-0-5", SETTINGS);
        older_journal(&game, row.clone());
        assert_eq!(game.undo(false, None), Ok(vec![]));
        assert_eq!(game.text(), SETTINGS, "the whole file still matches");

        older_journal(&game, row);
        game.play("MasterVolume=1.000000", "MasterVolume=0.350000");
        let before = game.text();
        let error = game.undo(false, None).unwrap_err();
        let backup = history::back_up(&game.dir, SETTINGS.as_bytes()).unwrap();
        assert!(error.contains(&backup), "names the backup: {error}");
        assert_eq!(game.text(), before);
        assert_eq!(game.journal().sessions.len(), 1, "nothing is lost");
    }

    #[test]
    fn only_reviewed_catalog_values_are_written() {
        let game = Sandbox::new("picks", SETTINGS);
        for pick in [
            (SHADOWS, "2", "0"),
            (SHADOWS, "3", "garbage"),
            (SHADOWS, "3", "3"),
            ("sg.Invented", "3", "0"),
            ("sg.TextureQuality", "3", "0"),
        ] {
            assert!(game.apply(&[pick]).is_err(), "{pick:?}");
        }
        assert_eq!(game.text(), SETTINGS);
        assert!(!game.dir.join("history.json").exists());
    }

    /// Call of Duty's settings file next to Fortnite's.
    fn with_call_of_duty(game: &Sandbox) -> PathBuf {
        let path = game
            .dir
            .join("Activision/Call of Duty/players/s.1.0.cod26.txt");
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        let text = "Resolution@0;12345;54321 = 1920x1080 // 640x480 to 7680x4320\r\nRefreshRate@0;12345;54321 = 59.940 // 0.000 to 1000.000\r\n";
        fs::write(&path, text).unwrap();
        path
    }

    #[test]
    fn a_screen_that_is_not_your_monitor_fills_nothing_in() {
        let game = Sandbox::new("no-monitor", SETTINGS);
        with_call_of_duty(&game);
        let parsec = detect::Screen {
            width: 1920,
            height: 1080,
            refresh: Some(60),
            max_refresh: None,
            ..Default::default()
        };
        for screen in [Some(parsec), None] {
            let mut pc = game.pc(false);
            pc.vars = detect::vars(screen, None);
            for (slug, key, now, value) in [
                ("fortnite", LIMIT, "0.000000", "60.000000"),
                ("call-of-duty", "RefreshRate@0", "59.940", "60.000"),
                ("call-of-duty", "Resolution@0", "1920x1080", "1920x1080"),
            ] {
                let entry = game.catalog.game(slug).unwrap();
                let listed = rows(entry, &pc, true, &History::default());
                let row = listed["rows"].as_array().unwrap().iter();
                let row = row.into_iter().find(|row| row["id"] == key).unwrap();
                assert_eq!(row["now"], now, "{listed}");
                assert_eq!(row["supported"], false, "{key}");
                assert_eq!(row["want"], "", "{key}");
                assert!(row["issue"].as_str().unwrap().contains("monitor"), "{key}");
                let (file, path) = target(entry, &pc).unwrap();
                let pick = Pick {
                    id: key.into(),
                    now: Some(now.into()),
                    value: value.into(),
                };
                let bytes = fs::read(path).unwrap();
                let refused = edit(file, &bytes, &pc, &[pick], true).unwrap_err();
                assert!(refused.contains("monitor"), "{key}: {refused}");
            }
            let entry = game.catalog.game("fortnite").unwrap();
            let listed = rows(entry, &pc, true, &History::default());
            let row = listed["rows"].as_array().unwrap().iter();
            let row = row.into_iter().find(|row| row["id"] == VSYNC).unwrap();
            assert_eq!(row["supported"], true, "the rest needs no screen");
            assert!(row["issue"].is_null());
        }
    }

    #[test]
    fn your_own_monitor_fills_in_its_best_rate() {
        let game = Sandbox::new("monitor", SETTINGS);
        with_call_of_duty(&game);
        let monitor = detect::Screen {
            width: 2560,
            height: 1440,
            refresh: Some(60),
            max_refresh: Some(240),
            ..Default::default()
        };
        let mut pc = game.pc(false);
        pc.vars = detect::vars(Some(monitor), None);
        for (slug, key, want) in [
            ("fortnite", LIMIT, "240.000000"),
            ("call-of-duty", "RefreshRate@0", "240.000"),
            ("call-of-duty", "Resolution@0", "2560x1440"),
        ] {
            let entry = game.catalog.game(slug).unwrap();
            let listed = rows(entry, &pc, true, &History::default());
            let row = listed["rows"].as_array().unwrap().iter();
            let row = row.into_iter().find(|row| row["id"] == key).unwrap();
            assert_eq!(row["want"], want);
            assert_eq!(row["supported"], true, "{row}");
        }
    }

    #[test]
    fn remembers_raw_game_writes() {
        let session = |rows: Value| Session {
            at: 0,
            changes: vec![],
            report: rows.as_array().unwrap().clone(),
        };
        let row = |key: &str, value: &str, status: &str| json!({"id":"fortnite","label":key,"before":"x","after":"y","key":key,"value":value,"status":status});
        // Listed oldest first, then reversed: History::record keeps the newest first.
        let mut sessions = vec![
            session(json!([row(SHADOWS, "0", "Verified")])),
            session(json!([
                row(SHADOWS, "1", "Verified"),
                row(VSYNC, "False", "Verified")
            ])),
            session(json!([row(LIMIT, "240", "Not changed")])),
            session(
                json!([{"id":"fortnite","label":"Old","before":"a","after":"b","status":"Verified"}]),
            ),
            session(json!([{"id":"cs2","key":SHADOWS,"value":"9","status":"Verified"}])),
        ];
        sessions.reverse();
        let mut h = History {
            sessions,
            ..Default::default()
        };
        let got = applied(&h, "fortnite");
        assert_eq!(got.get(SHADOWS).map(String::as_str), Some("1"));
        assert_eq!(got.get(VSYNC).map(String::as_str), Some("False"));
        assert_eq!(got.len(), 2);
        // Undo removes the newest session, so the earlier write is what counts again.
        h.sessions.drain(..4);
        assert_eq!(applied(&h, "fortnite")[SHADOWS], "0");
    }
}
