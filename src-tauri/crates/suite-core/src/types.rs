use serde::{Deserialize, Serialize};
use std::path::Path;

/// Supported office and workspace modules in CreativeCR Workspace.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ModuleKind {
    Yiguirro,
    Hormiga,
    Tucan,
    Board,
}

impl ModuleKind {
    /// Official retrofuturist hardware accent hex color.
    pub const fn accent_hex(self) -> &'static str {
        match self {
            Self::Yiguirro => "#00A8FF",
            Self::Hormiga => "#00E599",
            Self::Tucan => "#FFB000",
            Self::Board => "#FF5A36",
        }
    }

    pub const fn display_name(self) -> &'static str {
        match self {
            Self::Yiguirro => "Yigüirro",
            Self::Hormiga => "Hormiga",
            Self::Tucan => "Tucán",
            Self::Board => "Tablero de Misión",
        }
    }

    pub const fn default_ext(self) -> &'static str {
        match self {
            Self::Yiguirro => "docx",
            Self::Hormiga => "xlsx",
            Self::Tucan => "pptx",
            Self::Board => "ccrboard.json",
        }
    }

    /// Infer module kind from a local file path extension.
    pub fn from_path(path: &Path) -> Option<Self> {
        let lower = path.to_string_lossy().to_ascii_lowercase();
        if lower.ends_with(".ccrboard.json") {
            return Some(Self::Board);
        }
        let ext = path.extension()?.to_str()?.to_ascii_lowercase();
        match ext.as_str() {
            "docx" | "docm" | "dotx" | "dotm" | "doc" | "dot" | "odt" | "ott" | "fodt" | "rtf"
            | "md" | "markdown" | "txt" | "html" | "htm" | "tex" | "latex" => Some(Self::Yiguirro),
            "xlsx" | "xls" | "xlsb" | "ods" | "csv" | "tsv" | "sylk" | "scjson" => {
                Some(Self::Hormiga)
            }
            "pptx" | "potx" | "ppsx" | "ppt" | "pot" | "pps" | "deckcraft" => Some(Self::Tucan),
            _ => None,
        }
    }
}

/// Summary metadata for any open document/session channel.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub id: String,
    pub module: ModuleKind,
    pub title: String,
    pub path: Option<String>,
    pub dirty: bool,
    pub revision: u64,
    pub accent: String,
    pub can_undo: bool,
    pub can_redo: bool,
}

/// Unified command descriptor exposed to the `cmdk` command palette.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandDescriptor {
    pub id: String,
    pub label: String,
    pub category: String,
    pub shortcut: Option<String>,
    pub mutates: bool,
}

/// Rasterized PNG frame returned by Yigüirro and Tucán engines.
#[derive(Debug, Clone)]
pub struct RenderedFrame {
    pub width: u32,
    pub height: u32,
    pub png_bytes: Vec<u8>,
}
