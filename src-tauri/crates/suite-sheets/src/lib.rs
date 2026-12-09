#![forbid(unsafe_code)]

use gridcraft_chart::ChartData;
use gridcraft_engine::cmd::print::{PrintOptions, layouts, render_pdf};
use gridcraft_engine::core::{CellRef, RangeRef, Value as CellValue};
use gridcraft_engine::display;
use gridcraft_engine::model::{HAlign, PatternType};
use gridcraft_engine::{DocState, Session, Trust, io};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::Path;
use suite_core::{CommandDescriptor, ModuleKind, SessionSummary, SuiteError, SuiteResult};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SheetMetaDto {
    pub index: usize,
    pub name: String,
    pub active: bool,
    pub used_rows: u32,
    pub used_cols: u32,
    pub chart_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CellDto {
    pub row: u32,
    pub col: u32,
    pub display: String,
    pub edit: String,
    pub formula: Option<String>,
    pub num_fmt: String,
    pub value_kind: String,
    pub numeric_value: Option<f64>,
    pub bold: bool,
    pub italic: bool,
    pub fg_hex: Option<String>,
    pub bg_hex: Option<String>,
    pub h_align: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MergeDto {
    pub r0: u32,
    pub c0: u32,
    pub r1: u32,
    pub c1: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewportSliceDto {
    pub sheet_index: usize,
    pub sheet_name: String,
    pub r0: u32,
    pub c0: u32,
    pub rows: u32,
    pub cols: u32,
    pub default_col_width: f32,
    pub default_row_height: f32,
    pub col_widths: Vec<(u32, f32)>,
    pub row_heights: Vec<(u32, f32)>,
    pub cells: Vec<CellDto>,
    pub merges: Vec<MergeDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EChartsSeriesDto {
    pub name: String,
    pub values: Vec<Option<f64>>,
    pub x: Option<Vec<Option<f64>>>,
    pub sizes: Option<Vec<Option<f64>>>,
    pub color_hex: String,
    pub kind: String,
    pub smooth: bool,
    pub secondary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EChartsChartDto {
    pub id: u32,
    pub title: String,
    pub kind: String,
    pub x_title: Option<String>,
    pub y_title: Option<String>,
    pub categories: Vec<String>,
    pub series: Vec<EChartsSeriesDto>,
}

pub struct SheetsSession {
    pub session: Session,
}

impl SheetsSession {
    pub fn new_blank(title: Option<String>) -> Self {
        let mut session = Session::new();
        session.new_workbook();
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
            .unwrap_or_else(|| "workbook.xlsx".to_string());
        let (wb, _warnings) =
            io::open_bytes(&name, &bytes).map_err(|e| SuiteError::Engine(e.to_string()))?;
        let title = path
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| name.clone());
        let path_str = path.to_string_lossy().to_string();
        let doc = DocState::from_saved(wb, Some(path_str), title, Trust::FromFile);
        let mut session = Session::new();
        let idx = session.add_document(doc);
        session.set_active(idx);
        Ok(Self { session })
    }

    pub fn save_path(&mut self, path: &Path) -> SuiteResult<()> {
        let path_str = path.to_string_lossy().to_string();
        let bytes = {
            let doc = self
                .session
                .doc()
                .map_err(|e| SuiteError::Engine(e.to_string()))?;
            io::save_bytes(&doc.wb, &path_str).map_err(|e| SuiteError::Engine(e.to_string()))?
        };
        fs::write(path, bytes)?;
        self.mark_saved_at(path)?;
        Ok(())
    }

    pub fn mark_saved_at(&mut self, path: &Path) -> SuiteResult<()> {
        let path_str = path.to_string_lossy().to_string();
        let doc = self
            .session
            .doc_mut()
            .map_err(|e| SuiteError::Engine(e.to_string()))?;
        doc.path = Some(path_str);
        if let Some(stem) = path.file_stem() {
            doc.title = stem.to_string_lossy().to_string();
        }
        doc.saved = doc.wb.clone();
        Ok(())
    }

    pub fn export_pdf_bytes(&self, all_sheets: bool) -> SuiteResult<Vec<u8>> {
        let doc = self
            .session
            .doc()
            .map_err(|e| SuiteError::Engine(e.to_string()))?;
        let opts = PrintOptions {
            all_sheets,
            ..Default::default()
        };
        let lays = layouts(&doc.wb, &opts);
        let rendered = render_pdf(&doc.wb, &lays, &doc.title, doc.path.as_deref().unwrap_or(""))
            .map_err(|e| SuiteError::Engine(e.to_string()))?;
        Ok(rendered.bytes)
    }

    pub fn export_csv_bytes(&self) -> SuiteResult<Vec<u8>> {
        let doc = self
            .session
            .doc()
            .map_err(|e| SuiteError::Engine(e.to_string()))?;
        io::csv_values_bytes(&doc.wb).map_err(|e| SuiteError::Engine(e.to_string()))
    }

    pub fn execute_command(&mut self, id: &str, params: Value) -> SuiteResult<Value> {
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
                shortcut: c.shortcut_for_platform(false),
                mutates: true,
            })
            .collect()
    }

    pub fn sheets_meta(&self) -> SuiteResult<Vec<SheetMetaDto>> {
        let doc = self
            .session
            .doc()
            .map_err(|e| SuiteError::Engine(e.to_string()))?;
        let active = doc.wb.active_sheet();
        Ok(doc
            .wb
            .sheets
            .iter()
            .enumerate()
            .map(|(index, sh)| {
                let (used_rows, used_cols) = sh
                    .used_range()
                    .map_or((0, 0), |r| (r.end.row + 1, r.end.col + 1));
                SheetMetaDto {
                    index,
                    name: sh.name.clone(),
                    active: index == active,
                    used_rows,
                    used_cols,
                    chart_count: sh.charts.len(),
                }
            })
            .collect())
    }

    pub fn read_viewport(
        &self,
        sheet: Option<usize>,
        r0: u32,
        c0: u32,
        rows: u32,
        cols: u32,
    ) -> SuiteResult<ViewportSliceDto> {
        let doc = self
            .session
            .doc()
            .map_err(|e| SuiteError::Engine(e.to_string()))?;
        let sheet_index = sheet.unwrap_or_else(|| doc.wb.active_sheet());
        let sh = doc
            .wb
            .sheet(sheet_index)
            .ok_or_else(|| SuiteError::InvalidParams(format!("Hoja {sheet_index} no existe")))?;

        let rows = rows.clamp(1, 200);
        let cols = cols.clamp(1, 64);
        let r1 = r0.saturating_add(rows - 1);
        let c1 = c0.saturating_add(cols - 1);

        let mut col_widths = Vec::new();
        for c in c0..=c1 {
            let w = sh.col_width(c);
            if (w - sh.default_col_width).abs() > 0.01 {
                col_widths.push((c, w));
            }
        }
        let mut row_heights = Vec::new();
        for r in r0..=r1 {
            let h = sh.row_height(r);
            if (h - sh.default_row_height).abs() > 0.01 {
                row_heights.push((r, h));
            }
        }

        let mut cells = Vec::new();
        for r in r0..=r1 {
            for c in c0..=c1 {
                let cref = CellRef::new(r, c);
                let val = sh.value(cref);
                let cell_opt = sh.cell(cref);
                let style_id = sh.style_id(cref);
                if matches!(val, CellValue::Empty) && cell_opt.is_none() && style_id.0 == 0 {
                    continue;
                }
                let display_str = display::cell_text(&doc.wb, sh, cref);
                let edit_str = display::edit_text(&doc.wb, sh, cref);
                let formula = cell_opt
                    .and_then(|x| x.formula.as_ref())
                    .map(|f| format!("={}", f.text));
                let style = doc.wb.styles.get(style_id);
                let fg_hex = style.font.color.hex(&doc.wb.theme);
                let bg_hex = if style.fill.pattern != PatternType::None {
                    style.fill.fg.hex(&doc.wb.theme)
                } else {
                    None
                };
                let (value_kind, numeric_value) = match &val {
                    CellValue::Empty => ("empty", None),
                    CellValue::Number(n) => ("number", Some(*n)),
                    CellValue::Text(_) => ("text", None),
                    CellValue::Bool(_) => ("bool", None),
                    CellValue::Error(_) => ("error", None),
                    CellValue::Array(_) => ("array", None),
                };
                let h_align = match style.align.h {
                    HAlign::General => "general",
                    HAlign::Left => "left",
                    HAlign::Center | HAlign::CenterAcross => "center",
                    HAlign::Right => "right",
                    HAlign::Fill | HAlign::Justify | HAlign::Distributed => "left",
                };

                cells.push(CellDto {
                    row: r,
                    col: c,
                    display: display_str,
                    edit: edit_str,
                    formula,
                    num_fmt: style.num_fmt.as_str().to_string(),
                    value_kind: value_kind.to_string(),
                    numeric_value,
                    bold: style.font.bold,
                    italic: style.font.italic,
                    fg_hex,
                    bg_hex,
                    h_align: h_align.to_string(),
                });
            }
        }

        let viewport_range = RangeRef::new(CellRef::new(r0, c0), CellRef::new(r1, c1));
        let merges = sh
            .merges
            .iter()
            .filter(|m| {
                m.end.row >= viewport_range.start.row
                    && m.start.row <= viewport_range.end.row
                    && m.end.col >= viewport_range.start.col
                    && m.start.col <= viewport_range.end.col
            })
            .map(|m| MergeDto {
                r0: m.start.row,
                c0: m.start.col,
                r1: m.end.row,
                c1: m.end.col,
            })
            .collect();

        Ok(ViewportSliceDto {
            sheet_index,
            sheet_name: sh.name.clone(),
            r0,
            c0,
            rows,
            cols,
            default_col_width: sh.default_col_width,
            default_row_height: sh.default_row_height,
            col_widths,
            row_heights,
            cells,
            merges,
        })
    }

    pub fn extract_charts(&self, sheet: Option<usize>) -> SuiteResult<Vec<EChartsChartDto>> {
        let doc = self
            .session
            .doc()
            .map_err(|e| SuiteError::Engine(e.to_string()))?;
        let sheet_index = sheet.unwrap_or_else(|| doc.wb.active_sheet());
        let sh = doc
            .wb
            .sheet(sheet_index)
            .ok_or_else(|| SuiteError::InvalidParams(format!("Hoja {sheet_index} no existe")))?;

        let out = sh
            .charts
            .iter()
            .map(|chart| {
                let data: ChartData = gridcraft_chart::resolve(&doc.wb, sheet_index, chart);
                let series = data
                    .series
                    .into_iter()
                    .map(|s| EChartsSeriesDto {
                        name: s.name,
                        values: s.values,
                        x: s.x,
                        sizes: s.sizes,
                        color_hex: format!(
                            "#{:02X}{:02X}{:02X}",
                            s.color[0], s.color[1], s.color[2]
                        ),
                        kind: format!("{:?}", s.kind),
                        smooth: s.smooth,
                        secondary: s.secondary,
                    })
                    .collect();

                EChartsChartDto {
                    id: chart.id,
                    title: chart
                        .title
                        .clone()
                        .unwrap_or_else(|| format!("Gráfico {}", chart.id)),
                    kind: format!("{:?}", chart.kind),
                    x_title: chart.x_title.clone(),
                    y_title: chart.y_title.clone(),
                    categories: data.categories,
                    series,
                }
            })
            .collect();

        Ok(out)
    }

    pub fn summary(&self, id: &str) -> SessionSummary {
        match self.session.active() {
            Some(doc) => SessionSummary {
                id: id.to_string(),
                module: ModuleKind::Hormiga,
                title: doc.display_title(),
                path: doc.path.clone(),
                dirty: doc.is_dirty(),
                revision: doc.revision,
                accent: ModuleKind::Hormiga.accent_hex().to_string(),
                can_undo: !doc.undo.is_empty(),
                can_redo: !doc.redo.is_empty(),
            },
            None => SessionSummary {
                id: id.to_string(),
                module: ModuleKind::Hormiga,
                title: "Libro vacío".to_string(),
                path: None,
                dirty: false,
                revision: 0,
                accent: ModuleKind::Hormiga.accent_hex().to_string(),
                can_undo: false,
                can_redo: false,
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn sheets_formula_calc_and_xlsx_export() {
        let mut sheets = SheetsSession::new_blank(Some("Presupuesto".into()));
        sheets
            .execute_command("cell.set", json!({ "cell": "A1", "value": "10" }))
            .unwrap();
        sheets
            .execute_command("cell.set", json!({ "cell": "A2", "value": "25" }))
            .unwrap();
        sheets
            .execute_command("cell.set", json!({ "cell": "A3", "value": "=SUM(A1:A2)" }))
            .unwrap();

        let vp = sheets.read_viewport(None, 0, 0, 5, 3).unwrap();
        let a3 = vp.cells.iter().find(|c| c.row == 2 && c.col == 0).unwrap();
        assert_eq!(a3.display, "35");
        assert_eq!(a3.formula.as_deref(), Some("=SUM(A1:A2)"));

        let pdf = sheets.export_pdf_bytes(false).unwrap();
        assert!(pdf.starts_with(b"%PDF"));
    }
}
