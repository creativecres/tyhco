use crate::state::SharedState;
use serde_json::{Value, json};
use std::path::Path;
use suite_board::BoardSession;
use suite_core::{
    CommandDescriptor, JsonRpcRequest, McpProtocol, McpTelemetryEvent, McpToolDef, ModuleKind,
    RecentEntry, SessionSummary, SuiteError, SuiteResult,
};
use suite_docs::{DocsInspectDto, DocsSession};
use suite_sheets::{EChartsChartDto, SheetMetaDto, SheetsSession, ViewportSliceDto};
use suite_slides::{DeckMetaDto, PlacedShapeDto, SlidesSession};
use tauri::State;

fn lock_state<'a>(
    state: &'a State<'_, SharedState>,
) -> SuiteResult<std::sync::MutexGuard<'a, crate::state::SuiteState>> {
    state
        .lock()
        .map_err(|_| SuiteError::Engine("Estado de la suite bloqueado tras pánico".into()))
}

#[tauri::command]
pub fn workspace_list_sessions(state: State<'_, SharedState>) -> SuiteResult<Value> {
    let guard = lock_state(&state)?;
    Ok(json!({
        "activeId": guard.active_id,
        "sessions": guard.list_sessions()
    }))
}

#[tauri::command]
pub fn workspace_startup_module(state: State<'_, SharedState>) -> SuiteResult<Value> {
    let mut guard = lock_state(&state)?;
    Ok(json!({
        "module": guard.startup_module.take(),
        "standalone": guard.startup_standalone,
    }))
}

#[tauri::command]
pub fn workspace_create_session(
    state: State<'_, SharedState>,
    module: ModuleKind,
    title: Option<String>,
) -> SuiteResult<SessionSummary> {
    let mut guard = lock_state(&state)?;
    Ok(guard.create_session(module, title))
}

#[tauri::command]
pub fn workspace_open_file(
    state: State<'_, SharedState>,
    path: String,
) -> SuiteResult<SessionSummary> {
    let mut guard = lock_state(&state)?;
    guard.open_file(Path::new(&path))
}

#[tauri::command]
pub fn workspace_save_session(
    state: State<'_, SharedState>,
    session_id: String,
    path: Option<String>,
) -> SuiteResult<SessionSummary> {
    let mut guard = lock_state(&state)?;
    guard.save_session(&session_id, path.as_deref().map(Path::new))
}

#[tauri::command]
pub fn workspace_close_session(
    state: State<'_, SharedState>,
    session_id: String,
) -> SuiteResult<()> {
    let mut guard = lock_state(&state)?;
    guard.close_session(&session_id)
}

#[tauri::command]
pub fn workspace_set_active(
    state: State<'_, SharedState>,
    session_id: String,
) -> SuiteResult<SessionSummary> {
    let mut guard = lock_state(&state)?;
    guard.set_active(&session_id)
}

#[tauri::command]
pub fn workspace_recent_files(state: State<'_, SharedState>) -> SuiteResult<Vec<RecentEntry>> {
    let guard = lock_state(&state)?;
    Ok(guard.recent_files().to_vec())
}

#[tauri::command]
pub fn workspace_list_commands(
    state: State<'_, SharedState>,
    session_id: String,
) -> SuiteResult<Vec<CommandDescriptor>> {
    let guard = lock_state(&state)?;
    let session = guard
        .sessions
        .get(&session_id)
        .ok_or_else(|| SuiteError::NotFound(session_id))?;
    Ok(session.commands())
}

#[tauri::command]
pub fn workspace_read_file_bytes(path: String) -> SuiteResult<Vec<u8>> {
    Ok(std::fs::read(&path)?)
}

#[tauri::command]
pub fn workspace_write_file_bytes(
    state: State<'_, SharedState>,
    session_id: String,
    path: String,
    bytes: Vec<u8>,
) -> SuiteResult<SessionSummary> {
    std::fs::write(&path, &bytes)?;
    let mut guard = lock_state(&state)?;
    guard.record_saved_file(&session_id, Path::new(&path))
}

fn compatibility_column_names(table: &Value) -> Vec<String> {
    let columns = table
        .get("columns")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let mut names = columns
        .iter()
        .enumerate()
        .map(|(index, column)| {
            column
                .get("name")
                .and_then(Value::as_str)
                .or_else(|| column.as_str())
                .filter(|name| !name.trim().is_empty())
                .map(str::to_string)
                .unwrap_or_else(|| format!("Columna {}", index + 1))
        })
        .collect::<Vec<_>>();
    if names.is_empty()
        && let Some(first_row) = table
            .get("rows")
            .and_then(Value::as_array)
            .and_then(|rows| rows.first())
        && let Some(object) = first_row.as_object()
    {
        names = object.keys().cloned().collect();
    }
    names
}

fn compatibility_table_matrix(table: &Value) -> Vec<Vec<Value>> {
    let names = compatibility_column_names(table);
    let mut matrix = Vec::new();
    if !names.is_empty() {
        matrix.push(names.iter().map(|name| json!(name)).collect::<Vec<_>>());
    }
    for row in table
        .get("rows")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default()
    {
        if let Some(values) = row.as_array() {
            matrix.push(values.clone());
            continue;
        }
        let object = row.as_object();
        matrix.push(
            names
                .iter()
                .map(|name| {
                    object
                        .and_then(|map| map.get(name))
                        .cloned()
                        .unwrap_or(Value::Null)
                })
                .collect::<Vec<_>>(),
        );
    }
    matrix
}

fn safe_sheet_name(name: Option<&str>, index: usize, used: &mut Vec<String>) -> String {
    let base = name
        .map(|name| {
            name.chars()
                .map(|ch| if "[]:*?/\\".contains(ch) { ' ' } else { ch })
                .collect::<String>()
        })
        .unwrap_or_default();
    let base = base.trim();
    let base = if base.is_empty() {
        format!("Tabla {}", index + 1)
    } else {
        base.chars().take(31).collect::<String>()
    };
    let mut candidate = base.clone();
    let mut suffix = 2;
    while used
        .iter()
        .any(|item| item.eq_ignore_ascii_case(&candidate))
    {
        let tail = format!(" ({suffix})");
        candidate = format!(
            "{}{tail}",
            base.chars()
                .take(31usize.saturating_sub(tail.len()))
                .collect::<String>()
        );
        suffix += 1;
    }
    used.push(candidate.clone());
    candidate
}

fn build_presentation(payload: &Value) -> SuiteResult<SlidesSession> {
    let title = payload
        .get("title")
        .and_then(Value::as_str)
        .filter(|title| !title.trim().is_empty())
        .unwrap_or("Exportación Tyhco")
        .to_string();
    let mut session = SlidesSession::new_blank(Some(title.clone()));
    session.execute_command("file.close", &json!({}))?;
    session.execute_command("file.new", &json!({ "blank": true, "size": [960, 540] }))?;
    session.execute_command(
        "file.properties",
        &json!({ "title": title, "subject": "Copia compatible exportada desde Tyhco" }),
    )?;
    let items = payload
        .get("items")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    if items.is_empty() {
        let body = payload
            .get("markdown")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .chars()
            .take(4_000)
            .collect::<String>();
        session.execute_command(
            "slide.new",
            &json!({ "layout": "titleAndContent", "title": title, "body": body }),
        )?;
    }
    for (index, item) in items.iter().enumerate() {
        let item_title = item
            .get("title")
            .and_then(Value::as_str)
            .filter(|value| !value.trim().is_empty())
            .unwrap_or(&title);
        let body = item.get("body").and_then(Value::as_str).unwrap_or_default();
        session.execute_command(
            "slide.new",
            &json!({
                "layout": "titleAndContent",
                "title": item_title,
                "body": body,
            }),
        )?;
        if let Some(png) = item.get("png").and_then(Value::as_str)
            && !png.trim().is_empty()
        {
            session.execute_command(
                "insert.picture",
                &json!({
                    "name": format!("tyhco-visual-{}.png", index + 1),
                    "data": png,
                    "rect": [40, 110, 880, 390],
                }),
            )?;
        }
        if let Some(table) = item.get("table").and_then(Value::as_array)
            && !table.is_empty()
        {
            session.execute_command(
                "insert.table",
                &json!({
                    "rows": table.len(),
                    "cols": table.iter().filter_map(Value::as_array).map(Vec::len).max().unwrap_or(1),
                    "data": table,
                    "rect": [40, 110, 880, 390],
                }),
            )?;
        }
        if let Some(notes) = item.get("notes").and_then(Value::as_str) {
            session.execute_command("slide.notes", &json!({ "text": notes }))?;
        }
    }
    session.execute_command("slide.go", &json!({ "index": 0 }))?;
    Ok(session)
}

/// Writes a portable copy produced by the module editors. Native session files
/// still use workspace_save_session; this command only builds .xlsx/.docx/.pptx/.pdf.
#[tauri::command]
pub fn workspace_export_compatibility(path: String, payload: Value) -> SuiteResult<usize> {
    let target = Path::new(&path);
    let ext = target
        .extension()
        .and_then(|ext| ext.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let title = payload
        .get("title")
        .and_then(Value::as_str)
        .unwrap_or("Exportación Tyhco")
        .to_string();
    let written = match ext.as_str() {
        "xlsx" => {
            let mut book = SheetsSession::new_blank(Some(title.clone()));
            let mut tables = payload
                .get("tables")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            if tables.is_empty() {
                tables = payload
                    .get("items")
                    .and_then(Value::as_array)
                    .map(|items| {
                        vec![json!({
                            "name": "Contenido",
                            "columns": [{"name": "Título"}, {"name": "Contenido"}],
                            "rows": items.iter().map(|item| json!({
                                "Título": item.get("title").and_then(Value::as_str).unwrap_or(""),
                                "Contenido": item.get("body").and_then(Value::as_str).unwrap_or(""),
                            })).collect::<Vec<_>>(),
                        })]
                    })
                    .unwrap_or_default();
            }
            let mut used_names = Vec::new();
            for (index, table) in tables.iter().enumerate() {
                let name = safe_sheet_name(
                    table.get("name").and_then(Value::as_str),
                    index,
                    &mut used_names,
                );
                if index == 0 {
                    book.execute_command("sheet.rename", json!({ "name": name }))?;
                } else {
                    book.execute_command("home.insertSheet", json!({ "name": name }))?;
                }
                book.execute_command(
                    "range.setValues",
                    json!({ "range": "A1", "values": compatibility_table_matrix(table) }),
                )?;
            }
            book.save_path(target)?;
            std::fs::metadata(target)?.len() as usize
        }
        "docx" | "odt" | "rtf" | "html" | "htm" | "md" | "txt" => {
            let mut doc = DocsSession::new_blank(Some(title));
            let text = payload
                .get("markdown")
                .and_then(Value::as_str)
                .unwrap_or_default();
            doc.set_document_text(text)?;
            doc.save_path(target)?;
            std::fs::metadata(target)?.len() as usize
        }
        "pptx" | "potx" | "ppsx" | "deckcraft" => {
            let mut deck = build_presentation(&payload)?;
            deck.save_path(target)?;
            std::fs::metadata(target)?.len() as usize
        }
        "pdf" => {
            let deck = build_presentation(&payload)?;
            let bytes = deck.export_pdf_bytes()?;
            std::fs::write(target, &bytes)?;
            bytes.len()
        }
        _ => {
            return Err(SuiteError::Engine(format!(
                "Formato de exportación compatible no soportado: {ext}"
            )));
        }
    };
    Ok(written)
}

fn collect_document_tables(blocks: &[Value]) -> Vec<Value> {
    blocks
        .iter()
        .filter_map(|block| {
            let cells = block.get("cells").and_then(Value::as_array)?;
            if cells.is_empty() {
                return None;
            }
            let width = cells
                .iter()
                .filter_map(Value::as_array)
                .map(Vec::len)
                .max()
                .unwrap_or(0);
            let index = block
                .get("index")
                .and_then(Value::as_u64)
                .map(|i| i as usize + 1)
                .unwrap_or(1);
            Some(json!({
                "name": format!("Tabla del bloque {index}"),
                "columns": (0..width).map(|i| json!({"name": format!("Columna {}", i + 1), "dataType": "text"})).collect::<Vec<_>>(),
                "rows": cells,
            }))
        })
        .collect()
}

fn collect_slide_import_shape(
    shape: &Value,
    texts: &mut Vec<String>,
    tables: &mut Vec<Value>,
    slide_label: &str,
) {
    if let Some(text) = shape.get("text").and_then(Value::as_str) {
        let text = text.trim();
        if !text.is_empty() {
            texts.push(text.to_string());
        }
    }
    if let Some(cells) = shape
        .get("table")
        .and_then(|table| table.get("cells"))
        .and_then(Value::as_array)
        && !cells.is_empty()
    {
        let shape_name = shape.get("name").and_then(Value::as_str).unwrap_or("Tabla");
        let width = cells
            .iter()
            .filter_map(Value::as_array)
            .map(Vec::len)
            .max()
            .unwrap_or(0);
        tables.push(json!({
            "name": format!("{slide_label} · {shape_name}"),
            "columns": (0..width).map(|i| json!({"name": format!("Columna {}", i + 1), "dataType": "text"})).collect::<Vec<_>>(),
            "rows": cells,
        }));
    }
    if let Some(chart) = shape.get("chart") {
        let categories = chart
            .get("categories")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let series = chart
            .get("series")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let width = series
            .iter()
            .filter_map(|s| s.get("values").and_then(Value::as_array).map(Vec::len))
            .max()
            .unwrap_or(0)
            .max(categories.len());
        if width > 0 && !series.is_empty() {
            let mut columns = vec![json!({"name": "Categoría", "dataType": "text"})];
            for (i, s) in series.iter().enumerate() {
                let name = s
                    .get("name")
                    .and_then(Value::as_str)
                    .filter(|name| !name.trim().is_empty())
                    .unwrap_or("Serie");
                let name = if series.len() > 1 {
                    format!("{name} {}", i + 1)
                } else {
                    name.to_string()
                };
                columns.push(json!({"name": name, "dataType": "number"}));
            }
            let rows = (0..width)
                .map(|i| {
                    let mut row = vec![categories.get(i).cloned().unwrap_or_else(|| json!(i + 1))];
                    for s in &series {
                        row.push(
                            s.get("values")
                                .and_then(Value::as_array)
                                .and_then(|values| values.get(i))
                                .cloned()
                                .unwrap_or(Value::Null),
                        );
                    }
                    row
                })
                .collect::<Vec<_>>();
            let title = chart
                .get("title")
                .and_then(Value::as_str)
                .filter(|title| !title.trim().is_empty())
                .or_else(|| shape.get("name").and_then(Value::as_str))
                .unwrap_or("Gráfico");
            tables.push(json!({"name": format!("{slide_label} · {title}"), "columns": columns, "rows": rows}));
        }
    }
    if let Some(children) = shape.get("children").and_then(Value::as_array) {
        for child in children {
            collect_slide_import_shape(child, texts, tables, slide_label);
        }
    }
}

/// Reads a supported workspace file in a disposable engine session and returns
/// normalized content for importers (Tablero/Colibrí) without opening a visible tab.
#[tauri::command]
pub fn workspace_extract_file(path: String) -> SuiteResult<Value> {
    const MAX_IMPORT_ROWS: u32 = 5_000;
    const MAX_IMPORT_COLS: u32 = 256;

    let file_path = Path::new(&path);
    let module = ModuleKind::from_path(file_path).ok_or_else(|| {
        SuiteError::Engine(format!("Formato no soportado para extracción: {path}"))
    })?;
    let file_name = file_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| path.clone());

    match module {
        ModuleKind::Yiguirro => {
            let mut session = DocsSession::open_path(file_path)?;
            let inspect = session.inspect()?;
            let text = session.export_markdown()?;
            let document = session.run_command("document.inspect", &json!({}))?;
            let tables = document
                .get("blocks")
                .and_then(Value::as_array)
                .map(|blocks| collect_document_tables(blocks))
                .unwrap_or_default();
            Ok(json!({
                "path": path,
                "fileName": file_name,
                "module": module,
                "title": inspect.title,
                "text": text,
                "blocks": inspect.blocks,
                "tables": tables,
                "document": document,
                "pageCount": inspect.page_count,
                "wordCount": inspect.word_count,
            }))
        }
        ModuleKind::Hormiga => {
            let session = SheetsSession::open_path(file_path)?;
            let metas = session.sheets_meta()?;
            let mut sheets = Vec::with_capacity(metas.len());
            for meta in metas {
                let used_rows = meta.used_rows.min(MAX_IMPORT_ROWS);
                let used_cols = meta.used_cols.min(MAX_IMPORT_COLS);
                let mut values = vec![vec![Value::Null; used_cols as usize]; used_rows as usize];
                let mut r0 = 0;
                while r0 < used_rows {
                    let row_count = (used_rows - r0).min(200);
                    let mut c0 = 0;
                    while c0 < used_cols {
                        let col_count = (used_cols - c0).min(64);
                        let slice = session.read_viewport(
                            Some(meta.index),
                            r0,
                            c0,
                            row_count,
                            col_count,
                        )?;
                        for cell in slice.cells {
                            let r = cell.row.saturating_sub(r0) as usize;
                            let c = cell.col.saturating_sub(c0) as usize;
                            if r < values.len() && c < values[r].len() {
                                values[r][c] = cell
                                    .numeric_value
                                    .map(|n| json!(n))
                                    .unwrap_or_else(|| json!(cell.display));
                            }
                        }
                        c0 += col_count;
                    }
                    r0 += row_count;
                }
                sheets.push(json!({
                    "index": meta.index,
                    "name": meta.name,
                    "values": values,
                    "usedRows": used_rows,
                    "usedCols": used_cols,
                    "truncated": meta.used_rows > used_rows || meta.used_cols > used_cols,
                }));
            }
            Ok(json!({
                "path": path,
                "fileName": file_name,
                "module": module,
                "title": file_path.file_stem().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| file_name.clone()),
                "sheets": sheets,
            }))
        }
        ModuleKind::Tucan => {
            let mut session = SlidesSession::open_path(file_path)?;
            let document = session.execute_command("document.inspect", &json!({}))?;
            let meta = session.deck_meta()?;
            let mut slides = serde_json::to_value(&meta.slides)?
                .as_array()
                .cloned()
                .unwrap_or_default();
            let mut tables = Vec::new();
            for (index, slide) in slides.iter_mut().enumerate() {
                let detail =
                    session.execute_command("slide.inspect", &json!({ "index": index }))?;
                let mut texts = Vec::new();
                if let Some(shapes) = detail.get("shapes").and_then(Value::as_array) {
                    let label = format!("Diapositiva {}", index + 1);
                    for shape in shapes {
                        collect_slide_import_shape(shape, &mut texts, &mut tables, &label);
                    }
                }
                if !texts.is_empty() {
                    slide["texts"] = json!(texts);
                }
            }
            Ok(json!({
                "path": path,
                "fileName": file_name,
                "module": module,
                "title": meta.title,
                "slides": slides,
                "tables": tables,
                "document": document,
            }))
        }
        ModuleKind::Board => {
            let session = BoardSession::open_path(file_path)?;
            Ok(json!({
                "path": path,
                "fileName": file_name,
                "module": module,
                "title": session.doc.title,
                "board": session.inspect()?,
            }))
        }
    }
}

// --- Yigüirro ---

#[tauri::command]
pub fn yiguirro_inspect(
    state: State<'_, SharedState>,
    session_id: String,
) -> SuiteResult<DocsInspectDto> {
    let mut guard = lock_state(&state)?;
    guard.docs_mut(&session_id)?.inspect()
}

#[tauri::command]
pub fn yiguirro_run_command(
    state: State<'_, SharedState>,
    session_id: String,
    command: String,
    params: Option<Value>,
) -> SuiteResult<Value> {
    let mut guard = lock_state(&state)?;
    let p = params.unwrap_or_else(|| json!({}));
    guard.docs_mut(&session_id)?.run_command(&command, &p)
}

#[tauri::command]
pub fn yiguirro_set_text(
    state: State<'_, SharedState>,
    session_id: String,
    text: String,
) -> SuiteResult<Value> {
    let mut guard = lock_state(&state)?;
    guard.docs_mut(&session_id)?.set_document_text(&text)
}

#[tauri::command]
pub fn yiguirro_export_pdf(
    state: State<'_, SharedState>,
    session_id: String,
    path: String,
) -> SuiteResult<usize> {
    let guard = lock_state(&state)?;
    let bytes = guard.docs(&session_id)?.export_pdf_bytes()?;
    std::fs::write(&path, &bytes)?;
    Ok(bytes.len())
}

#[tauri::command]
pub fn yiguirro_export_markdown(
    state: State<'_, SharedState>,
    session_id: String,
) -> SuiteResult<String> {
    let guard = lock_state(&state)?;
    guard.docs(&session_id)?.export_markdown()
}

// --- Hormiga ---

#[tauri::command]
pub fn hormiga_sheets_meta(
    state: State<'_, SharedState>,
    session_id: String,
) -> SuiteResult<Vec<SheetMetaDto>> {
    let guard = lock_state(&state)?;
    guard.sheets(&session_id)?.sheets_meta()
}

#[tauri::command]
pub fn hormiga_read_viewport(
    state: State<'_, SharedState>,
    session_id: String,
    sheet: Option<usize>,
    r0: u32,
    c0: u32,
    rows: u32,
    cols: u32,
) -> SuiteResult<ViewportSliceDto> {
    let guard = lock_state(&state)?;
    guard
        .sheets(&session_id)?
        .read_viewport(sheet, r0, c0, rows, cols)
}

#[tauri::command]
pub fn hormiga_execute_command(
    state: State<'_, SharedState>,
    session_id: String,
    command: String,
    params: Option<Value>,
) -> SuiteResult<Value> {
    let mut guard = lock_state(&state)?;
    let p = params.unwrap_or_else(|| json!({}));
    guard.sheets_mut(&session_id)?.execute_command(&command, p)
}

#[tauri::command]
pub fn hormiga_extract_charts(
    state: State<'_, SharedState>,
    session_id: String,
    sheet: Option<usize>,
) -> SuiteResult<Vec<EChartsChartDto>> {
    let guard = lock_state(&state)?;
    guard.sheets(&session_id)?.extract_charts(sheet)
}

#[tauri::command]
pub fn hormiga_export_pdf(
    state: State<'_, SharedState>,
    session_id: String,
    path: String,
    all_sheets: Option<bool>,
) -> SuiteResult<usize> {
    let guard = lock_state(&state)?;
    let bytes = guard
        .sheets(&session_id)?
        .export_pdf_bytes(all_sheets.unwrap_or(false))?;
    std::fs::write(&path, &bytes)?;
    Ok(bytes.len())
}

#[tauri::command]
pub fn hormiga_export_csv(
    state: State<'_, SharedState>,
    session_id: String,
    path: String,
) -> SuiteResult<usize> {
    let guard = lock_state(&state)?;
    let bytes = guard.sheets(&session_id)?.export_csv_bytes()?;
    std::fs::write(&path, &bytes)?;
    Ok(bytes.len())
}

// --- Tucán ---

#[tauri::command]
pub fn tucan_deck_meta(
    state: State<'_, SharedState>,
    session_id: String,
) -> SuiteResult<DeckMetaDto> {
    let guard = lock_state(&state)?;
    guard.slides(&session_id)?.deck_meta()
}

#[tauri::command]
pub fn tucan_execute_command(
    state: State<'_, SharedState>,
    session_id: String,
    command: String,
    params: Option<Value>,
) -> SuiteResult<Value> {
    let mut guard = lock_state(&state)?;
    let p = params.unwrap_or_else(|| json!({}));
    guard.slides_mut(&session_id)?.execute_command(&command, &p)
}

#[tauri::command]
pub fn tucan_place_slide(
    state: State<'_, SharedState>,
    session_id: String,
    slide_index: usize,
) -> SuiteResult<Vec<PlacedShapeDto>> {
    let guard = lock_state(&state)?;
    guard.slides(&session_id)?.place_slide_overlay(slide_index)
}

#[tauri::command]
pub fn tucan_export_pdf(
    state: State<'_, SharedState>,
    session_id: String,
    path: String,
) -> SuiteResult<usize> {
    let guard = lock_state(&state)?;
    let bytes = guard.slides(&session_id)?.export_pdf_bytes()?;
    std::fs::write(&path, &bytes)?;
    Ok(bytes.len())
}

// --- Tablero de Misión ---

#[tauri::command]
pub fn board_inspect(state: State<'_, SharedState>, session_id: String) -> SuiteResult<Value> {
    let guard = lock_state(&state)?;
    guard.board(&session_id)?.inspect()
}

#[tauri::command]
pub fn board_execute_command(
    state: State<'_, SharedState>,
    session_id: String,
    command: String,
    params: Option<Value>,
) -> SuiteResult<Value> {
    let mut guard = lock_state(&state)?;
    let p = params.unwrap_or_else(|| json!({}));
    guard.board_mut(&session_id)?.execute_command(&command, &p)
}

// --- MCP Live Bridge & Telemetry ---

#[tauri::command]
pub fn mcp_list_tools(state: State<'_, SharedState>) -> SuiteResult<Vec<McpToolDef>> {
    let _guard = lock_state(&state)?;
    Ok(crate::mcp::mcp_tools())
}

#[tauri::command]
pub fn mcp_dispatch(state: State<'_, SharedState>, request: JsonRpcRequest) -> SuiteResult<Value> {
    let mut guard = lock_state(&state)?;
    let resp = McpProtocol::handle_request(&mut *guard, request);
    Ok(serde_json::to_value(resp)?)
}

#[tauri::command]
pub fn mcp_telemetry(state: State<'_, SharedState>) -> SuiteResult<Vec<McpTelemetryEvent>> {
    let guard = lock_state(&state)?;
    Ok(guard.telemetry())
}

// --- Fuentes del Sistema (fontdb) ---

#[tauri::command]
pub fn list_system_fonts() -> Vec<crate::fonts::SystemFontInfo> {
    crate::fonts::list_system_fonts()
}

#[tauri::command]
pub fn read_system_font_bytes(family: String) -> Result<String, String> {
    crate::fonts::read_system_font_bytes(&family)
}

// --- Autoguardado local en disco ---

#[tauri::command]
pub fn autosave_write_draft(
    key: String,
    payload_json: String,
) -> Result<crate::autosave::AutosaveMeta, String> {
    crate::autosave::write_draft(&key, &payload_json)
}

#[tauri::command]
pub fn autosave_read_draft(key: String) -> Result<Option<String>, String> {
    crate::autosave::read_draft(&key)
}

#[tauri::command]
pub fn autosave_list_drafts() -> Result<Vec<crate::autosave::AutosaveDraftSummary>, String> {
    crate::autosave::list_drafts()
}

#[tauri::command]
pub fn autosave_delete_draft(key: String) -> Result<(), String> {
    crate::autosave::delete_draft(&key)
}

// --- Traductor local desacoplado ---

#[tauri::command]
pub fn translator_check_status(
    provider: String,
    endpoint: String,
) -> crate::translator::TranslatorStatus {
    crate::translator::check_status(&provider, &endpoint)
}

#[tauri::command]
pub fn translator_translate(
    provider: String,
    endpoint: String,
    text: String,
    source: String,
    target: String,
) -> Result<String, String> {
    crate::translator::translate_text(&provider, &endpoint, &text, &source, &target)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compatibility_export_writes_office_formats() {
        let payload = json!({
            "title": "Copia de prueba",
            "sourceModule": "colibri",
            "markdown": "# Copia de prueba\n\nResumen exportado desde Colibrí.",
            "tables": [{
                "name": "Ventas",
                "columns": [{"name": "Mes"}, {"name": "Valor"}],
                "rows": [{"Mes": "Enero", "Valor": 42}]
            }],
            "items": [{"title": "Indicador", "body": "42 registros", "notes": "Nota de prueba"}]
        });
        for (ext, magic) in [
            ("xlsx", b"PK".as_slice()),
            ("docx", b"PK".as_slice()),
            ("pptx", b"PK".as_slice()),
            ("pdf", b"%PDF".as_slice()),
        ] {
            let path = std::env::temp_dir().join(format!(
                "tyhco-compatibility-{}.{}",
                uuid::Uuid::new_v4(),
                ext
            ));
            let path_string = path.to_string_lossy().to_string();
            let written = workspace_export_compatibility(path_string, payload.clone()).unwrap();
            let bytes = std::fs::read(&path).unwrap();
            assert_eq!(written, bytes.len());
            assert!(bytes.starts_with(magic), "firma inválida para {ext}");
            let _ = std::fs::remove_file(path);
        }
    }
}

// --- Dictado por voz local (cpal + Whisper) ---

#[tauri::command]
pub fn voice_list_models(
    voice_state: State<'_, crate::voice::VoiceRecorderState>,
) -> Result<crate::voice::VoiceStatus, String> {
    crate::voice::list_models(&voice_state)
}

#[tauri::command]
pub fn voice_download_model(model_id: String) -> Result<String, String> {
    crate::voice::download_model(&model_id)
}

#[tauri::command]
pub fn voice_start_recording(
    voice_state: State<'_, crate::voice::VoiceRecorderState>,
) -> Result<(), String> {
    crate::voice::start_recording(&voice_state)
}

#[tauri::command]
pub fn voice_stop_and_transcribe(
    voice_state: State<'_, crate::voice::VoiceRecorderState>,
    language: String,
    model_id: String,
) -> Result<crate::voice::VoiceTranscriptResult, String> {
    crate::voice::stop_and_transcribe(&voice_state, &language, &model_id)
}
