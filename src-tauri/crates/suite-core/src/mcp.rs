use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::time::Instant;
use uuid::Uuid;

pub const MCP_PROTOCOL_VERSION: &str = "2024-11-05";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JsonRpcRequest {
    pub jsonrpc: String,
    #[serde(default)]
    pub id: Option<Value>,
    pub method: String,
    #[serde(default)]
    pub params: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JsonRpcError {
    pub code: i64,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JsonRpcResponse {
    pub jsonrpc: String,
    pub id: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<JsonRpcError>,
}

impl JsonRpcResponse {
    pub fn ok(id: Value, result: Value) -> Self {
        Self {
            jsonrpc: "2.0".to_string(),
            id,
            result: Some(result),
            error: None,
        }
    }

    pub fn err(id: Value, code: i64, message: impl Into<String>) -> Self {
        Self {
            jsonrpc: "2.0".to_string(),
            id,
            result: None,
            error: Some(JsonRpcError {
                code,
                message: message.into(),
                data: None,
            }),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpToolDef {
    pub name: String,
    pub description: String,
    pub input_schema: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum McpContent {
    Text { text: String },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpToolResult {
    pub content: Vec<McpContent>,
    #[serde(default)]
    pub is_error: bool,
}

impl McpToolResult {
    pub fn json_text(value: &Value) -> Self {
        let text = serde_json::to_string_pretty(value).unwrap_or_else(|_| value.to_string());
        Self {
            content: vec![McpContent::Text { text }],
            is_error: false,
        }
    }

    pub fn error_text(msg: impl Into<String>) -> Self {
        Self {
            content: vec![McpContent::Text { text: msg.into() }],
            is_error: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpTelemetryEvent {
    pub id: String,
    pub timestamp: String,
    pub method: String,
    pub tool: Option<String>,
    pub ok: bool,
    pub duration_ms: u64,
    pub summary: String,
}

/// Trait implemented by the host workspace state to serve MCP tools uniformly.
pub trait McpToolExecutor {
    fn tool_definitions(&self) -> Vec<McpToolDef>;
    fn call_tool(&mut self, name: &str, arguments: Value) -> McpToolResult;
    fn record_telemetry(&mut self, event: McpTelemetryEvent);
}

pub struct McpProtocol;

impl McpProtocol {
    pub fn handle_request<E: McpToolExecutor>(
        executor: &mut E,
        req: JsonRpcRequest,
    ) -> Option<JsonRpcResponse> {
        // Notifications do not have an `id` and expect no JSON-RPC response.
        if req.method == "notifications/initialized" || req.id.is_none() {
            return None;
        }
        let id = req.id.unwrap_or(Value::Null);
        let start = Instant::now();

        let (resp, tool_name, ok, summary) = match req.method.as_str() {
            "initialize" => {
                let result = json!({
                    "protocolVersion": MCP_PROTOCOL_VERSION,
                    "capabilities": {
                        "tools": { "listChanged": false }
                    },
                    "serverInfo": {
                        "name": "creativecr-workspace",
                        "version": env!("CARGO_PKG_VERSION")
                    }
                });
                (
                    JsonRpcResponse::ok(id, result),
                    None,
                    true,
                    "Sesión MCP inicializada".to_string(),
                )
            }
            "ping" => (
                JsonRpcResponse::ok(id, json!({})),
                None,
                true,
                "ping".to_string(),
            ),
            "tools/list" => {
                let tools = executor.tool_definitions();
                let count = tools.len();
                (
                    JsonRpcResponse::ok(id, json!({ "tools": tools })),
                    None,
                    true,
                    format!("{count} herramientas listadas"),
                )
            }
            "tools/call" => {
                let params = req.params.unwrap_or_else(|| json!({}));
                let name = params
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_string();
                if name.is_empty() {
                    (
                        JsonRpcResponse::err(id, -32602, "Falta el campo 'name' en tools/call"),
                        None,
                        false,
                        "Falta nombre de herramienta".to_string(),
                    )
                } else {
                    let args = params.get("arguments").cloned().unwrap_or_else(|| json!({}));
                    let tool_res = executor.call_tool(&name, args);
                    let ok = !tool_res.is_error;
                    let summary = if ok {
                        format!("Herramienta '{name}' ejecutada")
                    } else {
                        format!("Error en herramienta '{name}'")
                    };
                    let val = serde_json::to_value(&tool_res).unwrap_or_else(|_| json!({}));
                    (JsonRpcResponse::ok(id, val), Some(name), ok, summary)
                }
            }
            other => (
                JsonRpcResponse::err(id, -32601, format!("Método MCP no soportado: {other}")),
                None,
                false,
                format!("Método desconocido: {other}"),
            ),
        };

        executor.record_telemetry(McpTelemetryEvent {
            id: Uuid::new_v4().to_string(),
            timestamp: Utc::now().to_rfc3339(),
            method: req.method,
            tool: tool_name,
            ok,
            duration_ms: start.elapsed().as_millis() as u64,
            summary,
        });

        Some(resp)
    }
}
