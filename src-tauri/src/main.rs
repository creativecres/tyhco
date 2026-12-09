#![forbid(unsafe_code)]
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if std::env::args().any(|arg| arg == "--mcp") {
        creativecr_workspace_lib::mcp::run_stdio_server();
        return;
    }
    creativecr_workspace_lib::run();
}
