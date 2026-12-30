//! A corner of HKLM that every account can read and only administrators can write. The elevated
//! helper keeps machine-wide originals here and leaves word of why it refused a change.
use super::{Refusals, State};
use crate::{err, R};
use std::io;
use windows_sys::Win32::System::Registry::{RegFlushKey, HKEY};
use winreg::{enums::*, RegKey};

const ATRIUM: &str = r"SOFTWARE\Atrium";
const RECOVERY: &str = r"SOFTWARE\Atrium\Recovery";
/// Cleared by Windows at shutdown. It explains a result and never decides one: the app reads
/// every setting again itself.
const REFUSED: &str = r"SOFTWARE\Atrium\Refused";

pub struct Vault(RegKey);

impl Vault {
    pub fn open() -> Self {
        Self(RegKey::predef(HKEY_LOCAL_MACHINE))
    }

    /// Save what a setting held and what is about to replace it, and prove it can be read back.
    pub fn save(&self, hash: &str, before: &State, after: &State) -> R<()> {
        let saved = || -> R<bool> {
            let (key, _) = self
                .0
                .create_subkey_with_flags(RECOVERY, KEY_SET_VALUE | KEY_QUERY_VALUE)
                .map_err(err)?;
            for (name, state) in [(written_name(hash), after), (hash.into(), before)] {
                let json = serde_json::to_string(state).map_err(err)?;
                key.set_value(name, &json).map_err(err)?;
            }
            // Windows saves this hive and the one with the setting apart, and in its own time. A
            // power cut could otherwise keep the change and lose its backup.
            flush(&key)?;
            Ok(self.original(hash)? == *before)
        };
        if saved() == Ok(true) {
            Ok(())
        } else {
            Err("Atrium couldn't save a protected backup, so it left this setting alone.".into())
        }
    }

    pub fn original(&self, hash: &str) -> R<State> {
        self.state(hash)
            .ok_or_else(|| "The protected backup of this setting is missing.".into())
    }

    /// What Atrium wrote over this original. Versions before 0.8 didn't save it.
    pub fn written(&self, hash: &str) -> Option<State> {
        self.state(&written_name(hash))
    }

    /// Every saved original with its fingerprint.
    pub fn originals(&self) -> Vec<(String, State)> {
        let Ok(key) = self.0.open_subkey_with_flags(RECOVERY, KEY_QUERY_VALUE) else {
            return vec![];
        };
        key.enum_values()
            .flatten()
            .filter(|(name, _)| name.len() == 64)
            .filter_map(|(hash, _)| self.state(&hash).map(|state| (hash, state)))
            .collect()
    }

    fn state(&self, name: &str) -> Option<State> {
        let key = self
            .0
            .open_subkey_with_flags(RECOVERY, KEY_QUERY_VALUE)
            .ok()?;
        serde_json::from_str(&key.get_value::<String, _>(name).ok()?).ok()
    }

    /// Replace the last run's reasons with this one's, signed with the helper's process ID.
    pub fn refuse(&self, helper: u32, refusals: &Refusals) -> io::Result<()> {
        let _ = self.0.delete_subkey_all(REFUSED);
        // The parent must be permanent, or Windows refuses to keep backups next to this key.
        self.0
            .create_subkey_with_flags(ATRIUM, KEY_CREATE_SUB_KEY)?;
        let (key, _) =
            self.0
                .create_subkey_with_options_flags(REFUSED, REG_OPTION_VOLATILE, KEY_SET_VALUE)?;
        for (id, why) in refusals {
            key.set_value(id, why)?;
        }
        key.set_value("", &helper)
    }

    /// The reasons this helper left. Empty when it left none, or when they are another run's.
    pub fn refusals(&self, helper: u32) -> Refusals {
        let Ok(key) = self.0.open_subkey_with_flags(REFUSED, KEY_QUERY_VALUE) else {
            return Refusals::new();
        };
        if key.get_value::<u32, _>("").ok() != Some(helper) {
            return Refusals::new();
        }
        key.enum_values()
            .flatten()
            .filter(|(id, _)| !id.is_empty())
            .filter_map(|(id, _)| key.get_value(&id).ok().map(|why| (id, why)))
            .collect()
    }
}

/// Wait until everything written to this key is on the disk.
fn flush(key: &RegKey) -> R<()> {
    // SAFETY: the key stays open for the whole call.
    match unsafe { RegFlushKey(key.raw_handle() as HKEY) } {
        0 => Ok(()),
        code => Err(err(io::Error::from_raw_os_error(code as i32))),
    }
}

fn written_name(hash: &str) -> String {
    format!("{hash}.written")
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;
    use std::path::{Path, PathBuf};

    /// A vault in a private registry file, so tests never touch this PC's registry.
    pub struct TestVault {
        pub vault: Vault,
        file: PathBuf,
    }
    impl TestVault {
        pub fn new(name: &str) -> Self {
            let file = std::env::temp_dir()
                .join(format!("atrium-vault-{name}-{}.hiv", std::process::id()));
            Self::remove(&file);
            let vault = Vault(RegKey::load_app_key(&file, true).unwrap());
            Self { vault, file }
        }
        fn remove(file: &Path) {
            for suffix in ["", ".LOG1", ".LOG2"] {
                let mut path = file.as_os_str().to_owned();
                path.push(suffix);
                let _ = std::fs::remove_file(path);
            }
        }
    }
    impl Drop for TestVault {
        fn drop(&mut self) {
            self.vault = Vault(RegKey::predef(HKEY_LOCAL_MACHINE));
            Self::remove(&self.file);
        }
    }

    #[test]
    fn originals_round_trip_and_older_ones_still_read() {
        let test = TestVault::new("originals");
        let vault = &test.vault;
        let hash = "b".repeat(64);
        assert!(vault.original(&hash).is_err());
        assert!(vault.originals().is_empty());
        vault.save(&hash, &None, &Some("4".into())).unwrap();
        assert_eq!(vault.original(&hash), Ok(None));
        assert_eq!(vault.written(&hash), Some(Some("4".into())));
        // Versions before 0.8 saved only the original.
        let bare = "a".repeat(64);
        let (key, _) = vault.0.create_subkey(RECOVERY).unwrap();
        key.set_value(&bare, &r#""2""#).unwrap();
        assert_eq!(vault.original(&bare), Ok(Some("2".into())));
        assert_eq!(vault.written(&bare), None);
        // Listed in the order they were saved, whatever their names.
        assert_eq!(
            vault.originals(),
            [(hash, None), (bare, Some("2".to_string()))]
        );
    }

    #[test]
    fn reasons_only_count_for_the_run_that_left_them() {
        let test = TestVault::new("reasons");
        let vault = &test.vault;
        assert!(vault.refusals(7).is_empty());
        let first = Refusals::from([("gpu-scheduling".into(), "Windows denied access.".into())]);
        vault.refuse(7, &first).unwrap();
        assert_eq!(vault.refusals(7), first);
        assert!(vault.refusals(8).is_empty(), "another run's reasons");
        let second = Refusals::from([("tcp-auto".into(), "Refused.".into())]);
        vault.refuse(8, &second).unwrap();
        assert_eq!(
            vault.refusals(8),
            second,
            "the first run's reasons are gone"
        );
        // Reasons don't outlive a restart. Backups next to them have to.
        vault.save(&"c".repeat(64), &None, &None).unwrap();
    }
}
