//! New versions of Atrium and newer game settings, both from the project's own GitHub pages.
//! Nothing that arrives is trusted for where it came from: the signature made with the offline
//! ChamberTech key decides, and the installer has to match the size and hash that were signed.
use super::{catalog, err, fs, load, patch, unpack, Path, PathBuf, R};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    ffi::c_void,
    io::{Read, Write},
    os::windows::fs::OpenOptionsExt,
    process::Command,
    ptr::{null, null_mut},
    sync::Mutex,
};
use tauri::{ipc::Channel, AppHandle, Manager};
use windows_sys::Win32::{
    Foundation::GetLastError, Networking::WinHttp::*, Storage::FileSystem::FILE_SHARE_READ,
};

/// GitHub answers "latest" with the newest release that isn't marked as a pre-release.
const LATEST: &str = "/ChamberTechFPS/Atrium/releases/latest/download/";
const GAMES: &str = "/ChamberTechFPS/Atrium/main/";
const KIND: &str = "atrium-update-1";
const SIGNATURE: usize = 512;
const MANIFEST_LIMIT: u64 = 64 * 1024;
const INSTALLER_LIMIT: u64 = 200 * 1024 * 1024;
/// Held while an update downloads, so a second click doesn't start another one.
static UPDATING: Mutex<()> = Mutex::new(());

/// What the signed `atrium-update.json` of a release says.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Manifest {
    kind: String,
    version: String,
    size: u64,
    sha256: String,
    notes: Vec<String>,
}

#[derive(Serialize)]
pub struct Offer {
    version: String,
    size: u64,
    notes: Vec<String>,
}

#[derive(Serialize)]
pub struct Games {
    version: u64,
    updated: bool,
}

/// The newer version, or None when this is the newest one published.
#[tauri::command]
pub async fn check_update() -> R<Option<Offer>> {
    blocking(|| {
        Ok(newer()?.map(|manifest| Offer {
            version: manifest.version,
            size: manifest.size,
            notes: manifest.notes,
        }))
    })
    .await
}

/// Download, check and start the installer, then close. It opens the new version when it's done.
#[tauri::command]
pub async fn install_update(handle: AppHandle, progress: Channel<u64>) -> R<()> {
    blocking(move || {
        let _once = UPDATING
            .try_lock()
            .map_err(|_| "Atrium is already updating.")?;
        drop(idle()?);
        let app = handle.state::<super::App>();
        let manifest = newer()?.ok_or("You already have the newest version of Atrium.")?;
        let installer = download(&app.dir, &manifest, |received| {
            let _ = progress.send(received);
        })?;
        // From here on nothing may be half done when Atrium closes.
        let applying = app
            .lock
            .try_lock()
            .map_err(|_| "Atrium is still working. Try again when it finishes.")?;
        let others = idle()?;
        start(&installer, &manifest)?;
        // Whatever still asks for a change now waits until the process is gone.
        std::mem::forget((applying, others));
        handle.exit(0);
        Ok(())
    })
    .await
}

/// Fetch the published game settings and keep them when they are newer.
#[tauri::command]
pub async fn update_games(handle: AppHandle) -> R<Games> {
    blocking(move || {
        let app = handle.state::<super::App>();
        let raw = "raw.githubusercontent.com";
        let read = |name: &str, limit| {
            get(raw, &format!("{GAMES}{name}"), limit).map_err(|problem| {
                problem.describe("GitHub has no game settings for Atrium right now. Try again later.")
            })
        };
        let content = read("catalog.json", 2_000_000 - SIGNATURE as u64)?;
        let signature = read("catalog.json.sig", SIGNATURE as u64)?;
        if !catalog::verify_trusted(&content, &signature) {
            // The two files can be a few minutes apart right after they are published.
            return Err("The game settings on GitHub failed their signature check, so they weren't used. Try again in a few minutes.".into());
        }
        let pack = [signature, content].concat();
        let fetched = unpack(&pack).map_err(|_| {
            "The newest game settings need a newer version of Atrium. Update Atrium first."
        })?;
        let _guard = app.lock.lock().map_err(err)?;
        let current = load(&app.dir)?.version;
        if fetched.version <= current {
            return Ok(Games {
                version: current,
                updated: false,
            });
        }
        patch::write_atomic(&app.dir.join("catalog.pack"), &pack).map_err(err)?;
        Ok(Games {
            version: fetched.version,
            updated: true,
        })
    })
    .await
}

/// Remove the installer an earlier update left behind.
pub fn clean(dir: &Path) {
    let _ = fs::remove_dir_all(dir.join("updates"));
}

async fn blocking<T: Send + 'static>(work: impl FnOnce() -> R<T> + Send + 'static) -> R<T> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(err)?
}

type Idle = (
    std::sync::MutexGuard<'static, ()>,
    std::sync::MutexGuard<'static, ()>,
);
fn idle() -> R<Idle> {
    let recording = crate::benchmark::RECORDING
        .try_lock()
        .map_err(|_| "A benchmark is recording. Finish it, then update Atrium.")?;
    let programs = crate::apps::WORKING
        .try_lock()
        .map_err(|_| "Atrium is still adding or removing a program. Try again when it finishes.")?;
    Ok((recording, programs))
}

fn newer() -> R<Option<Manifest>> {
    let read = |name: &str, limit| match get("github.com", &format!("{LATEST}{name}"), limit) {
        Ok(bytes) => Ok(Some(bytes)),
        // Nothing is published yet, or a release is still being put together.
        Err(Problem::Missing) => Ok(None),
        Err(problem) => Err(problem.describe("")),
    };
    let Some(content) = read("atrium-update.json", MANIFEST_LIMIT)? else {
        return Ok(None);
    };
    let Some(signature) = read("atrium-update.json.sig", SIGNATURE as u64)? else {
        return Ok(None);
    };
    if !catalog::verify_trusted(&content, &signature) {
        return Err(
            "The update on GitHub isn't signed with a key this version trusts, so Atrium didn't use it. If this keeps happening, install the newest Atrium from its GitHub Releases page."
                .into(),
        );
    }
    offered(&content, env!("CARGO_PKG_VERSION"))
}

/// What a manifest with a good signature offers someone on version `current`.
fn offered(content: &[u8], current: &str) -> R<Option<Manifest>> {
    const UNREADABLE: &str =
        "This version of Atrium can't read the update. Download the newest one from GitHub.";
    // The same key signs game settings and profiles, so `kind` keeps those from passing as this.
    let manifest: Manifest = serde_json::from_slice(content).map_err(|_| UNREADABLE)?;
    let version = parse_version(&manifest.version).ok_or(UNREADABLE)?;
    let hash = manifest.sha256.as_bytes();
    if manifest.kind != KIND
        || manifest.size == 0
        || manifest.size > INSTALLER_LIMIT
        || hash.len() != 64
        || !hash.iter().all(|c| matches!(c, b'0'..=b'9' | b'a'..=b'f'))
    {
        return Err(UNREADABLE.into());
    }
    let current = parse_version(current).ok_or(UNREADABLE)?;
    Ok((version > current).then_some(manifest))
}

/// Exactly three plain numbers, so the text is also safe in an address and a file name.
fn parse_version(text: &str) -> Option<[u32; 3]> {
    let mut parts = text.split('.').map(|part| {
        let plain = part.bytes().all(|c| c.is_ascii_digit())
            && (part == "0" || !part.starts_with('0'))
            && part.len() <= 6;
        plain.then(|| part.parse().ok()).flatten()
    });
    let version = [parts.next()??, parts.next()??, parts.next()??];
    parts.next().is_none().then_some(version)
}

fn installer_name(version: &str) -> String {
    format!("Atrium_{version}_x64-setup.exe")
}

fn download(dir: &Path, manifest: &Manifest, mut report: impl FnMut(u64)) -> R<PathBuf> {
    let name = installer_name(&manifest.version);
    let address = format!(
        "/ChamberTechFPS/Atrium/releases/download/release-{}/{name}",
        manifest.version
    );
    let folder = dir.join("updates");
    clean(dir);
    fs::create_dir_all(&folder).map_err(err)?;
    let path = folder.join(name);
    let mut file = fs::File::create_new(&path).map_err(err)?;
    let mut received = 0;
    fetch("github.com", &address, manifest.size, &mut |bytes| {
        file.write_all(bytes)?;
        received += bytes.len() as u64;
        report(received);
        Ok(())
    })
    .map_err(|problem| {
        problem.describe("The installer for this update isn't on GitHub yet. Try again later.")
    })?;
    file.sync_all().map_err(err)?;
    Ok(path)
}

/// Check the installer and run it. Its file stays locked in between, so it can't be swapped.
fn start(path: &Path, manifest: &Manifest) -> R<()> {
    let _locked = verified(path, manifest)?;
    // Show progress without questions, replace this version and open the new one afterwards.
    Command::new(path)
        .args(["/P", "/UPDATE", "/R"])
        .spawn()
        .map_err(|_| "Windows didn't start the installer. A security app may have blocked it.")?;
    Ok(())
}

fn verified(path: &Path, manifest: &Manifest) -> R<fs::File> {
    let mut file = fs::OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ)
        .open(path)
        .map_err(err)?;
    let mut hash = Sha256::new();
    let mut size = 0;
    let mut buffer = vec![0; 1 << 16];
    loop {
        let read = file.read(&mut buffer).map_err(err)?;
        if read == 0 {
            break;
        }
        size += read as u64;
        hash.update(&buffer[..read]);
    }
    if size != manifest.size || format!("{:x}", hash.finalize()) != manifest.sha256 {
        return Err("The download doesn't match the signed update, so Atrium didn't run it. Try again later.".into());
    }
    Ok(file)
}

#[derive(Debug)]
enum Problem {
    /// The server answered 404.
    Missing,
    Status(u32),
    Offline,
    Insecure,
    TooLarge,
    Disk(std::io::Error),
}
impl Problem {
    fn describe(self, missing: &str) -> String {
        match self {
            Problem::Missing => missing.into(),
            Problem::Status(status) => {
                format!("GitHub answered with error {status}. Try again later.")
            }
            Problem::Offline => {
                "Atrium couldn't reach GitHub. Check your internet connection, then try again."
                    .into()
            }
            Problem::Insecure => "Windows couldn't make a secure connection to GitHub. Check the date and time on this PC, then try again.".into(),
            Problem::TooLarge => {
                "GitHub sent more than the signed update describes, so Atrium stopped the download."
                    .into()
            }
            Problem::Disk(error) => err(error),
        }
    }
}

/// A WinHTTP handle that closes itself.
struct Handle(*mut c_void);
impl Handle {
    fn new(handle: *mut c_void) -> Result<Self, Problem> {
        if handle.is_null() {
            return Err(failure());
        }
        Ok(Self(handle))
    }
}
impl Drop for Handle {
    fn drop(&mut self) {
        unsafe {
            WinHttpCloseHandle(self.0);
        }
    }
}
fn failure() -> Problem {
    match unsafe { GetLastError() } {
        ERROR_WINHTTP_SECURE_FAILURE => Problem::Insecure,
        _ => Problem::Offline,
    }
}
fn check(succeeded: i32) -> Result<(), Problem> {
    match succeeded {
        0 => Err(failure()),
        _ => Ok(()),
    }
}

fn get(host: &str, path: &str, limit: u64) -> Result<Vec<u8>, Problem> {
    let mut body = Vec::new();
    fetch(host, path, limit, &mut |bytes| {
        body.extend_from_slice(bytes);
        Ok(())
    })?;
    Ok(body)
}

/// Read one HTTPS address with Windows' own client, which also knows the PC's proxy. It follows
/// redirects, but never to an address without encryption. Atrium sends its name and nothing else.
fn fetch(
    host: &str,
    path: &str,
    limit: u64,
    store: &mut dyn FnMut(&[u8]) -> std::io::Result<()>,
) -> Result<(), Problem> {
    let wide = |text: &str| text.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
    let (agent, host, path, verb) = (wide("Atrium"), wide(host), wide(path), wide("GET"));
    unsafe {
        let session = Handle::new(WinHttpOpen(
            agent.as_ptr(),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            null(),
            null(),
            0,
        ))?;
        check(WinHttpSetTimeouts(
            session.0, 10_000, 10_000, 20_000, 30_000,
        ))?;
        let connection = Handle::new(WinHttpConnect(
            session.0,
            host.as_ptr(),
            INTERNET_DEFAULT_HTTPS_PORT,
            0,
        ))?;
        let request = Handle::new(WinHttpOpenRequest(
            connection.0,
            verb.as_ptr(),
            path.as_ptr(),
            null(),
            null(),
            null(),
            WINHTTP_FLAG_SECURE,
        ))?;
        let policy = WINHTTP_OPTION_REDIRECT_POLICY_DISALLOW_HTTPS_TO_HTTP;
        check(WinHttpSetOption(
            request.0,
            WINHTTP_OPTION_REDIRECT_POLICY,
            (&raw const policy).cast(),
            size_of_val(&policy) as u32,
        ))?;
        check(WinHttpSendRequest(request.0, null(), 0, null(), 0, 0, 0))?;
        check(WinHttpReceiveResponse(request.0, null_mut()))?;
        let (mut status, mut size) = (0u32, 4u32);
        check(WinHttpQueryHeaders(
            request.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            null(),
            (&raw mut status).cast(),
            &mut size,
            null_mut(),
        ))?;
        match status {
            200 => {}
            404 => return Err(Problem::Missing),
            _ => return Err(Problem::Status(status)),
        }
        let mut buffer = vec![0u8; 1 << 16];
        let mut total = 0;
        loop {
            let mut read = 0;
            check(WinHttpReadData(
                request.0,
                buffer.as_mut_ptr().cast(),
                buffer.len() as u32,
                &mut read,
            ))?;
            if read == 0 {
                return Ok(());
            }
            total += u64::from(read);
            if total > limit {
                return Err(Problem::TooLarge);
            }
            store(&buffer[..read as usize]).map_err(Problem::Disk)?;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn manifest(version: &str, kind: &str, sha256: &str) -> Vec<u8> {
        serde_json::to_vec(&serde_json::json!({
            "kind": kind, "version": version, "size": 5, "sha256": sha256, "notes": ["A change."],
        }))
        .unwrap()
    }
    const HASH: &str = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824";

    #[test]
    fn only_a_newer_version_is_offered() {
        for (version, newer) in [
            ("0.1.0", false),
            ("0.0.9", false),
            ("0.1.1", true),
            ("0.10.0", true),
            ("1.0.0", true),
        ] {
            let offer = offered(&manifest(version, KIND, HASH), "0.1.0").unwrap();
            assert_eq!(offer.is_some(), newer, "{version}");
        }
    }

    #[test]
    fn a_strange_manifest_is_refused_even_when_signed() {
        for version in [
            "0.1",
            "0.1.1.1",
            "v0.1.1",
            "0.1.1-beta",
            "0.01.1",
            "../1.1.1",
            "",
            "0.1.+2",
        ] {
            assert!(
                offered(&manifest(version, KIND, HASH), "0.1.0").is_err(),
                "{version}"
            );
        }
        assert!(offered(
            &manifest("0.2.0", "atrium-recommendation-v1", HASH),
            "0.1.0"
        )
        .is_err());
        assert!(offered(&manifest("0.2.0", KIND, "2CF2"), "0.1.0").is_err());
        assert!(offered(include_bytes!("../../catalog.json"), "0.1.0").is_err());
        let mut extra: serde_json::Value =
            serde_json::from_slice(&manifest("0.2.0", KIND, HASH)).unwrap();
        extra["file"] = "calc.exe".into();
        assert!(offered(&serde_json::to_vec(&extra).unwrap(), "0.1.0").is_err());
    }

    #[test]
    fn the_installer_has_to_match_and_stays_locked() {
        let dir = std::env::temp_dir().join(format!("atrium-update-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join(installer_name("0.2.0"));
        let signed = offered(&manifest("0.2.0", KIND, HASH), "0.1.0")
            .unwrap()
            .unwrap();
        fs::write(&path, "hello").unwrap();
        let locked = verified(&path, &signed).unwrap();
        assert!(fs::write(&path, "other").is_err());
        assert!(fs::remove_file(&path).is_err());
        drop(locked);
        for wrong in ["hellO", "hello!", ""] {
            fs::write(&path, wrong).unwrap();
            assert!(verified(&path, &signed).is_err(), "{wrong}");
        }
        // Windows has to be able to start a program while its file is locked like that.
        fs::copy(r"C:\Windows\System32\hostname.exe", &path).unwrap();
        let program = fs::read(&path).unwrap();
        let signed = Manifest {
            size: program.len() as u64,
            sha256: crate::digest(&program),
            ..signed
        };
        let locked = verified(&path, &signed).unwrap();
        assert!(Command::new(&path).output().unwrap().status.success());
        drop(locked);
        fs::remove_dir_all(&dir).unwrap();
    }

    /// Reads GitHub and writes nothing.
    #[test]
    #[ignore = "needs the internet"]
    fn probe() {
        println!("update: {:?}", newer().map(|m| m.map(|m| m.version)));
        let raw = "raw.githubusercontent.com";
        let content = get(raw, &format!("{GAMES}catalog.json"), 2_000_000).unwrap();
        let signature = get(raw, &format!("{GAMES}catalog.json.sig"), 512).unwrap();
        assert!(catalog::verify_trusted(&content, &signature));
        assert!(matches!(
            get(raw, &format!("{GAMES}catalog.json"), 10),
            Err(Problem::TooLarge)
        ));
        assert!(matches!(
            get(raw, &format!("{GAMES}missing"), 10),
            Err(Problem::Missing)
        ));
        assert!(matches!(
            get("atrium.invalid", "/", 10),
            Err(Problem::Offline)
        ));
        println!("bundled catalog {}", crate::bundled().unwrap().version);
    }

    /// A release asset arrives through GitHub's redirect. PresentMon is one Atrium already uses.
    #[test]
    #[ignore = "needs the internet"]
    fn release_assets_arrive_whole() {
        let path = "/GameTechDev/PresentMon/releases/download/v2.6.1/PresentMon-2.6.1-x64.exe";
        let bytes = get("github.com", path, INSTALLER_LIMIT).unwrap();
        assert_eq!(super::super::digest(&bytes), crate::benchmark::TOOL_HASH);
    }
}
