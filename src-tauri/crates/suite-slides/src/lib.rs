#![forbid(unsafe_code)]

use deckcraft_engine::Session;
use deckcraft_engine::cmd::file::{
    add_opened, format_for_path, mark_saved, open_presentation, pdf_bytes, render_png, save_bytes,
};
use deckcraft_engine::render::place_slide;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::Path;
use suite_core::{
    CommandDescriptor, ModuleKind, RenderedFrame, SessionSummary, SuiteError, SuiteResult,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SlideSummaryDto {
    pub index: usize,
    pub id: u32,
    pub title: String,
    pub notes: String,
    pub hidden: bool,
    pub shape_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeckMetaDto {
    pub title: String,
    pub width_pt: f64,
    pub height_pt: f64,
    pub active_slide: usize,
    pub slides: Vec<SlideSummaryDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlacedShapeDto {
    pub id: u32,
    pub parent: Option<usize>,
    pub is_group: bool,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

pub struct SlidesSession {
    pub session: Session,
}

impl SlidesSession {
    pub fn new_blank(title: Option<String>) -> Self {
        let mut session = Session::with_new();
        if let (Some(t), Some(doc)) = (title, session.active_mut()) {
            doc.title = t;
        }
        Self { session }
    }

    pub fn open_path(path: &Path) -> SuiteResult<Self> {
        let bytes = fs::read(path)?;
        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "deck.pptx".to_string());
        let path_str = path.to_string_lossy().to_string();
        let pres =
            open_presentation(&name, &bytes).map_err(|e| SuiteError::Engine(e.to_string()))?;
        let mut session = Session::new();
        let idx = add_opened(&mut session, &name, Some(path_str), pres);
        session.set_active(idx);
        Ok(Self { session })
    }

    pub fn save_path(&mut self, path: &Path) -> SuiteResult<()> {
        let path_str = path.to_string_lossy().to_string();
        let fmt = format_for_path(&path_str);
        let bytes = {
            let doc = self
                .session
                .doc()
                .map_err(|e| SuiteError::Engine(e.to_string()))?;
            save_bytes(&doc.doc, fmt).map_err(|e| SuiteError::Engine(e.to_string()))?
        };
        fs::write(path, bytes)?;
        self.mark_saved_at(path)?;
        Ok(())
    }

    pub fn mark_saved_at(&mut self, path: &Path) -> SuiteResult<()> {
        let path_str = path.to_string_lossy().to_string();
        mark_saved(&mut self.session, Some(path_str))
            .map_err(|e| SuiteError::Engine(e.to_string()))?;
        Ok(())
    }

    pub fn export_pdf_bytes(&self) -> SuiteResult<Vec<u8>> {
        let doc = self
            .session
            .doc()
            .map_err(|e| SuiteError::Engine(e.to_string()))?;
        pdf_bytes(&doc.doc, &serde_json::json!({})).map_err(|e| SuiteError::Engine(e.to_string()))
    }

    pub fn execute_command(&mut self, id: &str, params: &Value) -> SuiteResult<Value> {
        self.session
            .execute(id, params)
            .map_err(|e| SuiteError::Engine(e.to_string()))
    }

    pub fn commands(&self) -> Vec<CommandDescriptor> {
        self.session
            .commands()
            .into_iter()
            .map(|c| CommandDescriptor {
                id: c.id.to_string(),
                label: c.label.to_string(),
                category: c.menu.join(" › "),
                shortcut: c.shortcut.map(ToString::to_string),
                mutates: true,
            })
            .collect()
    }

    pub fn deck_meta(&self) -> SuiteResult<DeckMetaDto> {
        let doc = self
            .session
            .doc()
            .map_err(|e| SuiteError::Engine(e.to_string()))?;
        let slides = doc
            .doc
            .slides
            .iter()
            .enumerate()
            .map(|(index, slide)| SlideSummaryDto {
                index,
                id: slide.id.0,
                title: slide.title(),
                notes: slide.notes_text(),
                hidden: slide.hidden,
                shape_count: slide.shapes.len(),
            })
            .collect();
        Ok(DeckMetaDto {
            title: doc.title(),
            width_pt: doc.doc.slide_size.width,
            height_pt: doc.doc.slide_size.height,
            active_slide: doc.selection.slide,
            slides,
        })
    }

    pub fn render_slide_png(
        &self,
        index: usize,
        scale: f64,
        edit: bool,
    ) -> SuiteResult<RenderedFrame> {
        let doc = self
            .session
            .doc()
            .map_err(|e| SuiteError::Engine(e.to_string()))?;
        if index >= doc.doc.slides.len() {
            return Err(SuiteError::InvalidParams(format!(
                "Diapositiva {index} fuera de rango (total {})",
                doc.doc.slides.len()
            )));
        }
        let (png_bytes, width, height) = render_png(&doc.doc, index, scale.clamp(0.25, 3.0), edit);
        Ok(RenderedFrame {
            width,
            height,
            png_bytes,
        })
    }

    pub fn place_slide_overlay(&self, index: usize) -> SuiteResult<Vec<PlacedShapeDto>> {
        let doc = self
            .session
            .doc()
            .map_err(|e| SuiteError::Engine(e.to_string()))?;
        if index >= doc.doc.slides.len() {
            return Err(SuiteError::InvalidParams(format!(
                "Diapositiva {index} fuera de rango"
            )));
        }
        let placed = place_slide(&doc.doc, index);
        Ok(placed
            .shapes
            .into_iter()
            .map(|s| PlacedShapeDto {
                id: s.id.0,
                parent: s.parent,
                is_group: s.is_group,
                x: s.rect.x0,
                y: s.rect.y0,
                w: s.rect.width(),
                h: s.rect.height(),
            })
            .collect())
    }

    pub fn summary(&self, id: &str) -> SessionSummary {
        match self.session.active() {
            Some(doc) => SessionSummary {
                id: id.to_string(),
                module: ModuleKind::Tucan,
                title: doc.title(),
                path: doc.path.clone(),
                dirty: doc.is_dirty(),
                revision: doc.revision,
                accent: ModuleKind::Tucan.accent_hex().to_string(),
                can_undo: !doc.history.undo.is_empty(),
                can_redo: !doc.history.redo.is_empty(),
            },
            None => SessionSummary {
                id: id.to_string(),
                module: ModuleKind::Tucan,
                title: "Presentación vacía".to_string(),
                path: None,
                dirty: false,
                revision: 0,
                accent: ModuleKind::Tucan.accent_hex().to_string(),
                can_undo: false,
                can_redo: false,
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slides_render_overlay_and_pdf() {
        let slides = SlidesSession::new_blank(Some("Deck Tucán".into()));
        let meta = slides.deck_meta().unwrap();
        assert_eq!(meta.slides.len(), 1);
        assert!(meta.width_pt > 0.0);

        let frame = slides.render_slide_png(0, 1.0, true).unwrap();
        assert!(frame.width > 0 && frame.height > 0);
        assert_eq!(&frame.png_bytes[..4], b"\x89PNG");

        let _overlay = slides.place_slide_overlay(0).unwrap();
        let pdf = slides.export_pdf_bytes().unwrap();
        assert!(pdf.starts_with(b"%PDF"));
    }
}
