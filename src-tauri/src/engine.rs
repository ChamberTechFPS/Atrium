use crate::{
    catalog::{Format, Setting},
    patch,
};
pub fn get(format: Format, text: &str, s: &Setting) -> Option<String> {
    match format {
        Format::Ini => patch::ini_get(text, s.section.as_deref().unwrap_or_default(), &s.key),
        Format::Kv => patch::kv_get(text, &s.key),
        Format::Cod => patch::cod_get(text, &s.key),
        Format::Convar => patch::convar_get(text, &s.key),
        Format::Spaced => patch::spaced_get(text, &s.key),
        Format::Json => patch::json_get(text, &s.key),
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
