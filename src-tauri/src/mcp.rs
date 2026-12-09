use crate::state::SuiteState;
use serde_json::{Value, json};
use std::io::{self, BufRead, Write};
use std::path::Path;
use suite_core::{
    JsonRpcRequest, McpProtocol, McpTelemetryEvent, McpToolDef, McpToolExecutor, McpToolResult,
    ModuleKind, SuiteError, SuiteResult,
};

impl McpToolExecutor for SuiteState {
    fn tool_definitions(&self) -> Vec<McpToolDef> {
        mcp_tools()
    }

    fn call_tool(&mut self, name: &str, arguments: Value) -> McpToolResult {
        match dispatch_tool(self, name, arguments) {
            Ok(val) => McpToolResult::json_text(&val),
            Err(err) => McpToolResult::error_text(err.to_string()),
        }
    }

    fn record_telemetry(&mut self, event: McpTelemetryEvent) {
        self.push_telemetry(event);
    }
}

pub fn mcp_tools() -> Vec<McpToolDef> {
    vec![
        tool(
            "workspace.list_sessions",
            "Lista todas las sesiones abiertas en CreativeCR Workspace.",
            json!({ "type": "object", "properties": {} }),
        ),
        tool(
            "workspace.create_session",
            "Crea un nuevo documento, hoja, presentación o tablero.",
            json!({
                "type": "object",
                "required": ["module"],
                "properties": {
                    "module": { "type": "string", "enum": ["yiguirro", "hormiga", "tucan", "board"] },
                    "title": { "type": "string" }
                }
            }),
        ),
        tool(
            "workspace.open_file",
            "Abre un archivo local (.docx, .xlsx, .pptx, .ccrboard.json, etc.) en la sesión correspondiente.",
            json!({
                "type": "object",
                "required": ["path"],
                "properties": { "path": { "type": "string" } }
            }),
        ),
        tool(
            "workspace.save_session",
            "Guarda una sesión abierta en disco.",
            json!({
                "type": "object",
                "required": ["sessionId"],
                "properties": {
                    "sessionId": { "type": "string" },
                    "path": { "type": "string" }
                }
            }),
        ),
        tool(
            "workspace.close_session",
            "Cierra una sesión abierta.",
            json!({
                "type": "object",
                "required": ["sessionId"],
                "properties": { "sessionId": { "type": "string" } }
            }),
        ),
        tool(
            "yiguirro.inspect",
            "Inspecciona el documento de Yigüirro (páginas, palabras y bloques).",
            json!({
                "type": "object",
                "required": ["sessionId"],
                "properties": { "sessionId": { "type": "string" } }
            }),
        ),
        tool(
            "yiguirro.run_command",
            "Ejecuta cualquier comando nativo de wordcraft-engine.",
            json!({
                "type": "object",
                "required": ["sessionId", "command"],
                "properties": {
                    "sessionId": { "type": "string" },
                    "command": { "type": "string" },
                    "params": { "type": "object" }
                }
            }),
        ),
        tool(
            "yiguirro.set_text",
            "Reemplaza el texto del cuerpo del documento en Yigüirro.",
            json!({
                "type": "object",
                "required": ["sessionId", "text"],
                "properties": {
                    "sessionId": { "type": "string" },
                    "text": { "type": "string" }
                }
            }),
        ),
        tool(
            "yiguirro.export_pdf",
            "Exporta el documento de Yigüirro a PDF en disco.",
            json!({
                "type": "object",
                "required": ["sessionId", "path"],
                "properties": {
                    "sessionId": { "type": "string" },
                    "path": { "type": "string" }
                }
            }),
        ),
        tool(
            "hormiga.sheets_meta",
            "Devuelve las hojas y rangos usados del libro activo en Hormiga.",
            json!({
                "type": "object",
                "required": ["sessionId"],
                "properties": { "sessionId": { "type": "string" } }
            }),
        ),
        tool(
            "hormiga.read_viewport",
            "Lee un bloque de celdas calculadas, fórmulas y estilos de Hormiga.",
            json!({
                "type": "object",
                "required": ["sessionId"],
                "properties": {
                    "sessionId": { "type": "string" },
                    "sheet": { "type": "integer" },
                    "r0": { "type": "integer" },
                    "c0": { "type": "integer" },
                    "rows": { "type": "integer" },
                    "cols": { "type": "integer" }
                }
            }),
        ),
        tool(
            "hormiga.execute_command",
            "Ejecuta un comando nativo de gridcraft-engine (p.ej. cell.set, insert.chart).",
            json!({
                "type": "object",
                "required": ["sessionId", "command"],
                "properties": {
                    "sessionId": { "type": "string" },
                    "command": { "type": "string" },
                    "params": { "type": "object" }
                }
            }),
        ),
        tool(
            "hormiga.extract_charts",
            "Extrae los datasets resueltos de los gráficos de Hormiga listos para ECharts.",
            json!({
                "type": "object",
                "required": ["sessionId"],
                "properties": {
                    "sessionId": { "type": "string" },
                    "sheet": { "type": "integer" }
                }
            }),
        ),
        tool(
            "hormiga.export_pdf",
            "Exporta el libro de Hormiga a PDF en disco.",
            json!({
                "type": "object",
                "required": ["sessionId", "path"],
                "properties": {
                    "sessionId": { "type": "string" },
                    "path": { "type": "string" },
                    "allSheets": { "type": "boolean" }
                }
            }),
        ),
        tool(
            "tucan.deck_meta",
            "Devuelve las dimensiones y diapositivas de la presentación en Tucán.",
            json!({
                "type": "object",
                "required": ["sessionId"],
                "properties": { "sessionId": { "type": "string" } }
            }),
        ),
        tool(
            "tucan.execute_command",
            "Ejecuta un comando nativo de deckcraft-engine.",
            json!({
                "type": "object",
                "required": ["sessionId", "command"],
                "properties": {
                    "sessionId": { "type": "string" },
                    "command": { "type": "string" },
                    "params": { "type": "object" }
                }
            }),
        ),
        tool(
            "tucan.place_slide",
            "Obtiene los rectángulos de posición de las formas de una diapositiva.",
            json!({
                "type": "object",
                "required": ["sessionId", "slideIndex"],
                "properties": {
                    "sessionId": { "type": "string" },
                    "slideIndex": { "type": "integer" }
                }
            }),
        ),
        tool(
            "tucan.export_pdf",
            "Exporta la presentación de Tucán a PDF en disco.",
            json!({
                "type": "object",
                "required": ["sessionId", "path"],
                "properties": {
                    "sessionId": { "type": "string" },
                    "path": { "type": "string" }
                }
            }),
        ),
        tool(
            "board.inspect",
            "Inspecciona el Tablero de Misión espacial (.ccrboard.json).",
            json!({
                "type": "object",
                "required": ["sessionId"],
                "properties": { "sessionId": { "type": "string" } }
            }),
        ),
        tool(
            "board.execute_command",
            "Ejecuta un comando en el Tablero de Misión (añadir tarjeta, conectar, mover, deshacer).",
            json!({
                "type": "object",
                "required": ["sessionId", "command"],
                "properties": {
                    "sessionId": { "type": "string" },
                    "command": { "type": "string" },
                    "params": { "type": "object" }
                }
            }),
        ),
    ]
}

fn dispatch_tool(state: &mut SuiteState, name: &str, args: Value) -> SuiteResult<Value> {
    match name {
        "workspace.list_sessions" => Ok(json!({
            "activeId": state.active_id,
            "sessions": state.list_sessions()
        })),
        "workspace.create_session" => {
            let module: ModuleKind = serde_json::from_value(
                args.get("module")
                    .cloned()
                    .ok_or_else(|| SuiteError::InvalidParams("Falta 'module'".into()))?,
            )?;
            let title = args
                .get("title")
                .and_then(Value::as_str)
                .map(ToString::to_string);
            Ok(serde_json::to_value(state.create_session(module, title))?)
        }
        "workspace.open_file" => {
            let path = req_str(&args, "path")?;
            Ok(serde_json::to_value(state.open_file(Path::new(&path))?)?)
        }
        "workspace.save_session" => {
            let id = req_str(&args, "sessionId")?;
            let path = args.get("path").and_then(Value::as_str).map(Path::new);
            Ok(serde_json::to_value(state.save_session(&id, path)?)?)
        }
        "workspace.close_session" => {
            let id = req_str(&args, "sessionId")?;
            state.close_session(&id)?;
            Ok(json!({ "closed": id }))
        }
        "yiguirro.inspect" => {
            let id = req_str(&args, "sessionId")?;
            Ok(serde_json::to_value(state.docs_mut(&id)?.inspect()?)?)
        }
        "yiguirro.run_command" => {
            let id = req_str(&args, "sessionId")?;
            let cmd = req_str(&args, "command")?;
            let params = args.get("params").cloned().unwrap_or_else(|| json!({}));
            state.docs_mut(&id)?.run_command(&cmd, &params)
        }
        "yiguirro.set_text" => {
            let id = req_str(&args, "sessionId")?;
            let text = args
                .get("text")
                .and_then(Value::as_str)
                .ok_or_else(|| SuiteError::InvalidParams("Falta 'text'".into()))?;
            state.docs_mut(&id)?.set_document_text(text)
        }
        "yiguirro.export_pdf" => {
            let id = req_str(&args, "sessionId")?;
            let path = req_str(&args, "path")?;
            let bytes = state.docs(&id)?.export_pdf_bytes()?;
            std::fs::write(&path, &bytes)?;
            Ok(json!({ "path": path, "bytes": bytes.len() }))
        }
        "hormiga.sheets_meta" => {
            let id = req_str(&args, "sessionId")?;
            Ok(serde_json::to_value(state.sheets(&id)?.sheets_meta()?)?)
        }
        "hormiga.read_viewport" => {
            let id = req_str(&args, "sessionId")?;
            let sheet = args
                .get("sheet")
                .and_then(Value::as_u64)
                .map(|v| v as usize);
            let r0 = args.get("r0").and_then(Value::as_u64).unwrap_or(0) as u32;
            let c0 = args.get("c0").and_then(Value::as_u64).unwrap_or(0) as u32;
            let rows = args.get("rows").and_then(Value::as_u64).unwrap_or(40) as u32;
            let cols = args.get("cols").and_then(Value::as_u64).unwrap_or(16) as u32;
            Ok(serde_json::to_value(
                state
                    .sheets(&id)?
                    .read_viewport(sheet, r0, c0, rows, cols)?,
            )?)
        }
        "hormiga.execute_command" => {
            let id = req_str(&args, "sessionId")?;
            let cmd = req_str(&args, "command")?;
            let params = args.get("params").cloned().unwrap_or_else(|| json!({}));
            state.sheets_mut(&id)?.execute_command(&cmd, params)
        }
        "hormiga.extract_charts" => {
            let id = req_str(&args, "sessionId")?;
            let sheet = args
                .get("sheet")
                .and_then(Value::as_u64)
                .map(|v| v as usize);
            Ok(serde_json::to_value(
                state.sheets(&id)?.extract_charts(sheet)?,
            )?)
        }
        "hormiga.export_pdf" => {
            let id = req_str(&args, "sessionId")?;
            let path = req_str(&args, "path")?;
            let all = args
                .get("allSheets")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            let bytes = state.sheets(&id)?.export_pdf_bytes(all)?;
            std::fs::write(&path, &bytes)?;
            Ok(json!({ "path": path, "bytes": bytes.len() }))
        }
        "tucan.deck_meta" => {
            let id = req_str(&args, "sessionId")?;
            Ok(serde_json::to_value(state.slides(&id)?.deck_meta()?)?)
        }
        "tucan.execute_command" => {
            let id = req_str(&args, "sessionId")?;
            let cmd = req_str(&args, "command")?;
            let params = args.get("params").cloned().unwrap_or_else(|| json!({}));
            state.slides_mut(&id)?.execute_command(&cmd, &params)
        }
        "tucan.place_slide" => {
            let id = req_str(&args, "sessionId")?;
            let slide_index = args.get("slideIndex").and_then(Value::as_u64).unwrap_or(0) as usize;
            Ok(serde_json::to_value(
                state.slides(&id)?.place_slide_overlay(slide_index)?,
            )?)
        }
        "tucan.export_pdf" => {
            let id = req_str(&args, "sessionId")?;
            let path = req_str(&args, "path")?;
            let bytes = state.slides(&id)?.export_pdf_bytes()?;
            std::fs::write(&path, &bytes)?;
            Ok(json!({ "path": path, "bytes": bytes.len() }))
        }
        "board.inspect" => {
            let id = req_str(&args, "sessionId")?;
            state.board(&id)?.inspect()
        }
        "board.execute_command" => {
            let id = req_str(&args, "sessionId")?;
            let cmd = req_str(&args, "command")?;
            let params = args.get("params").cloned().unwrap_or_else(|| json!({}));
            state.board_mut(&id)?.execute_command(&cmd, &params)
        }
        other => Err(SuiteError::Mcp(format!(
            "Herramienta MCP desconocida: {other}"
        ))),
    }
}

fn req_str(args: &Value, key: &str) -> SuiteResult<String> {
    args.get(key)
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .ok_or_else(|| SuiteError::InvalidParams(format!("Falta '{key}'")))
}

/// Runs the standalone JSON-RPC 2.0 MCP server over stdin/stdout (`--mcp`).
pub fn run_stdio_server() {
    let mut state = SuiteState::new();
    let stdin = io::stdin();
    let mut stdout = io::stdout().lock();

    for line_res in stdin.lock().lines() {
        let Ok(line) = line_res else {
            break;
        };
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        match serde_json::from_str::<JsonRpcRequest>(trimmed) {
            Ok(req) => {
                if let Some(resp) = McpProtocol::handle_request(&mut state, req)
                    && let Ok(out) = serde_json::to_string(&resp)
                {
                    let _ = writeln!(stdout, "{out}");
                    let _ = stdout.flush();
                }
            }
            Err(err) => {
                let resp = suite_core::JsonRpcResponse::err(
                    Value::Null,
                    -32700,
                    format!("JSON inválido: {err}"),
                );
                if let Ok(out) = serde_json::to_string(&resp) {
                    let _ = writeln!(stdout, "{out}");
                    let _ = stdout.flush();
                }
            }
        }
    }
}

fn tool(name: &str, description: &str, input_schema: Value) -> McpToolDef {
    McpToolDef {
        name: name.to_string(),
        description: description.to_string(),
        input_schema,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use suite_core::MCP_PROTOCOL_VERSION;

    fn call_mcp(state: &mut SuiteState, id: i64, method: &str, params: Option<Value>) -> Value {
        let resp = McpProtocol::handle_request(
            state,
            JsonRpcRequest {
                jsonrpc: "2.0".into(),
                id: Some(json!(id)),
                method: method.into(),
                params,
            },
        )
        .expect("JSON-RPC response expected");
        assert!(
            resp.error.is_none(),
            "unexpected RPC error: {:?}",
            resp.error
        );
        resp.result.expect("result present")
    }

    fn call_tool_json(state: &mut SuiteState, id: i64, name: &str, arguments: Value) -> Value {
        let res = call_mcp(
            state,
            id,
            "tools/call",
            Some(json!({ "name": name, "arguments": arguments })),
        );
        assert_eq!(res["isError"], false, "tool {name} returned error: {res}");
        let text = res["content"][0]["text"]
            .as_str()
            .expect("text content in tool result");
        serde_json::from_str(text).expect("tool output is valid JSON")
    }

    #[test]
    fn mcp_five_domain_integration() {
        let mut state = SuiteState::new();

        let init = call_mcp(&mut state, 1, "initialize", None);
        assert_eq!(init["protocolVersion"], MCP_PROTOCOL_VERSION);

        let tools = call_mcp(&mut state, 2, "tools/list", None);
        assert_eq!(tools["tools"].as_array().unwrap().len(), 20);

        let doc = call_tool_json(
            &mut state,
            3,
            "workspace.create_session",
            json!({ "module": "yiguirro", "title": "Doc MCP" }),
        );
        let doc_id = doc["id"].as_str().unwrap().to_string();

        call_tool_json(
            &mut state,
            4,
            "yiguirro.set_text",
            json!({ "sessionId": doc_id, "text": "CreativeCR Workspace MCP prueba" }),
        );
        let doc_info = call_tool_json(
            &mut state,
            5,
            "yiguirro.inspect",
            json!({ "sessionId": doc_id }),
        );
        assert!(doc_info["wordCount"].as_u64().unwrap() >= 4);
        assert!(doc_info["pageCount"].as_u64().unwrap() >= 1);

        let sheet = call_tool_json(
            &mut state,
            6,
            "workspace.create_session",
            json!({ "module": "hormiga", "title": "Sheet MCP" }),
        );
        let sheet_id = sheet["id"].as_str().unwrap().to_string();

        call_tool_json(
            &mut state,
            7,
            "hormiga.execute_command",
            json!({ "sessionId": sheet_id, "command": "cell.set", "params": { "cell": "A1", "input": "15" } }),
        );
        call_tool_json(
            &mut state,
            8,
            "hormiga.execute_command",
            json!({ "sessionId": sheet_id, "command": "cell.set", "params": { "cell": "A2", "input": "27" } }),
        );
        call_tool_json(
            &mut state,
            9,
            "hormiga.execute_command",
            json!({ "sessionId": sheet_id, "command": "cell.set", "params": { "cell": "A3", "input": "=SUM(A1:A2)" } }),
        );
        let vp = call_tool_json(
            &mut state,
            10,
            "hormiga.read_viewport",
            json!({ "sessionId": sheet_id, "r0": 0, "c0": 0, "rows": 5, "cols": 2 }),
        );
        let a3 = vp["cells"]
            .as_array()
            .unwrap()
            .iter()
            .find(|c| c["row"] == 2 && c["col"] == 0)
            .unwrap();
        assert_eq!(a3["display"], "42");

        let deck = call_tool_json(
            &mut state,
            11,
            "workspace.create_session",
            json!({ "module": "tucan", "title": "Deck MCP" }),
        );
        let deck_id = deck["id"].as_str().unwrap().to_string();
        let meta = call_tool_json(
            &mut state,
            12,
            "tucan.deck_meta",
            json!({ "sessionId": deck_id }),
        );
        assert_eq!(meta["slides"].as_array().unwrap().len(), 1);
        let placed = call_tool_json(
            &mut state,
            13,
            "tucan.place_slide",
            json!({ "sessionId": deck_id, "slideIndex": 0 }),
        );
        assert!(placed.is_array());

        let brd = call_tool_json(
            &mut state,
            14,
            "workspace.create_session",
            json!({ "module": "board", "title": "Board MCP" }),
        );
        let brd_id = brd["id"].as_str().unwrap().to_string();
        let added = call_tool_json(
            &mut state,
            15,
            "board.execute_command",
            json!({ "sessionId": brd_id, "command": "board.addNode", "params": { "title": "Nodo E2E" } }),
        );
        let new_node_id = added["id"].as_str().unwrap().to_string();
        call_tool_json(
            &mut state,
            16,
            "board.execute_command",
            json!({ "sessionId": brd_id, "command": "board.connect", "params": { "from": "mission-root", "to": new_node_id } }),
        );
        let brd_doc = call_tool_json(
            &mut state,
            17,
            "board.inspect",
            json!({ "sessionId": brd_id }),
        );
        assert_eq!(brd_doc["nodes"].as_array().unwrap().len(), 2);
        assert_eq!(brd_doc["edges"].as_array().unwrap().len(), 1);

        let listed = call_tool_json(&mut state, 18, "workspace.list_sessions", json!({}));
        assert_eq!(listed["sessions"].as_array().unwrap().len(), 4);
        assert!(state.telemetry().len() >= 18);
    }
}
