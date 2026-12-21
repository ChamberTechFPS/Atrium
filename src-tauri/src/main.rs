#![cfg_attr(not(test), windows_subsystem = "windows")]
mod benchmark;
mod catalog;
mod detect;
mod discovery;
mod engine;
mod patch;
mod specs;
mod station;
mod gpu;
mod system;
use catalog::{Catalog, FileTarget, Game};
use detect::Pc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{Manager, State};
type R<T> = Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
struct App {
    dir: PathBuf,
    lock: Mutex<()>,
    _instance: fs::File,
}
fn digest(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}
fn bundled() -> R<Catalog> {
    catalog::parse_verified(
        include_bytes!("../../catalog.json"),
        include_bytes!("../../catalog.json.sig"),
    )
}
fn load(dir: &Path) -> R<Catalog> {
    let base = bundled()?;
    let path = dir.join("catalog.pack");
    if !path.exists() {
        return Ok(base);
    }
    let b = fs::read(path).map_err(err)?;
    let new = unpack(&b)?;
    Ok(if new.version > base.version {
        new
    } else {
        base
    })
}
fn unpack(b: &[u8]) -> R<Catalog> {
    if b.len() <= 512 || b.len() > 2_000_000 {
        return Err("Invalid catalog package".into());
    }
    catalog::parse_verified(&b[512..], &b[..512])
}
#[tauri::command]
fn install(app: State<App>, content: Vec<u8>, signature: Vec<u8>) -> R<String> {
    let _guard = app.lock.lock().map_err(err)?;
    let bytes = [signature, content].concat();
    let cat = unpack(&bytes)?;
    if cat.version <= load(&app.dir)?.version {
        return Err("This catalog is already installed or older.".into());
    }
    patch::write_atomic(&app.dir.join("catalog.pack"), &bytes).map_err(err)?;
    Ok("Verified and installed the new game catalog.".into())
}

fn target<'a>(g: &'a Game, pc: &Pc) -> R<(&'a FileTarget, PathBuf)> {
    if g.files.len() != 1 {
        return Err("Needs manual configuration".into());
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
    if !p.is_absolute()
        || !catalog::is_config_file(p)
        || fs::symlink_metadata(p)
            .map_err(err)?
            .file_type()
            .is_symlink()
    {
        return Err("Unsupported file path".into());
    }
    if patch::is_read_only(p) {
        return Err("Settings file is read-only.".into());
    }
    if fs::metadata(p).map_err(err)?.len() > 1_000_000 {
        return Err("Unexpected file size.".into());
    }
    Ok((f, p.clone()))
}
fn compatible(s: &catalog::Setting, nvidia: bool) -> bool {
    let label = s.label.to_lowercase();
    nvidia || (!label.contains("reflex") && !label.contains("nvidia"))
}
fn known(s: &catalog::Setting, v: &str) -> bool {
    s.values.keys().any(|x| patch::same_value(v, x))
        || (s.values.is_empty() && !v.contains(['\r', '\n']) && v.len() < 100 && !v.is_empty())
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
fn rows(g: &Game, pc: &Pc, nvidia: bool, h: &History) -> Value {
    let applied = applied(h, &g.slug);
    let file = target(g, pc);
    let mismatch = file.as_ref().is_ok_and(|(_, path)| {
        h.original
            .get(&g.slug)
            .is_some_and(|old| Path::new(&old.location) != path)
    });
    let data = file
        .and_then(|pair| if mismatch {
            Err("Recovery is linked to another settings file. Select the original in Games → Library folders.".into())
        } else { Ok(pair) })
        .and_then(|(_, p)| fs::read(p).map_err(err))
        .and_then(|b| patch::decode(&b).map(|x| x.1).map_err(err));
    let found = pc.install_location(g).is_some()
        || g.find
            .paths
            .iter()
            .any(|p| catalog::expand(p, &pc.roots).is_ok_and(|p| p.exists()))
        || mismatch
        || data.is_ok();
    let mut rows = vec![];
    for f in &g.files {
        for s in &f.settings {
            let now = data.as_ref().ok().and_then(|t| engine::get(f.format, t, s));
            let want = catalog::fill(&s.value, &pc.vars);
            let supported = compatible(s, nvidia)
                && now
                    .as_deref()
                    .is_some_and(|v| known(s, v) || patch::same_value(v, &want));
            // A game update, the in-game menu or another tool changed what Atrium wrote.
            let reset = now
                .as_deref()
                .zip(applied.get(&s.key))
                .is_some_and(|(now, wrote)| !patch::same_value(now, wrote));
            rows.push(json!({"id":s.key,"name":s.label,"why":s.why,"now":now,"want":want,"values":s.values,"supported":supported,"reset":reset}));
        }
    }
    json!({"slug":g.slug,"name":g.name,"found":found,"running":pc.is_running(g),"issue":data.err(),"rows":rows,"manual":g.manual})
}
#[derive(Serialize, Deserialize, Default, Clone)]
struct History {
    original: BTreeMap<String, Change>,
    sessions: Vec<Session>,
}
#[derive(Serialize, Deserialize, Clone)]
struct Session {
    at: u64,
    changes: Vec<Change>,
    #[serde(default)]
    report: Vec<Value>,
}
#[derive(Serialize, Deserialize, Clone)]
struct Change {
    id: String,
    before: Option<String>,
    after: String,
    location: String,
    /// In `History::original` only: the last write was an undo, so `after` is a restored value
    /// rather than an applied one. Undo stores a missing value as "", which can match a target.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    restored: bool,
}
impl History {
    fn read(dir: &Path) -> R<Self> {
        let p = dir.join("history.json");
        if !p.try_exists().map_err(err)? {
            return Ok(Self::default());
        }
        serde_json::from_slice(&fs::read(p).map_err(err)?).map_err(err)
    }
    fn save(&self, dir: &Path) -> R<()> {
        let previous = Self::read(dir)?;
        patch::write_atomic(
            &dir.join("history.json"),
            &serde_json::to_vec(self).map_err(err)?,
        )
        .map_err(err)?;
        // Delete only verified, unreferenced snapshots from the previous journal.
        for id in previous.backups().difference(&self.backups()) {
            if restore_bytes(dir, id).is_ok() {
                let _ = fs::remove_file(dir.join(id));
            }
        }
        Ok(())
    }
    fn backups(&self) -> std::collections::HashSet<&str> {
        self.original
            .values()
            .chain(self.sessions.iter().flat_map(|s| s.changes.iter()))
            .filter(|c| !c.location.is_empty())
            .filter_map(|c| c.before.as_deref())
            .collect()
    }
    fn record(&mut self, changes: Vec<Change>) {
        for c in &changes {
            self.original
                .entry(c.id.clone())
                .and_modify(|o| {
                    o.after = c.after.clone();
                    o.restored = false
                })
                .or_insert_with(|| c.clone());
        }
        self.sessions.insert(
            0,
            Session {
                report: Vec::new(),
                at: SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_secs(),
                changes,
            },
        );
        self.sessions.truncate(10);
    }
}
fn snapshot(dir: &Path, b: &[u8]) -> R<String> {
    let hash = digest(b);
    let p = dir.join(&hash);
    if !p.exists() {
        patch::write_atomic(&p, b).map_err(err)?
    }
    if fs::read(p).map_err(err)? != b {
        return Err("Backup verification failed".into());
    }
    Ok(hash)
}
fn restore_bytes(dir: &Path, hash: &str) -> R<Vec<u8>> {
    if hash.len() != 64 || !hash.bytes().all(|c| c.is_ascii_hexdigit()) {
        return Err("Bad backup record".into());
    }
    let b = fs::read(dir.join(hash)).map_err(err)?;
    if digest(&b) != hash {
        return Err("Backup integrity check failed".into());
    }
    Ok(b)
}
fn check_game<'a>(cat: &'a Catalog, pc: &Pc, id: &str) -> R<(&'a FileTarget, PathBuf)> {
    let g = cat.game(id)?;
    if pc.is_running(g) {
        return Err(detect::close_before_applying(&g.name));
    }
    target(g, pc)
}
fn safe_replace(path: &Path, old: &[u8], new: &[u8]) -> R<()> {
    if fs::read(path).map_err(err)? != old {
        return Err("File changed. Scan again.".into());
    }
    patch::write_atomic(path, new).map_err(err)?;
    if fs::read(path).map_err(err)? != new {
        return Err("File verification failed".into());
    }
    Ok(())
}
fn restore(dir: &Path, cat: &Catalog, pc: &Pc, c: &Change) -> R<()> {
    {
        let (_, p) = check_game(cat, pc, &c.id)?;
        if p != Path::new(&c.location) {
            return Err("Game path changed".into());
        }
        let bytes = fs::read(&p).map_err(err)?;
        let backup = restore_bytes(dir, c.before.as_deref().ok_or("Missing backup")?)?;
        if bytes == backup {
            return Ok(());
        }
        if digest(&bytes) != c.after {
            return Err("Game file changed after optimization. Preserved newer edits.".into());
        }
        safe_replace(&p, &bytes, &backup)?;
    }
    Ok(())
}

#[tauri::command]
async fn scan(app: State<'_, App>) -> R<Value> {
    let _guard = app.lock.lock().map_err(err)?;
    let cat = load(&app.dir)?;
    let mut pc = discovery::probe(&app.dir)?;
    discovery::scan_folders(&mut pc, &cat);
    let hw = specs::read();
    let nv = hw
        .gpus
        .iter()
        .any(|g| g.name.to_lowercase().contains("nvidia"));
    let h = History::read(&app.dir)?;
    let games: Vec<Value> = cat.games.iter().map(|g| rows(g, &pc, nv, &h)).collect();
    let windows = system::scan(&hw, &h);
    Ok(
        json!({"hw":hw,"games":games,"windows":windows,"version":cat.version,"history":h.sessions,"original":h.original.keys().collect::<Vec<_>>()}),
    )
}
#[tauri::command]
fn running(app: State<App>) -> R<Vec<String>> {
    let cat = load(&app.dir)?;
    let exes = detect::running_exes();
    Ok(cat
        .games
        .into_iter()
        .filter(|g| g.process.iter().any(|x| exes.contains(&x.to_lowercase())))
        .map(|g| g.slug)
        .collect())
}
#[derive(Deserialize)]
struct Pick {
    id: String,
    now: Option<String>,
    value: String,
}
fn edit(f: &FileTarget, bytes: &[u8], pc: &Pc, picks: &[Pick], nv: bool) -> R<Vec<u8>> {
    let (enc, mut text) = patch::decode(bytes)?;
    for item in picks {
        let s = f
            .settings
            .iter()
            .find(|s| s.key == item.id)
            .ok_or("Unknown setting")?;
        let current = engine::get(f.format, &text, s).ok_or("Setting missing. Scan again.")?;
        if item.now.as_ref() != Some(&current) || !compatible(s, nv) {
            return Err("Game configuration changed. Scan again.".into());
        }
        let recommended = catalog::fill(&s.value, &pc.vars);
        if !known(s, &current) && !patch::same_value(&recommended, &current) {
            return Err(format!("Unrecognized value for {}", s.label));
        }
        if item.value != recommended && !s.values.contains_key(&item.value) {
            return Err("Unsupported custom value".into());
        }
        text = engine::set(f.format, &text, s.section.as_deref(), &s.key, &item.value)?;
    }
    for item in picks {
        let s = f
            .settings
            .iter()
            .find(|s| s.key == item.id)
            .ok_or("Missing setting")?;
        if !engine::get(f.format, &text, s).is_some_and(|v| patch::same_value(&v, &item.value)) {
            return Err("Could not verify game edits".into());
        }
    }
    Ok(patch::encode(enc, &text))
}
#[tauri::command]
async fn apply(
    app: State<'_, App>,
    slug: String,
    windows: Vec<Pick>,
    game: Vec<Pick>,
    version: u64,
) -> R<Vec<String>> {
    if !windows.is_empty() && (!game.is_empty() || !slug.is_empty()) {
        return Err("Review Windows and game settings separately.".into());
    }
    let _guard = app.lock.lock().map_err(err)?;
    let dir = &app.dir;
    let cat = load(dir)?;
    if version != cat.version {
        return Err("Catalog changed. Scan again.".into());
    }
    if !windows.is_empty() {
        return system::apply(dir, &windows);
    }
    let pc = discovery::probe(dir)?;
    let mut h = History::read(dir)?;
    let mut changes = vec![];
    let mut messages = vec![];
    let mut file = None;
    if !game.is_empty() {
        let (f, p) = check_game(&cat, &pc, &slug)?;
        let bytes = fs::read(&p).map_err(err)?;
        let nv = specs::read()
            .gpus
            .iter()
            .any(|g| g.name.to_lowercase().contains("nvidia"));
        let out = edit(f, &bytes, &pc, &game, nv)?;
        if out != bytes {
            let before = Some(snapshot(dir, &bytes)?);
            let location = p.to_string_lossy().to_string();
            if h.original
                .get(&slug)
                .is_some_and(|old| Path::new(&old.location) != p)
            {
                return Err("Game path changed. Check your backups first.".into());
            }
            changes.push(Change {
                id: slug.clone(),
                before,
                after: digest(&out),
                location,
                restored: false,
            });
            file = Some((p, bytes, out));
        }
    }
    if changes.is_empty() {
        return Err("No applicable changes.".into());
    }
    // Persist every original before the first write. Recovery is idempotent after interruption.
    h.record(changes.clone());
    {
        let target = &cat.game(&slug)?.files[0];
        for pick in &game {
            let setting = target
                .settings
                .iter()
                .find(|s| s.key == pick.id)
                .ok_or("Unknown setting")?;
            let display = |v: &String| setting.values.get(v).unwrap_or(v).clone();
            // key and value are the raw write, used to notice when it's changed back.
            h.sessions[0].report.push(json!({"id":slug,"label":setting.label,"before":pick.now.as_ref().map(display),"after":display(&pick.value),"key":pick.id,"value":pick.value}));
        }
    }
    h.save(dir)?;
    for c in changes {
        let result = if let Some((p, b, o)) = &file {
            discovery::probe(dir)
                .and_then(|fresh| check_game(&cat, &fresh, &slug))
                .and_then(|(_, current)| {
                    if &current != p {
                        return Err("Game path changed. Rescan before applying.".into());
                    }
                    safe_replace(p, b, o)
                })
        } else {
            Err("Missing target".into())
        };
        let outcome = if let Err(e) = result {
            let recovery = discovery::probe(dir)
                .and_then(|fresh| restore(dir, &cat, &fresh, &c))
                .err();
            messages.push(format!(
                "{}: {}. {}",
                c.id,
                e,
                recovery.as_deref().unwrap_or("Original verified")
            ));
            if recovery.is_some() {
                "Check settings"
            } else {
                "Restored"
            }
        } else {
            "Verified"
        };
        for row in &mut h.sessions[0].report {
            if row["id"] == c.id {
                row["status"] = json!(outcome);
            }
        }
    }
    h.save(dir)?;
    Ok(messages)
}
#[tauri::command]
async fn undo(app: State<'_, App>, original: bool, only: Option<String>) -> R<()> {
    let _guard = app.lock.lock().map_err(err)?;
    let dir = &app.dir;
    let mut h = History::read(dir)?;
    let cat = load(dir)?;
    let mut changes: Vec<Change> = if original {
        h.original.values().cloned().collect()
    } else {
        h.sessions
            .first()
            .ok_or("No recent changes")?
            .changes
            .clone()
    };
    if let Some(id) = &only {
        if original || changes.iter().any(|c| !c.location.is_empty()) {
            return Err("Individual undo requires a Windows-only latest session.".into());
        }
        changes.retain(|c| &c.id == id);
        if changes.len() != 1 {
            return Err("Change not found in the latest session.".into());
        }
    }
    let pc = changes
        .iter()
        .any(|c| !c.location.is_empty())
        .then(|| discovery::probe(dir))
        .transpose()?;
    system::restore(&changes)?;
    if let Some(pc) = pc {
        for c in changes.iter().filter(|c| !c.location.is_empty()) {
            restore(dir, &cat, &pc, c)?
        }
    }
    if original {
        h.sessions.clear();
    } else if let Some(id) = &only {
        let last = &mut h.sessions[0];
        last.changes.retain(|c| &c.id != id);
        last.report
            .retain(|row| row["id"].as_str() != Some(id.as_str()));
        if last.changes.is_empty() {
            h.sessions.remove(0);
        }
    } else {
        h.sessions.remove(0);
    }
    for c in changes {
        if let Some(o) = h.original.get_mut(&c.id) {
            o.after = c.before.unwrap_or_default();
            o.restored = true
        }
    }
    h.save(dir)
}
fn main() {
    if let Some(code) = system::helper(&std::env::args().collect::<Vec<_>>()) {
        std::process::exit(code)
    }
    tauri::Builder::default()
        .setup(|a| {
            let dir = a.path().app_local_data_dir()?;
            fs::create_dir_all(&dir)?;
            let instance = fs::OpenOptions::new()
                .create(true)
                .truncate(false)
                .write(true)
                .open(dir.join("instance.lock"))?;
            if instance.try_lock().is_err() {
                std::process::exit(0)
            }
            a.manage(App {
                dir,
                lock: Mutex::new(()),
                _instance: instance,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            scan,
            apply,
            undo,
            running,
            install,
            benchmark::capture,
            discovery::library,
            station::telemetry,
            station::inventory,
            station::playbook,
            station::session,
            station::session_status,
            station::gateway,
            station::verify_recipe
        ])
        .run(tauri::generate_context!())
        .expect("Atrium startup failed");
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bundled_signature() {
        assert_eq!(bundled().unwrap().games.len(), 5)
    }
    #[test]
    fn restore_fixture_preserves_external_edits() {
        let dir = std::env::temp_dir().join(format!(
            "atrium-test-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&dir).unwrap();
        let mut pc = Pc::probe();
        pc.roots.clear();
        pc.roots.insert("localappdata", dir.clone());
        pc.running.clear();
        let cat = bundled().unwrap();
        let p = dir.join("FortniteGame/Saved/Config/WindowsClient/GameUserSettings.ini");
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(&p, b"original").unwrap();
        let old = snapshot(&dir, b"original").unwrap();
        safe_replace(&p, b"original", b"edited").unwrap();
        let change = Change {
            id: "fortnite".into(),
            before: Some(old),
            after: digest(b"edited"),
            location: p.to_string_lossy().into_owned(),
            restored: false,
        };
        restore(&dir, &cat, &pc, &change).unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"original");
        fs::write(&p, b"new player edits").unwrap();
        assert!(restore(&dir, &cat, &pc, &change).is_err());
        assert_eq!(fs::read(&p).unwrap(), b"new player edits");
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn capped() {
        let mut h = History::default();
        for i in 0..12 {
            h.record(vec![Change {
                id: "x".into(),
                before: Some(i.to_string()),
                after: (i + 1).to_string(),
                location: String::new(),
                restored: false,
            }]);
        }
        assert_eq!(h.sessions.len(), 10);
        assert_eq!(h.original["x"].before.as_deref(), Some("0"))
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
            session(json!([row("sg.ShadowQuality", "0", "Verified")])),
            session(json!([
                row("sg.ShadowQuality", "1", "Verified"),
                row("bUseVSync", "False", "Verified")
            ])),
            session(json!([row("FrameRateLimit", "240", "Restored")])),
            session(
                json!([{"id":"fortnite","label":"Old","before":"a","after":"b","status":"Verified"}]),
            ),
            session(json!([{"id":"cs2","key":"sg.ShadowQuality","value":"9","status":"Verified"}])),
        ];
        sessions.reverse();
        let mut h = History {
            sessions,
            ..Default::default()
        };
        let got = applied(&h, "fortnite");
        assert_eq!(got.get("sg.ShadowQuality").map(String::as_str), Some("1"));
        assert_eq!(got.get("bUseVSync").map(String::as_str), Some("False"));
        assert_eq!(got.len(), 2);
        // Undo removes the newest session, so the earlier write is what counts again.
        h.sessions.drain(..4);
        assert_eq!(applied(&h, "fortnite")["sg.ShadowQuality"], "0");
    }
    #[test]
    fn fixture() {
        let cat = bundled().unwrap();
        let f = &cat.game("fortnite").unwrap().files[0];
        let pc = Pc::probe();
        let b = b"[ScalabilityGroups]\r\nsg.ShadowQuality=3\r\nFoo=bar\r\n";
        let mut picks = vec![Pick {
            id: "sg.ShadowQuality".into(),
            now: Some("3".into()),
            value: "0".into(),
        }];
        let out = edit(f, b, &pc, &picks, false).unwrap();
        assert_eq!(
            out,
            b"[ScalabilityGroups]\r\nsg.ShadowQuality=0\r\nFoo=bar\r\n"
        );
        assert!(edit(f, &out, &pc, &picks, false).is_err());
        picks[0].value = "garbage".into();
        assert!(edit(f, b, &pc, &picks, false).is_err());
    }
}
