#![forbid(unsafe_code)]

pub mod autosave;
pub mod commands;
pub mod fonts;
pub mod mcp;
pub mod state;
pub mod translator;
pub mod voice;

use state::{SharedState, SuiteState};
use suite_core::ModuleKind;
use tauri::http::Response;

fn handle_render_protocol(shared: &SharedState, uri: &tauri::http::Uri) -> Response<Vec<u8>> {
    let raw_path = uri.path();
    let trimmed = raw_path.trim_start_matches('/');
    // Supports both `ccr://render/docs/{id}/{page}` (host="render", path="/docs/...")
    // and `http://ccr.localhost/render/docs/{id}/{page}` (path="/render/docs/...").
    let effective = trimmed.strip_prefix("render/").unwrap_or(trimmed);
    let parts: Vec<&str> = effective.split('/').collect();

    if parts.len() < 3 {
        return text_response(400, "Ruta de renderizado inválida");
    }

    let module = parts[0];
    let session_id = parts[1];
    let index: usize = match parts[2].parse() {
        Ok(i) => i,
        Err(_) => return text_response(400, "Índice de página/diapositiva inválido"),
    };

    let mut scale: f64 = 1.5;
    let mut dark = false;
    let mut edit = true;

    if let Some(q) = uri.query() {
        for pair in q.split('&') {
            if let Some((k, v)) = pair.split_once('=') {
                match k {
                    "scale" => {
                        if let Ok(parsed) = v.parse::<f64>() {
                            scale = parsed;
                        }
                    }
                    "dark" => dark = v == "1" || v == "true",
                    "edit" => edit = v == "1" || v == "true",
                    _ => {}
                }
            }
        }
    }

    let Ok(mut guard) = shared.lock() else {
        return text_response(500, "Estado bloqueado");
    };

    match guard.render_frame(module, session_id, index, scale, dark, edit) {
        Ok(frame) => Response::builder()
            .status(200)
            .header("Content-Type", "image/png")
            .header("Access-Control-Allow-Origin", "*")
            .header("Cache-Control", "no-store")
            .header("X-Frame-Width", frame.width.to_string())
            .header("X-Frame-Height", frame.height.to_string())
            .body(frame.png_bytes)
            .unwrap_or_else(|_| text_response(500, "Error construyendo respuesta PNG")),
        Err(err) => text_response(404, &err.to_string()),
    }
}

fn text_response(status: u16, msg: &str) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header("Content-Type", "text/plain; charset=utf-8")
        .header("Access-Control-Allow-Origin", "*")
        .body(msg.as_bytes().to_vec())
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

fn parse_module_arg(raw: &str) -> Option<ModuleKind> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "yiguirro" => Some(ModuleKind::Yiguirro),
        "hormiga" => Some(ModuleKind::Hormiga),
        "tucan" => Some(ModuleKind::Tucan),
        "board" | "tablero" => Some(ModuleKind::Board),
        _ => None,
    }
}

fn apply_module_arg(shared: &SharedState, raw: &str, standalone: bool) {
    let normalized = raw.trim().to_ascii_lowercase();
    let Ok(mut guard) = shared.lock() else {
        return;
    };
    if normalized == "colibri" || normalized == "colibrí" {
        guard.startup_module = Some("colibri".to_string());
        guard.startup_standalone = standalone;
        return;
    }
    if let Some(kind) = parse_module_arg(&normalized) {
        if standalone {
            guard.startup_module = Some(
                match kind {
                    ModuleKind::Yiguirro => "yiguirro",
                    ModuleKind::Hormiga => "hormiga",
                    ModuleKind::Tucan => "tucan",
                    ModuleKind::Board => "board",
                }
                .to_string(),
            );
            guard.startup_standalone = true;
        }
        let _ = guard.create_session(kind, None);
    }
}

fn apply_startup_args(shared: &SharedState) {
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        if let Some(val) = arg.strip_prefix("--standalone-module=") {
            apply_module_arg(shared, val, true);
            continue;
        }
        if arg == "--standalone-module" {
            if let Some(val) = args.next() {
                apply_module_arg(shared, &val, true);
            }
            continue;
        }
        if let Some(val) = arg.strip_prefix("--module=") {
            apply_module_arg(shared, val, false);
            continue;
        }
        if arg == "--module" {
            if let Some(val) = args.next() {
                apply_module_arg(shared, &val, false);
            }
            continue;
        }
        if arg.starts_with('-') {
            continue;
        }
        let path = std::path::Path::new(&arg);
        if path.is_file()
            && let Ok(mut guard) = shared.lock()
        {
            let _ = guard.open_file(path);
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _ = tracing_subscriber::fmt()
        .with_writer(std::io::stderr)
        .with_env_filter("info")
        .try_init();

    let shared = SuiteState::new_shared();
    apply_startup_args(&shared);
    let proto_state = shared.clone();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(shared)
        .manage(voice::VoiceRecorderState::default())
        .register_uri_scheme_protocol("ccr", move |_ctx, request| {
            handle_render_protocol(&proto_state, request.uri())
        })
        .invoke_handler(tauri::generate_handler![
            commands::workspace_list_sessions,
            commands::workspace_startup_module,
            commands::workspace_create_session,
            commands::workspace_open_file,
            commands::workspace_save_session,
            commands::workspace_close_session,
            commands::workspace_set_active,
            commands::workspace_recent_files,
            commands::workspace_list_commands,
            commands::workspace_read_file_bytes,
            commands::workspace_write_file_bytes,
            commands::workspace_extract_file,
            commands::workspace_export_compatibility,
            commands::yiguirro_inspect,
            commands::yiguirro_run_command,
            commands::yiguirro_set_text,
            commands::yiguirro_export_pdf,
            commands::yiguirro_export_markdown,
            commands::hormiga_sheets_meta,
            commands::hormiga_read_viewport,
            commands::hormiga_execute_command,
            commands::hormiga_extract_charts,
            commands::hormiga_export_pdf,
            commands::hormiga_export_csv,
            commands::tucan_deck_meta,
            commands::tucan_execute_command,
            commands::tucan_place_slide,
            commands::tucan_export_pdf,
            commands::board_inspect,
            commands::board_execute_command,
            commands::mcp_list_tools,
            commands::mcp_dispatch,
            commands::mcp_telemetry,
            commands::list_system_fonts,
            commands::read_system_font_bytes,
            commands::autosave_write_draft,
            commands::autosave_read_draft,
            commands::autosave_list_drafts,
            commands::autosave_delete_draft,
            commands::translator_check_status,
            commands::translator_translate,
            commands::voice_list_models,
            commands::voice_download_model,
            commands::voice_start_recording,
            commands::voice_stop_and_transcribe,
        ])
        .run(tauri::generate_context!())
        .expect("Error ejecutando CreativeCR Workspace");
}
