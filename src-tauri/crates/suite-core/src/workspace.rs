use crate::error::SuiteResult;
use crate::types::ModuleKind;
use chrono::Utc;
use directories::ProjectDirs;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

const MAX_RECENTS: usize = 30;

/// Entry stored in the local-first recent files index (`recent.json`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RecentEntry {
    pub path: String,
    pub title: String,
    pub module: ModuleKind,
    pub opened_at: String,
}

/// Local-first recent documents store without any network sync.
#[derive(Debug, Clone)]
pub struct RecentStore {
    storage_path: Option<PathBuf>,
    entries: Vec<RecentEntry>,
}

impl RecentStore {
    pub fn load_default() -> Self {
        let storage_path = ProjectDirs::from("es", "creativecr", "workspace")
            .map(|dirs| dirs.data_local_dir().join("recent.json"));
        Self::load_from(storage_path)
    }

    pub fn load_from(storage_path: Option<PathBuf>) -> Self {
        let entries = storage_path
            .as_deref()
            .and_then(|p| fs::read_to_string(p).ok())
            .and_then(|raw| serde_json::from_str::<Vec<RecentEntry>>(&raw).ok())
            .unwrap_or_default();
        Self {
            storage_path,
            entries,
        }
    }

    pub fn entries(&self) -> &[RecentEntry] {
        &self.entries
    }

    pub fn record(&mut self, path: &Path, title: &str, module: ModuleKind) -> SuiteResult<()> {
        let norm = path.to_string_lossy().to_string();
        self.entries.retain(|e| e.path != norm);
        self.entries.insert(
            0,
            RecentEntry {
                path: norm,
                title: title.to_string(),
                module,
                opened_at: Utc::now().to_rfc3339(),
            },
        );
        self.entries.truncate(MAX_RECENTS);
        self.persist()
    }

    pub fn persist(&self) -> SuiteResult<()> {
        let Some(path) = self.storage_path.as_deref() else {
            return Ok(());
        };
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let raw = serde_json::to_string_pretty(&self.entries)?;
        fs::write(path, raw)?;
        Ok(())
    }
}
