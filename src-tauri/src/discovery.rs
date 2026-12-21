//! Custom library roots are detection hints only. They never become config roots.
use super::{
    digest, err, fs, json, load, App, Catalog, Deserialize, Game, Path, PathBuf, Pc, Serialize,
    State, Value, R,
};
use std::collections::{BTreeMap, VecDeque};

#[derive(Debug, Default, Deserialize, Serialize)]
pub struct Library {
    folders: Vec<PathBuf>,
    choices: BTreeMap<String, String>,
}

const FILE: &str = "library.json";

pub fn probe(dir: &Path) -> R<Pc> {
    let mut pc = Pc::probe();
    match fs::read(dir.join(FILE)) {
        Ok(data) => pc.library = serde_json::from_slice(&data).map_err(err)?,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => return Err(err(e)),
    }
    Ok(pc)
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
                path.components()
                    .all(|c| matches!(c, std::path::Component::Normal(_)))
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
        if !matches!(p.components().next(),Some(std::path::Component::Prefix(pre)) if matches!(pre.kind(),std::path::Prefix::Disk(_)))
            || !local(&p)
        {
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
        let temp = app.dir.join("library.pending");
        fs::write(&temp, serde_json::to_vec(&pc.library).map_err(err)?).map_err(err)?;
        fs::rename(temp, app.dir.join(FILE)).map_err(err)?;
    }
    scan_folders(&mut pc, &cat);
    let games:Vec<_>=cat.games.iter().map(|g|{
        let paths:Vec<_>=candidates(g,&pc).unwrap_or_default().iter().filter(|p|p.is_file()).map(|p|json!({"id":token(p),"path":p})).collect();
        json!({"name":g.name,"slug":g.slug,"paths":paths,"choice":pc.library.choices.get(&g.slug),"install":pc.install_location(g).map(|x|x.0)})
    }).collect();
    Ok(json!({"games":games,"folders":pc.library.folders}))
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
        assert!(crate::target(g, &pc).is_err());
        pc.library.choices.insert(g.slug.clone(), token(&files[0]));
        assert_eq!(crate::target(g, &pc).unwrap().1, files[0]);
        fs::remove_file(&files[0]).unwrap();
        assert!(crate::target(g, &pc).is_err());
        fs::remove_dir_all(root).unwrap();
    }
}
