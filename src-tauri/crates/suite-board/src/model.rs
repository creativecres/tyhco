use serde::{Deserialize, Serialize};
use suite_core::ModuleKind;

fn default_true() -> bool {
    true
}

fn default_edge_style() -> String {
    "curve".to_string()
}

fn default_stroke_opacity() -> f64 {
    1.0
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum BoardNodeKind {
    Note,
    Task,
    FileLink,
    Metric,
    Group,
    Shape,
    Text,
    Image,
    Checklist,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChecklistItem {
    pub id: String,
    pub text: String,
    #[serde(default)]
    pub done: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoardNode {
    pub id: String,
    pub kind: BoardNodeKind,
    pub title: String,
    pub body: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub accent: String,
    #[serde(default)]
    pub linked_path: Option<String>,
    #[serde(default)]
    pub linked_module: Option<ModuleKind>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub checked: Option<bool>,
    #[serde(default)]
    pub shape_kind: Option<String>,
    #[serde(default)]
    pub bg_color: Option<String>,
    #[serde(default)]
    pub z_index: i32,
    #[serde(default)]
    pub locked: bool,
    #[serde(default)]
    pub checklist: Vec<ChecklistItem>,
    #[serde(default)]
    pub image_data_url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoardEdge {
    pub id: String,
    pub from: String,
    pub to: String,
    #[serde(default)]
    pub label: Option<String>,
    #[serde(default)]
    pub dashed: bool,
    #[serde(default = "default_edge_style")]
    pub style: String,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default = "default_true")]
    pub arrow: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoardStroke {
    pub id: String,
    pub color: String,
    pub width: f64,
    #[serde(default = "default_stroke_opacity")]
    pub opacity: f64,
    pub points: Vec<[f64; 2]>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoardViewport {
    pub x: f64,
    pub y: f64,
    pub zoom: f64,
}

impl Default for BoardViewport {
    fn default() -> Self {
        Self {
            x: 0.0,
            y: 0.0,
            zoom: 1.0,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoardDocument {
    pub schema_version: u32,
    pub title: String,
    pub viewport: BoardViewport,
    pub nodes: Vec<BoardNode>,
    pub edges: Vec<BoardEdge>,
    #[serde(default)]
    pub strokes: Vec<BoardStroke>,
}

impl BoardDocument {
    pub fn new_blank(title: impl Into<String>) -> Self {
        Self {
            schema_version: 2,
            title: title.into(),
            viewport: BoardViewport::default(),
            nodes: vec![
                BoardNode {
                    id: "mission-root".to_string(),
                    kind: BoardNodeKind::Note,
                    title: "Estación de Misión".to_string(),
                    body: "Tablero espacial local-first (.ccrboard.json). Vincula documentos de Yigüirro, hojas de Hormiga y presentaciones de Tucán.".to_string(),
                    x: 80.0,
                    y: 80.0,
                    w: 280.0,
                    h: 150.0,
                    accent: ModuleKind::Board.accent_hex().to_string(),
                    linked_path: None,
                    linked_module: None,
                    tags: vec!["misión".to_string()],
                    checked: None,
                    shape_kind: None,
                    bg_color: None,
                    z_index: 1,
                    locked: false,
                    checklist: Vec::new(),
                    image_data_url: None,
                },
            ],
            edges: Vec::new(),
            strokes: Vec::new(),
        }
    }
}
