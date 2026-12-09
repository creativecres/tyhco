use chrono::Utc;
use directories::ProjectDirs;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutosaveMeta {
    pub key: String,
    pub path: String,
    pub updated_at: String,
    pub bytes: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutosaveDraftSummary {
    pub key: String,
    pub session_id: String,
    pub module: String,
    pub title: String,
    pub updated_at: String,
    pub content_format: String,
}

fn autosave_dir() -> Result<PathBuf, String> {
    let base = ProjectDirs::from("es", "CreativeCR", "Tyhco")
        .map(|d| d.data_local_dir().join("autosave"))
        .unwrap_or_else(|| std::env::temp_dir().join("tyhco-autosave"));
    fs::create_dir_all(&base)
        .map_err(|e| format!("No se pudo crear el directorio de autoguardado: {e}"))?;
    Ok(base)
}

fn sanitize_key(raw: &str) -> Result<String, String> {
    let cleaned: String = raw
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches('_');
    if trimmed.is_empty() {
        return Err("Clave de autoguardado inválida".to_string());
    }
    Ok(trimmed.chars().take(96).collect())
}

pub fn write_draft(key: &str, payload_json: &str) -> Result<AutosaveMeta, String> {
    let safe = sanitize_key(key)?;
    let dir = autosave_dir()?;
    let target = dir.join(format!("{safe}.json"));
    let tmp = dir.join(format!("{safe}.tmp"));

    fs::write(&tmp, payload_json.as_bytes())
        .map_err(|e| format!("No se pudo escribir el borrador temporal: {e}"))?;
    if target.exists() {
        let _ = fs::remove_file(&target);
    }
    fs::rename(&tmp, &target).map_err(|e| format!("No se pudo finalizar el autoguardado: {e}"))?;

    Ok(AutosaveMeta {
        key: safe,
        path: target.to_string_lossy().to_string(),
        updated_at: Utc::now().to_rfc3339(),
        bytes: payload_json.len(),
    })
}

pub fn read_draft(key: &str) -> Result<Option<String>, String> {
    let safe = sanitize_key(key)?;
    let target = autosave_dir()?.join(format!("{safe}.json"));
    if !target.is_file() {
        return Ok(None);
    }
    let content = fs::read_to_string(&target)
        .map_err(|e| format!("No se pudo leer el borrador autoguardado: {e}"))?;
    Ok(Some(content))
}

pub fn list_drafts() -> Result<Vec<AutosaveDraftSummary>, String> {
    let dir = autosave_dir()?;
    let entries = fs::read_dir(&dir)
        .map_err(|e| format!("No se pudo listar borradores de autoguardado: {e}"))?;

    let mut drafts = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let Ok(raw) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) else {
            continue;
        };
        let key = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("draft")
            .to_string();
        drafts.push(AutosaveDraftSummary {
            key: val
                .get("key")
                .and_then(|v| v.as_str())
                .unwrap_or(&key)
                .to_string(),
            session_id: val
                .get("sessionId")
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .to_string(),
            module: val
                .get("module")
                .and_then(|v| v.as_str())
                .unwrap_or("yiguirro")
                .to_string(),
            title: val
                .get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("Sin título")
                .to_string(),
            updated_at: val
                .get("updatedAt")
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .to_string(),
            content_format: val
                .get("contentFormat")
                .and_then(|v| v.as_str())
                .unwrap_or("markdown")
                .to_string(),
        });
    }

    drafts.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(drafts)
}

pub fn delete_draft(key: &str) -> Result<(), String> {
    let safe = sanitize_key(key)?;
    let target = autosave_dir()?.join(format!("{safe}.json"));
    if target.is_file() {
        fs::remove_file(&target)
            .map_err(|e| format!("No se pudo eliminar el borrador autoguardado: {e}"))?;
    }
    Ok(())
}
