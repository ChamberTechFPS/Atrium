//! Custom library roots are detection hints only. They never become config roots.
use crate::{
    catalog::{Catalog, Game},
    detect::Pc,
    digest, err, load, patch, App, R,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, VecDeque},
    fs,
    io::ErrorKind,
    path::{Component, Path, PathBuf, Prefix},
};
use tauri::State;

#[derive(Debug, Default, Deserialize, Serialize)]
pub struct Library {
    folders: Vec<PathBuf>,
    choices: BTreeMap<String, String>,
}

const FILE: &str = "library.json";

pub fn probe(dir: &Path) -> R<Pc> {
    let mut pc = Pc::probe();
    pc.library = read_library(dir)?;
    Ok(pc)
}

/// A damaged file reads as an empty library. Folders can be added again, but an error here would
/// stop every scan. A file that can't be opened is still an error, so it is never saved over.
fn read_library(dir: &Path) -> R<Library> {
    match fs::read(dir.join(FILE)) {
        Ok(data) => Ok(serde_json::from_slice(&data).unwrap_or_default()),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(Library::default()),
        Err(_) => Err("Atrium couldn't open its list of library folders. Try again.".into()),
    }
}

fn save_library(dir: &Path, library: &Library) -> R<()> {
    let data = serde_json::to_vec(library).map_err(err)?;
    patch::write_atomic(&dir.join(FILE), &data)
        .map_err(|_| "Atrium couldn't save its list of library folders. Try again.".into())
}

fn plain(p: &Path) -> bool {
    let Ok(md) = fs::symlink_metadata(p) else {
        return false;
    };
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if md.file_attributes() & 0x400 != 0 {
            return false;
        }
    }
    !md.is_symlink()
}

fn local(p: &Path) -> bool {
    p.is_absolute() && p.parent().is_some() && p.is_dir() && p.ancestors().all(plain)
}

/// On a drive letter, not a network share or a device path.
fn on_a_drive(p: &Path) -> bool {
    matches!(p.components().next(), Some(Component::Prefix(prefix))
        if matches!(prefix.kind(), Prefix::Disk(_)))
}

pub fn scan_folders(pc: &mut Pc, cat: &Catalog) {
    let mut queue = VecDeque::new();
    for p in pc.library.folders.iter().take(8).filter(|p| local(p)) {
        queue.push_back((p.clone(), 0));
    }
    let mut limit = 1200;
    while let Some((p, depth)) = queue.pop_front() {
        for g in &cat.games {
            if pc.custom.contains_key(&g.slug) {
                continue;
            }
            if g.find.exe.iter().chain(g.process.iter()).any(|e| {
                let path = Path::new(e);
                path.components().all(|c| matches!(c, Component::Normal(_)))
                    && p.join(path).is_file()
            }) {
                pc.custom.insert(g.slug.clone(), p.clone());
            }
        }
        if depth < 4 && limit > 0 {
            if let Ok(entries) = fs::read_dir(&p) {
                for e in entries.flatten().take(2048) {
                    if e.file_type().is_ok_and(|kind| kind.is_dir()) && plain(&e.path()) {
                        queue.push_back((e.path(), depth + 1));
                        limit -= 1;
                        if limit == 0 {
                            break;
                        }
                    }
                }
            }
        }
    }
}

// Enumerate only the registered Steam installation's numeric account directories.
// Selection tokens are compared to a fresh catalog expansion for every write.
fn candidates(g: &Game, pc: &Pc) -> R<Vec<PathBuf>> {
    let Some(f) = g.files.first() else {
        return Ok(vec![]);
    };
    if !f.path.starts_with("{steamuserdata}/") {
        return f.copies(&pc.roots);
    }
    let Some(steam) = pc.steam_libraries.first() else {
        return f.copies(&pc.roots);
    };
    let mut paths = vec![];
    let users = steam.join("userdata");
    if !plain(&users) {
        return Ok(paths);
    }
    for entry in fs::read_dir(&users).map_err(err)?.flatten() {
        let user = entry.path();
        if !entry
            .file_name()
            .to_string_lossy()
            .parse::<u32>()
            .is_ok_and(|id| id > 0)
            || !plain(&user)
        {
            continue;
        }
        let mut roots = pc.roots.clone();
        roots.insert("steamuserdata", user);
        paths.extend(f.copies(&roots)?.into_iter().filter(|p| p.is_file()));
    }
    paths.sort();
    Ok(paths)
}
fn token(p: &Path) -> String {
    digest(p.to_string_lossy().as_bytes())
}
pub fn selected(g: &Game, pc: &Pc) -> R<Vec<PathBuf>> {
    let mut paths = candidates(g, pc)?;
    if let Some(id) = pc.library.choices.get(&g.slug) {
        paths.retain(|p| token(p) == *id && p.is_file());
        if paths.is_empty() {
            return Err("Selected file missing. Check Games → Library folders.".into());
        }
    }
    Ok(paths)
}

#[tauri::command]
pub async fn library(
    app: State<'_, App>,
    add: Option<String>,
    remove: Option<usize>,
    slug: Option<String>,
    choice: Option<String>,
) -> R<Value> {
    let _guard = app.lock.lock().map_err(err)?;
    let mut pc = probe(&app.dir)?;
    let cat = load(&app.dir)?;
    let changed = add.is_some() || remove.is_some() || slug.is_some();
    if let Some(s) = add {
        let p = PathBuf::from(s.trim().trim_matches('"'));
        if !on_a_drive(&p) || !local(&p) {
            return Err(
                "Paste an existing local folder path, not a drive root or shortcut.".into(),
            );
        }
        if pc.library.folders.len() >= 8 {
            return Err("Up to eight folders are supported.".into());
        }
        if !pc
            .library
            .folders
            .iter()
            .any(|f| f.as_os_str().eq_ignore_ascii_case(p.as_os_str()))
        {
            pc.library.folders.push(p);
        }
    }
    if let Some(i) = remove {
        if i >= pc.library.folders.len() {
            return Err("Folder list changed.".into());
        }
        pc.library.folders.remove(i);
    }
    if let Some(id) = slug {
        let game = cat
            .games
            .iter()
            .find(|g| g.slug == id)
            .ok_or("Unknown game")?;
        if let Some(t) = choice.filter(|s| !s.is_empty()) {
            if !candidates(game, &pc)?
                .iter()
                .any(|p| p.is_file() && token(p) == t)
            {
                return Err("Rescan to choose an existing file.".into());
            }
            pc.library.choices.insert(id, t);
        } else {
            pc.library.choices.remove(&id);
        }
    }
    if changed {
        save_library(&app.dir, &pc.library)?;
    }
    scan_folders(&mut pc, &cat);
    let games: Vec<_> = cat.games.iter().map(|g| describe(g, &pc)).collect();
    Ok(json!({"games": games, "folders": pc.library.folders}))
}

/// Where a game was found, and the settings files to choose from.
fn describe(g: &Game, pc: &Pc) -> Value {
    let paths: Vec<_> = candidates(g, pc)
        .unwrap_or_default()
        .iter()
        .filter(|p| p.is_file())
        .map(|p| json!({"id": token(p), "path": p}))
        .collect();
    json!({
        "name": g.name,
        "slug": g.slug,
        "paths": paths,
        "choice": pc.library.choices.get(&g.slug),
        "install": pc.install_location(g).map(|(folder, _)| folder),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn multiple_accounts_are_explicit_and_missing_selection_never_falls_back() {
        let cat = crate::bundled().unwrap();
        let g = cat.games.iter().find(|g| g.slug == "cs2").unwrap();
        let root = std::env::temp_dir().join(format!("atrium-users-{}", std::process::id()));
        let mut pc = Pc::default();
        pc.steam_libraries.push(root.clone());
        for id in ["101", "102", "other"] {
            let d = root.join(format!("userdata/{id}/730/local/cfg"));
            fs::create_dir_all(&d).unwrap();
            fs::write(d.join("cs2_video.txt"), "").unwrap();
        }
        let files = selected(g, &pc).unwrap();
        assert_eq!(files.len(), 2);
        pc.library.choices.insert(g.slug.clone(), token(&files[0]));
        assert_eq!(selected(g, &pc).unwrap(), [files[0].clone()]);
        fs::remove_file(&files[0]).unwrap();
        assert!(selected(g, &pc).is_err());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_damaged_library_never_stops_a_scan() {
        let dir = std::env::temp_dir().join(format!("atrium-library-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        assert!(read_library(&dir).unwrap().folders.is_empty(), "no file");
        let library = Library {
            folders: vec![dir.clone()],
            ..Library::default()
        };
        save_library(&dir, &library).unwrap();
        assert_eq!(read_library(&dir).unwrap().folders, [dir.clone()]);
        // What a power cut during a write leaves behind.
        for damaged in [&b""[..], &[0; 40], b"{\"folders\":[\"D:"] {
            fs::write(dir.join(FILE), damaged).unwrap();
            assert!(read_library(&dir).unwrap().folders.is_empty());
        }
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn only_folders_on_a_drive_letter_are_accepted() {
        assert!(on_a_drive(Path::new(r"D:\Games")));
        for elsewhere in [r"\\server\games", r"\\?\D:\Games", r"Games", r"\Games", ""] {
            assert!(!on_a_drive(Path::new(elsewhere)), "{elsewhere:?}");
        }
    }
}
