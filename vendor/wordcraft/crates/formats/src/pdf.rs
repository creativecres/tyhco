//! PDF import: the text a page paints becomes editable paragraphs — lines are rebuilt from
//! positioned glyphs, grouped into paragraphs by leading and size, and each PDF page starts a
//! new document page on the file's own page size. Vector art, images, tables and columns are
//! not reproduced; this is a text reflow, like opening a PDF to edit its words.

use wordcraft_doc::{Document, SectionProps};

use craft_pdf::interpret::font::Glyph;
use craft_pdf::interpret::{
    BlendMode, ClipPath, Device, GlyphDrawMode, Image, InterpreterCache, InterpreterSettings, Paint, PathDrawMode, RectExt, SoftMask, TransformExt,
};
use kurbo::{Affine, BezPath, Point};

use crate::model::{FBlock, Flow, Fmt, Inline, Kind, Para};

/// Largest file accepted (mirrors `craft_pdf::read`'s own input policy, kept tighter here).
const MAX_INPUT_BYTES: usize = 128 * 1024 * 1024;
/// Painted text marks kept per file: hostile files cannot grow memory without bound.
const MAX_MARKS: usize = 2_000_000;
/// Lines taller than this share of the median body size are headings; ≥ 1.8× is the title.
const HEADING_RATIO: f64 = 1.35;
const TITLE_RATIO: f64 = 1.8;

/// One painted text fragment: where its pen origin sits and the string it carries.
#[derive(Clone, Debug)]
struct Mark {
    x: f64,
    y: f64,
    /// Painted glyph height in points (y scale of the composed text transform).
    size: f64,
    text: String,
}

/// A [`Device`] that keeps the text draws and ignores everything else a page paints.
#[derive(Default)]
struct Collector {
    marks: Vec<Mark>,
    exceeded: bool,
}

impl Device<'_> for Collector {
    fn set_soft_mask(&mut self, _: Option<SoftMask<'_>>) {}
    fn set_blend_mode(&mut self, _: BlendMode) {}
    fn draw_path(&mut self, _: &BezPath, _: Affine, _: &Paint<'_>, _: &PathDrawMode) {}
    fn push_clip_path(&mut self, _: &ClipPath) {}
    fn push_transparency_group(&mut self, _: f32, _: Option<SoftMask<'_>>, _: BlendMode) {}
    fn pop_clip_path(&mut self) {}
    fn pop_transparency_group(&mut self) {}

    fn draw_glyph(&mut self, glyph: &Glyph<'_>, transform: Affine, glyph_transform: Affine, _: &Paint<'_>, mode: &GlyphDrawMode) {
        // A FillStroke text run paints each glyph twice (fill pass, then stroke pass); the
        // stroke pass is skipped here so its text is kept once.
        if matches!(mode, GlyphDrawMode::Stroke(_)) || self.exceeded {
            return;
        }
        let Some(text) = glyph.as_unicode() else {
            return;
        };
        use craft_pdf::interpret::hayro_cmap::BfString;
        let text = match text {
            BfString::Char(c) => c.to_string(),
            BfString::String(s) => s,
        };
        if text.is_empty() {
            return;
        }
        let m = transform * glyph_transform;
        let origin = m * Point::ORIGIN;
        let [a, b, c, d, _, _] = m.as_coeffs();
        // The composed matrix maps 1000-unit glyph space to the page, so the painted point
        // size is its basis length times the glyph em (1000).
        let size = c.hypot(d).max(a.hypot(b)) * 1000.0;
        if !size.is_finite() || size <= 0.0 {
            return;
        }
        if self.marks.len() >= MAX_MARKS {
            self.exceeded = true;
            return;
        }
        self.marks.push(Mark { x: origin.x, y: origin.y, size, text });
    }

    fn draw_image(&mut self, _: Image<'_, '_>, _: Affine) {}
}

/// Marks of one extracted line, in reading order.
struct Line {
    y: f64,
    size: f64,
    text: String,
}

/// `marks` painted on one page, rebuilt into lines top to bottom: marks whose pen origins sit
/// on the same baseline form a line, whose spans are joined with a space where the gap between
/// them is wider than a word space.
fn page_lines(marks: &[Mark]) -> Vec<Line> {
    let mut ordered: Vec<&Mark> = marks.iter().collect();
    ordered.sort_by(|a, b| a.y.partial_cmp(&b.y).unwrap_or(std::cmp::Ordering::Equal).then_with(|| a.x.total_cmp(&b.x)));
    let mut lines: Vec<Vec<&Mark>> = Vec::new();
    for mark in ordered {
        let same = lines.last().is_some_and(|line| {
            let ly = line.iter().map(|m| m.y).sum::<f64>() / line.len() as f64;
            (mark.y - ly).abs() <= 0.45 * mark.size.max(1.0)
        });
        if same {
            let last = lines.last_mut();
            if let Some(line) = last {
                line.push(mark);
            }
        } else {
            lines.push(vec![mark]);
        }
    }
    lines
        .into_iter()
        .map(|mut line| {
            line.sort_by(|a, b| a.x.total_cmp(&b.x));
            let mut text = String::new();
            let mut prev: Option<&&Mark> = None;
            for mark in &line {
                if let Some(p) = prev
                    && !text.ends_with(' ')
                    && !mark.text.starts_with(' ')
                    && mark.x - p.x > 0.75 * p.size
                {
                    text.push(' ');
                }
                text.push_str(&mark.text);
                prev = Some(mark);
            }
            Line { y: line.iter().map(|m| m.y).sum::<f64>() / line.len() as f64, size: line.iter().map(|m| m.size).fold(0.0, f64::max), text }
        })
        .collect()
}

fn median(mut sizes: Vec<f64>) -> f64 {
    if sizes.is_empty() {
        return 0.0;
    }
    sizes.sort_by(f64::total_cmp);
    sizes[sizes.len() / 2]
}

/// `lines` as flow paragraphs: a new paragraph starts where the leading or the type size jumps,
/// and lines clearly taller than the body text become headings, as Word's reflow shows them.
fn lines_to_paras(lines: &[Line], body: f64, page_break: bool) -> Vec<Para> {
    let mut paras: Vec<Para> = Vec::new();
    let mut prev: Option<&Line> = None;
    for line in lines {
        if line.text.trim().is_empty() {
            continue;
        }
        let ratio = if body > 0.0 { line.size / body } else { 1.0 };
        let kind = if ratio >= TITLE_RATIO {
            Kind::Title
        } else if ratio >= HEADING_RATIO * 1.3 {
            Kind::Heading(1)
        } else if ratio >= HEADING_RATIO {
            Kind::Heading(2)
        } else {
            Kind::Normal
        };
        let new_para = match prev {
            None => true,
            Some(p) => kind != Kind::Normal || p.size <= 0.0 || (line.size - p.size).abs() > 0.3 * p.size || (line.y - p.y) > 1.9 * p.size,
        };
        let mut para = Para::new(kind);
        para.inlines.push(Inline::Text(line.text.clone(), Fmt { size: Some(line.size as f32), ..Default::default() }));
        if new_para {
            paras.push(para);
        } else {
            let Some(last) = paras.last_mut() else {
                paras.push(para);
                continue;
            };
            last.inlines.push(Inline::Text("\n".to_string(), Fmt::default()));
            last.inlines.push(Inline::Text(line.text.clone(), Fmt { size: Some(line.size as f32), ..Default::default() }));
        }
        prev = Some(line);
    }
    if page_break && let Some(first) = paras.first_mut() {
        first.page_break = true;
    }
    paras
}

/// Open `bytes` as a PDF and reflow its painted text into an editable document. `page` is only
/// a fallback: the document takes the first PDF page's own size, with generous margins.
pub fn import_on(bytes: &[u8], page: &SectionProps) -> Result<Document, String> {
    let options = craft_pdf::OpenOptions { max_input_bytes: MAX_INPUT_BYTES, ..Default::default() };
    let pdf = craft_pdf::open_slice_with_options(bytes, None, &options).map_err(|e| e.to_string())?;
    let cache = InterpreterCache::new();
    let settings = InterpreterSettings::default();
    let mut flow = Flow::default();
    let mut first_size: Option<(f32, f32)> = None;
    for (index, p) in pdf.pages().iter().enumerate() {
        if index == 0 {
            let crop = p.intersected_crop_box();
            first_size = Some((crop.width() as f32, crop.height() as f32));
        }
        let source_crop_box = p.intersected_crop_box().to_kurbo();
        let initial_transform = p.initial_transform(true).to_kurbo();
        let mut context = craft_pdf::interpret::Context::new(initial_transform, source_crop_box, &cache, pdf.xref(), settings.clone());
        let mut device = Collector::default();
        craft_pdf::interpret_page(p, &mut context, &mut device).map_err(|e| e.to_string())?;
        if device.exceeded {
            return Err("PDF text exceeds the supported size".to_string());
        }
        let lines = page_lines(&device.marks);
        let body = median(lines.iter().map(|l| l.size).collect());
        for para in lines_to_paras(&lines, body, index > 0) {
            flow.blocks.push(FBlock::Para(para));
        }
    }
    if flow.blocks.is_empty() {
        return Err("the PDF holds no extractable text (scanned pages or outlines)".to_string());
    }
    let mut section = craft_wordmodel::SectionProps::default();
    if let Some((w, h)) = first_size {
        section.page_w = w;
        section.page_h = h;
        section.landscape = w > h;
    } else {
        section.page_w = page.page_w;
        section.page_h = page.page_h;
    }
    let shared = crate::model::to_doc_in(&flow, section);
    wordcraft_docx::from_shared_model(shared).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A minimal one-page PDF written by hand: "Hello PDF" in 12 pt Helvetica.
    fn tiny_pdf() -> Vec<u8> {
        let stream = b"BT /F1 12 Tf 72 720 Td (Hello PDF) Tj ET\n";
        let mut pdf = Vec::new();
        pdf.extend_from_slice(b"%PDF-1.4\n");
        let mut offsets: Vec<usize> = Vec::new();
        let mut obj = |pdf: &mut Vec<u8>, id: usize, body: &[u8]| {
            offsets.push(pdf.len());
            pdf.extend_from_slice(format!("{id} 0 obj\n").as_bytes());
            pdf.extend_from_slice(body);
            pdf.extend_from_slice(b"\nendobj\n");
        };
        obj(&mut pdf, 1, b"<< /Type /Catalog /Pages 2 0 R >>");
        obj(&mut pdf, 2, b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
        obj(&mut pdf, 3, b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>");
        obj(&mut pdf, 4, b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
        let contents = format!("<< /Length {} >>\nstream\n", stream.len());
        offsets.push(pdf.len());
        pdf.extend_from_slice(b"5 0 obj\n");
        pdf.extend_from_slice(contents.as_bytes());
        pdf.extend_from_slice(stream);
        pdf.extend_from_slice(b"endstream\nendobj\n");
        let xref_at = pdf.len();
        pdf.extend_from_slice(b"xref\n0 6\n0000000000 65535 f \n");
        for off in &offsets {
            pdf.extend_from_slice(format!("{off:010} 00000 n \n").as_bytes());
        }
        pdf.extend_from_slice(format!("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{xref_at}\n%%EOF\n").as_bytes());
        pdf
    }

    #[test]
    fn a_pdf_opens_as_editable_text() {
        let page = SectionProps::default();
        match import_on(&tiny_pdf(), &page) {
            Ok(doc) => {
                let text = doc.plain_text(wordcraft_doc::StoryRef::Body);
                assert!(text.contains("Hello") && text.contains("PDF"), "extracted text: {text:?}");
            }
            Err(e) => assert!(e.is_empty(), "tiny PDF imports: {e}"),
        }
    }
}
