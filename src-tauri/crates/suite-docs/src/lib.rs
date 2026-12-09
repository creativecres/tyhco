#![forbid(unsafe_code)]

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::path::Path;
use suite_core::{
    CommandDescriptor, ModuleKind, RenderedFrame, SessionSummary, SuiteError, SuiteResult,
};
use wordcraft_engine::doc::Block;
use wordcraft_engine::render::{RenderOptions, render_page};
use wordcraft_engine::{Region, Session, blank_document, io};

/// Paragraph or table block summary for Yigüirro's hybrid quick-edit mode.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocBlockDto {
    pub index: usize,
    pub kind: String,
    pub text: String,
    pub style: Option<String>,
    pub rows: Option<usize>,
    pub cols: Option<usize>,
}

/// Inspection payload returned to the Yigüirro editor and MCP tools.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocsInspectDto {
    pub title: String,
    pub page_count: usize,
    pub word_count: usize,
    pub revision: u64,
    pub dirty: bool,
    pub can_undo: bool,
    pub can_redo: bool,
    pub zoom: f32,
    pub dark_mode: bool,
    pub blocks: Vec<DocBlockDto>,
}

pub struct DocsSession {
    pub session: Session,
    pub title: String,
}

impl DocsSession {
    pub fn new_blank(title: Option<String>) -> Self {
        let doc = blank_document(&Region::default());
        let mut session = Session::new(doc);
        session.dirty = false;
        let title = title.unwrap_or_else(|| "Documento sin título".to_string());
        Self { session, title }
    }

    pub fn open_path(path: &Path) -> SuiteResult<Self> {
        let doc = io::open_path(path).map_err(SuiteError::Engine)?;
        let mut session = Session::new(doc);
        session.path = Some(path.to_path_buf());
        session.file_name = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string());
        session.dirty = false;
        let title = path
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "Documento".to_string());
        Ok(Self { session, title })
    }

    pub fn save_path(&mut self, path: &Path) -> SuiteResult<()> {
        io::save_path(path, &self.session.doc).map_err(SuiteError::Engine)?;
        self.mark_saved_at(path);
        Ok(())
    }

    pub fn mark_saved_at(&mut self, path: &Path) {
        self.session.path = Some(path.to_path_buf());
        self.session.file_name = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string());
        if let Some(stem) = path.file_stem() {
            self.title = stem.to_string_lossy().to_string();
        }
        self.session.stamp_save();
    }

    pub fn export_pdf_bytes(&self) -> SuiteResult<Vec<u8>> {
        io::save_bytes("export.pdf", &self.session.doc).map_err(SuiteError::Engine)
    }

    pub fn export_markdown(&self) -> SuiteResult<String> {
        let bytes = io::save_bytes("export.md", &self.session.doc).map_err(SuiteError::Engine)?;
        String::from_utf8(bytes).map_err(|e| SuiteError::Serialization(e.to_string()))
    }

    pub fn run_command(&mut self, id: &str, params: &Value) -> SuiteResult<Value> {
        self.session
            .run(id, params)
            .map_err(|e| SuiteError::Engine(e.to_string()))
    }

    pub fn set_document_text(&mut self, text: &str) -> SuiteResult<Value> {
        self.run_command("document.setText", &json!({ "text": text }))
    }

    pub fn commands(&self) -> Vec<CommandDescriptor> {
        self.session
            .registry
            .all()
            .iter()
            .map(|spec| CommandDescriptor {
                id: spec.id.to_string(),
                label: spec.label.to_string(),
                category: spec.location.to_string(),
                shortcut: (!spec.shortcut.is_empty()).then(|| spec.shortcut.to_string()),
                mutates: spec.mutates,
            })
            .collect()
    }

    pub fn inspect(&mut self) -> SuiteResult<DocsInspectDto> {
        let page_count = self.session.layout().pages.len().max(1);
        let word_count = self.session.word_count();
        let blocks = self
            .session
            .doc
            .body
            .iter()
            .enumerate()
            .map(|(index, block)| match block.as_ref() {
                Block::Para(p) => DocBlockDto {
                    index,
                    kind: "paragraph".to_string(),
                    text: p.plain_text(),
                    style: p.props.style.clone(),
                    rows: None,
                    cols: None,
                },
                Block::Table(t) => {
                    let rows = t.rows.len();
                    let cols = t.rows.first().map_or(0, |r| r.cells.len());
                    DocBlockDto {
                        index,
                        kind: "table".to_string(),
                        text: format!("[Tabla {rows}×{cols}]"),
                        style: None,
                        rows: Some(rows),
                        cols: Some(cols),
                    }
                }
            })
            .collect();

        Ok(DocsInspectDto {
            title: self.title.clone(),
            page_count,
            word_count,
            revision: self.session.rev(),
            dirty: self.session.dirty,
            can_undo: self.session.can_undo(),
            can_redo: self.session.can_redo(),
            zoom: self.session.view.zoom,
            dark_mode: self.session.view.dark_mode,
            blocks,
        })
    }

    pub fn render_page_png(
        &mut self,
        page_index: usize,
        scale: f32,
        dark: bool,
    ) -> SuiteResult<RenderedFrame> {
        let layout = self.session.layout();
        let page = layout.pages.get(page_index).ok_or_else(|| {
            SuiteError::InvalidParams(format!(
                "Página {page_index} fuera de rango (total {})",
                layout.pages.len()
            ))
        })?;
        let opts = RenderOptions {
            dark,
            ..Default::default()
        };
        let rendered = render_page(&self.session.doc, page, scale.clamp(0.5, 3.0), &opts);
        Ok(RenderedFrame {
            width: rendered.width,
            height: rendered.height,
            png_bytes: rendered.to_png(),
        })
    }

    pub fn summary(&self, id: &str) -> SessionSummary {
        SessionSummary {
            id: id.to_string(),
            module: ModuleKind::Yiguirro,
            title: self.title.clone(),
            path: self
                .session
                .path
                .as_ref()
                .map(|p| p.to_string_lossy().to_string()),
            dirty: self.session.dirty,
            revision: self.session.rev(),
            accent: ModuleKind::Yiguirro.accent_hex().to_string(),
            can_undo: self.session.can_undo(),
            can_redo: self.session.can_redo(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn docs_roundtrip_render_and_pdf() {
        let mut docs = DocsSession::new_blank(Some("Prueba Yigüirro".into()));
        docs.set_document_text("Hola CreativeCR\nSegundo párrafo técnico.")
            .unwrap();
        let info = docs.inspect().unwrap();
        assert!(info.page_count >= 1);
        assert!(info.word_count >= 5);
        assert_eq!(info.blocks.len(), 2);

        let frame = docs.render_page_png(0, 1.0, false).unwrap();
        assert!(frame.width > 0 && frame.height > 0);
        assert_eq!(&frame.png_bytes[..4], b"\x89PNG");

        let pdf = docs.export_pdf_bytes().unwrap();
        assert!(pdf.starts_with(b"%PDF"));
    }
}
