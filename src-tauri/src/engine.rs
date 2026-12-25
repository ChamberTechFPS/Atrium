//! Edits a game's settings text one value at a time, whatever the file format.
use crate::{catalog::Format, history::KeyEdit, patch};

pub fn get(format: Format, text: &str, section: Option<&str>, key: &str) -> Option<String> {
    match format {
        Format::Ini => patch::ini_get(text, section.unwrap_or_default(), key),
        Format::Kv => patch::kv_get(text, key),
        Format::Cod => patch::cod_get(text, key),
        Format::Convar => patch::convar_get(text, key),
        Format::Spaced => patch::spaced_get(text, key),
        Format::Json => patch::json_get(text, key),
    }
}

pub fn set(
    format: Format,
    text: &str,
    section: Option<&str>,
    key: &str,
    value: &str,
) -> Result<String, String> {
    match format {
        Format::Ini => Ok(patch::ini_set(
            text,
            section.unwrap_or_default(),
            key,
            value,
        )),
        Format::Kv => patch::kv_set(text, key, value),
        Format::Cod => patch::cod_set(text, key, value),
        Format::Convar => Ok(patch::convar_set(text, key, value)),
        Format::Spaced => Ok(patch::spaced_set(text, key, value)),
        Format::Json => patch::json_set(text, key, value),
    }
}

fn remove(format: Format, text: &str, section: Option<&str>, key: &str) -> String {
    match format {
        Format::Ini => patch::ini_remove(text, section.unwrap_or_default(), key),
        Format::Kv => patch::kv_remove(text, key),
        Format::Cod => patch::cod_remove(text, key),
        Format::Convar => patch::convar_remove(text, key),
        Format::Spaced => patch::spaced_remove(text, key),
        Format::Json => patch::json_remove(text, key),
    }
}

/// Put back every value that is still the one Atrium wrote. Returns the new text and the edits
/// that were left alone because the player or the game changed them since.
pub fn undo<'e>(
    format: Format,
    text: &str,
    edits: &'e [KeyEdit],
) -> Result<(String, Vec<&'e KeyEdit>), String> {
    let mut text = text.to_owned();
    let mut kept = vec![];
    for edit in edits {
        let section = edit.section.as_deref();
        let now = get(format, &text, section, &edit.key);
        if same(now.as_deref(), edit.before.as_deref()) {
            continue;
        }
        if !same(now.as_deref(), Some(&edit.after)) {
            kept.push(edit);
            continue;
        }
        text = match &edit.before {
            Some(old) => set(format, &text, section, &edit.key, old)?,
            None => remove(format, &text, section, &edit.key),
        };
    }
    Ok((text, kept))
}

/// Make the same edits to `text` again. None when it doesn't hold the values they replaced.
pub fn replay(format: Format, text: &str, edits: &[KeyEdit]) -> Option<String> {
    edits.iter().try_fold(text.to_owned(), |text, edit| {
        let section = edit.section.as_deref();
        if get(format, &text, section, &edit.key) != edit.before {
            return None;
        }
        set(format, &text, section, &edit.key, &edit.after).ok()
    })
}

/// Games reformat values when they save, so `165` and `165.000000` count as the same.
fn same(a: Option<&str>, b: Option<&str>) -> bool {
    match (a, b) {
        (Some(a), Some(b)) => patch::same_value(a, b),
        (a, b) => a == b,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn edit(section: Option<&str>, key: &str, before: Option<&str>, after: &str) -> KeyEdit {
        KeyEdit {
            section: section.map(String::from),
            key: key.into(),
            before: before.map(String::from),
            after: after.into(),
        }
    }

    // One file per format, with an unrelated line that has to survive.
    const FILES: [(Format, Option<&str>, &str, &str, &str); 6] = [
        (
            Format::Ini,
            Some("Video"),
            "Shadows",
            "3",
            "[Video]\r\nShadows=3\r\nFov=90\r\n",
        ),
        (
            Format::Kv,
            None,
            "shadows",
            "3",
            "\"video\"\n{\n\t\"shadows\"\t\t\"3\"\n\t\"fov\"\t\t\"90\"\n}\n",
        ),
        (
            Format::Cod,
            None,
            "Shadows@0",
            "3",
            "Shadows@0;1;2 = 3 // 0 to 3\nFov@0;3;4 = 90\n",
        ),
        (
            Format::Convar,
            None,
            "shadows",
            "3",
            "shadows \"3\"\nfov \"90\"\n",
        ),
        (Format::Spaced, None, "Shadows", "3", "Shadows 3\nFov 90\n"),
        (
            Format::Json,
            None,
            "Video.Shadows",
            "3",
            "{\n  \"Video\": {\n    \"Shadows\": 3,\n    \"Fov\": 90\n  }\n}",
        ),
    ];

    #[test]
    fn every_format_puts_a_value_back_and_keeps_newer_edits() {
        for (format, section, key, old, original) in FILES {
            let edits = [edit(section, key, Some(old), "0")];
            let written = replay(format, original, &edits).unwrap();
            assert_ne!(written, original);
            // The player changed another setting in the game.
            let played = written.replace("90", "105");
            let (text, kept) = undo(format, &played, &edits).unwrap();
            assert_eq!(text, original.replace("90", "105"), "{format:?}");
            assert!(kept.is_empty());
            // The player changed the same setting, so their choice stays.
            let theirs = set(format, &written, section, key, "2").unwrap();
            let (text, kept) = undo(format, &theirs, &edits).unwrap();
            assert_eq!(text, theirs, "{format:?}");
            assert_eq!(kept.len(), 1);
        }
    }

    #[test]
    fn a_value_the_file_did_not_have_is_removed_again() {
        for (format, section, key, _, original) in FILES {
            // Call of Duty's line ids come from the game, so Atrium never adds a line there.
            if format == Format::Cod {
                continue;
            }
            let added = key.replace("hadows", "harpness");
            let edits = [edit(section, &added, None, "7")];
            let written = replay(format, original, &edits).unwrap();
            assert_eq!(
                get(format, &written, section, &added).as_deref(),
                Some("7"),
                "{format:?}"
            );
            let (text, kept) = undo(format, &written, &edits).unwrap();
            assert_eq!(text, original, "{format:?}");
            assert!(kept.is_empty());
        }
    }

    #[test]
    fn reformatted_and_already_restored_values_are_recognized() {
        let limit = [edit(
            Some("A"),
            "FrameRateLimit",
            Some("0.000000"),
            "240.000000",
        )];
        let undone = |text: &str| undo(Format::Ini, text, &limit).unwrap();
        // The game saved its own spelling of the same number.
        let (text, kept) = undone("[A]\nFrameRateLimit=240\n");
        assert_eq!(text, "[A]\nFrameRateLimit=0.000000\n");
        assert!(kept.is_empty());
        // Undoing twice changes nothing and keeps nothing back.
        let (text, kept) = undone("[A]\nFrameRateLimit=0\n");
        assert_eq!(text, "[A]\nFrameRateLimit=0\n");
        assert!(kept.is_empty());
        // The game dropped the line. Its choice stands.
        let (text, kept) = undone("[A]\nFov=90\n");
        assert_eq!(text, "[A]\nFov=90\n");
        assert_eq!(kept.len(), 1);
    }

    #[test]
    fn replay_needs_the_values_it_replaced() {
        let edits = [edit(Some("A"), "x", Some("3"), "0")];
        assert_eq!(
            replay(Format::Ini, "[A]\nx=3\n", &edits).as_deref(),
            Some("[A]\nx=0\n")
        );
        assert_eq!(replay(Format::Ini, "[A]\nx=5\n", &edits), None);
        assert_eq!(replay(Format::Ini, "[A]\n", &edits), None);
    }
}
