#![cfg_attr(not(test), windows_subsystem = "windows")]
mod apps;
mod background;
mod benchmark;
mod catalog;
mod checkup;
mod detect;
mod discovery;
mod engine;
mod games;
mod gpu;
mod history;
mod patch;
mod router;
mod specs;
mod startup;
mod station;
mod system;
mod update;
use catalog::Catalog;
use history::{Change, History, Undone};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{Manager, State};
type R<T> = Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
struct App {
    dir: PathBuf,
    lock: Mutex<()>,
    /// What the next scan has to tell the user once.
    notice: Mutex<Option<String>>,
    _instance: fs::File,
}
impl App {
    fn history(&self) -> R<History> {
        let (history, notice) = History::open(&self.dir, system::protected_originals)?;
        if notice.is_some() {
            *self.notice.lock().map_err(err)? = notice;
        }
        Ok(history)
    }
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
/// The installed catalog when it verifies and is newer, or else the bundled one.
fn load(dir: &Path) -> R<Catalog> {
    let bundled = bundled()?;
    let installed = fs::read(dir.join("catalog.pack"))
        .ok()
        .and_then(|bytes| unpack(&bytes).ok())
        .filter(|installed| installed.version > bundled.version);
    Ok(installed.unwrap_or(bundled))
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

#[tauri::command]
async fn scan(app: State<'_, App>) -> R<Value> {
    let _guard = app.lock.lock().map_err(err)?;
    let cat = load(&app.dir)?;
    let mut pc = discovery::probe(&app.dir)?;
    discovery::scan_folders(&mut pc, &cat);
    let hw = specs::read();
    let mut h = app.history()?;
    h.adopt_keys(&app.dir, &cat);
    let nvidia = games::has_nvidia(&hw);
    let games: Vec<Value> = cat
        .games
        .iter()
        .map(|g| games::rows(g, &pc, nvidia, &h))
        .collect();
    let (windows, mut blocked) = system::scan(&hw, &h);
    blocked.extend(games::blocked(&app.dir, &cat, &pc, &h));
    let notice = app.notice.lock().map_err(err)?.take();
    Ok(
        json!({"hw":hw,"games":games,"windows":windows,"version":cat.version,"history":h.sessions,"original":h.original.keys().collect::<Vec<_>>(),"blocked":blocked,"notice":notice}),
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
/// One change the user reviewed: what the setting held then, and the value to write.
#[derive(Deserialize)]
struct Pick {
    id: String,
    now: Option<String>,
    value: String,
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
        return Err("The game catalog changed after the scan. Scan again.".into());
    }
    if !windows.is_empty() {
        return system::apply(dir, app.history()?, &windows);
    }
    if game.is_empty() {
        return Err("Choose at least one change first.".into());
    }
    let nvidia = games::has_nvidia(&specs::read());
    let probe = || discovery::probe(dir);
    games::apply(dir, &cat, app.history()?, &slug, &game, nvidia, probe)
}
/// Undo the latest session, one item in it, everything, or the `settings` listed whichever session
/// changed them. Returns what the user should know, such as newer values that were kept. An error
/// means nothing was undone.
#[tauri::command]
async fn undo(
    app: State<'_, App>,
    original: bool,
    only: Option<String>,
    settings: Option<Vec<String>>,
) -> R<Vec<String>> {
    let _guard = app.lock.lock().map_err(err)?;
    let dir = &app.dir;
    let cat = load(dir)?;
    let mut h = app.history()?;
    h.adopt_keys(dir, &cat);
    let original = original || settings.is_some();
    let changes = match settings {
        Some(ids) => h.originals_of(&ids)?,
        None => h.to_undo(original, only.as_deref())?,
    };
    let (games, windows): (Vec<_>, Vec<_>) = changes.into_iter().partition(Change::is_game);
    // Windows goes first, so declining its prompt cancels the undo before any file changes.
    let mut results = system::undo(windows)?;
    for change in games {
        let undone = match discovery::probe(dir) {
            Ok(pc) => games::undo(dir, &cat, &pc, &change),
            Err(why) => Undone::Blocked(why),
        };
        results.push((change, undone));
    }
    let notes = h.settle(original, results);
    h.save(dir)?;
    notes
}

/// Drop a change that can't be undone from the history. The setting itself stays as it is.
#[tauri::command]
async fn forget(app: State<'_, App>, id: String) -> R<()> {
    let _guard = app.lock.lock().map_err(err)?;
    let mut h = app.history()?;
    h.forget(&id)?;
    h.save(&app.dir)
}

/// Open the window and stay until it closes. An error is what stopped Atrium from starting.
fn start() -> R<()> {
    let app = tauri::Builder::default()
        .on_window_event(background::follow)
        .invoke_handler(tauri::generate_handler![
            scan,
            apply,
            undo,
            forget,
            running,
            install,
            apps::playbook_apps,
            apps::remove_apps,
            apps::install_browser,
            benchmark::capture,
            benchmark::cancel_capture,
            benchmark::recording_access,
            checkup::checkup,
            checkup::open_settings,
            checkup::open_source,
            discovery::library,
            station::telemetry,
            station::inventory,
            station::playbook,
            station::session,
            station::session_status,
            station::gateway,
            station::verify_recipe,
            update::check_update,
            update::install_update,
            update::update_games
        ])
        .build(tauri::generate_context!())
        .map_err(|_| "Atrium couldn't start. Restart your PC and try again.")?;
    let dir = app.path().app_local_data_dir().map_err(|_| {
        "Windows didn't say where Atrium can keep its data. Sign out, sign back in and try again."
    })?;
    let claimed = startup::claim(&dir).map_err(|_| {
        format!(
            "Atrium can't write to {}. Check that the disk isn't full and that your account may write there.",
            dir.display()
        )
    })?;
    let Some(instance) = claimed else {
        startup::show_running();
        return Ok(());
    };
    update::clean(&dir);
    app.manage(App {
        dir,
        lock: Mutex::new(()),
        notice: Mutex::new(None),
        _instance: instance,
    });
    app.run(|_, _| {});
    Ok(())
}
fn main() {
    if let Some(code) = system::helper(&std::env::args().collect::<Vec<_>>()) {
        std::process::exit(code)
    }
    startup::report_crashes();
    if !startup::has_webview() {
        std::process::exit(1)
    }
    if let Err(why) = start() {
        startup::fail(&why);
        std::process::exit(1)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bundled_signature() {
        assert!(!bundled().unwrap().games.is_empty())
    }
    #[test]
    fn a_damaged_catalog_pack_falls_back_to_the_bundled_one() {
        let dir = std::env::temp_dir().join(format!("atrium-pack-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        for pack in [&b"short"[..], &[0; 4096]] {
            fs::write(dir.join("catalog.pack"), pack).unwrap();
            assert_eq!(load(&dir).unwrap().version, bundled().unwrap().version);
        }
        fs::remove_dir_all(&dir).unwrap();
    }
}
