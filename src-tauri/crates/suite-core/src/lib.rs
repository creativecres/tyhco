#![forbid(unsafe_code)]

pub mod error;
pub mod mcp;
pub mod types;
pub mod workspace;

pub use error::{SuiteError, SuiteResult};
pub use mcp::{
    JsonRpcError, JsonRpcRequest, JsonRpcResponse, MCP_PROTOCOL_VERSION, McpContent, McpProtocol,
    McpTelemetryEvent, McpToolDef, McpToolExecutor, McpToolResult,
};
pub use types::{CommandDescriptor, ModuleKind, RenderedFrame, SessionSummary};
pub use workspace::{RecentEntry, RecentStore};

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};
    use std::path::PathBuf;

    struct DummyExec {
        events: Vec<McpTelemetryEvent>,
    }

    impl McpToolExecutor for DummyExec {
        fn tool_definitions(&self) -> Vec<McpToolDef> {
            vec![McpToolDef {
                name: "workspace.ping".to_string(),
                description: "Ping tool".to_string(),
                input_schema: json!({ "type": "object", "properties": {} }),
            }]
        }

        fn call_tool(&mut self, name: &str, _arguments: Value) -> McpToolResult {
            if name == "workspace.ping" {
                McpToolResult::json_text(&json!({ "pong": true }))
            } else {
                McpToolResult::error_text("unknown tool")
            }
        }

        fn record_telemetry(&mut self, event: McpTelemetryEvent) {
            self.events.push(event);
        }
    }

    #[test]
    fn mcp_lifecycle_and_tool_call() {
        let mut exec = DummyExec { events: Vec::new() };

        let init = McpProtocol::handle_request(
            &mut exec,
            JsonRpcRequest {
                jsonrpc: "2.0".into(),
                id: Some(json!(1)),
                method: "initialize".into(),
                params: None,
            },
        )
        .expect("initialize returns response");
        assert!(init.error.is_none());
        assert_eq!(
            init.result.as_ref().unwrap()["protocolVersion"],
            MCP_PROTOCOL_VERSION
        );

        let notif = McpProtocol::handle_request(
            &mut exec,
            JsonRpcRequest {
                jsonrpc: "2.0".into(),
                id: None,
                method: "notifications/initialized".into(),
                params: None,
            },
        );
        assert!(notif.is_none());

        let list = McpProtocol::handle_request(
            &mut exec,
            JsonRpcRequest {
                jsonrpc: "2.0".into(),
                id: Some(json!(2)),
                method: "tools/list".into(),
                params: None,
            },
        )
        .unwrap();
        assert_eq!(list.result.unwrap()["tools"].as_array().unwrap().len(), 1);

        let call = McpProtocol::handle_request(
            &mut exec,
            JsonRpcRequest {
                jsonrpc: "2.0".into(),
                id: Some(json!(3)),
                method: "tools/call".into(),
                params: Some(json!({ "name": "workspace.ping", "arguments": {} })),
            },
        )
        .unwrap();
        assert_eq!(call.result.unwrap()["isError"], false);

        let bad = McpProtocol::handle_request(
            &mut exec,
            JsonRpcRequest {
                jsonrpc: "2.0".into(),
                id: Some(json!(4)),
                method: "unknown/method".into(),
                params: None,
            },
        )
        .unwrap();
        assert_eq!(bad.error.unwrap().code, -32601);
        assert_eq!(exec.events.len(), 4);
    }

    #[test]
    fn recent_store_persists_and_dedups() {
        let tmp = std::env::temp_dir().join(format!("ccr-recent-{}.json", uuid::Uuid::new_v4()));
        let mut store = RecentStore::load_from(Some(tmp.clone()));
        store
            .record(&PathBuf::from("C:/docs/a.docx"), "Doc A", ModuleKind::Yiguirro)
            .unwrap();
        store
            .record(&PathBuf::from("C:/docs/b.xlsx"), "Sheet B", ModuleKind::Hormiga)
            .unwrap();
        store
            .record(&PathBuf::from("C:/docs/a.docx"), "Doc A v2", ModuleKind::Yiguirro)
            .unwrap();

        let reloaded = RecentStore::load_from(Some(tmp.clone()));
        assert_eq!(reloaded.entries().len(), 2);
        assert_eq!(reloaded.entries()[0].title, "Doc A v2");
        let _ = std::fs::remove_file(tmp);
    }
}
