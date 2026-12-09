use std::collections::{HashMap, VecDeque};
use std::path::Path;
use std::sync::{Arc, Mutex};
use suite_board::BoardSession;
use suite_core::{
    CommandDescriptor, McpTelemetryEvent, ModuleKind, RecentEntry, RecentStore, RenderedFrame,
    SessionSummary, SuiteError, SuiteResult,
};
use suite_docs::DocsSession;
use suite_sheets::SheetsSession;
use suite_slides::SlidesSession;
use uuid::Uuid;

const MAX_TELEMETRY_EVENTS: usize = 200;

pub enum ActiveSession {
    Yiguirro(DocsSession),
    Hormiga(SheetsSession),
    Tucan(SlidesSession),
    Board(BoardSession),
}

impl ActiveSession {
    pub fn module(&self) -> ModuleKind {
        match self {
            Self::Yiguirro(_) => ModuleKind::Yiguirro,
            Self::Hormiga(_) => ModuleKind::Hormiga,
            Self::Tucan(_) => ModuleKind::Tucan,
            Self::Board(_) => ModuleKind::Board,
        }
    }

    pub fn summary(&self, id: &str) -> SessionSummary {
        match self {
            Self::Yiguirro(s) => s.summary(id),
            Self::Hormiga(s) => s.summary(id),
            Self::Tucan(s) => s.summary(id),
            Self::Board(s) => s.summary(id),
        }
    }

    pub fn commands(&self) -> Vec<CommandDescriptor> {
        match self {
            Self::Yiguirro(s) => s.commands(),
            Self::Hormiga(s) => s.commands(),
            Self::Tucan(s) => s.commands(),
            Self::Board(s) => s.commands(),
        }
    }

    pub fn save_path(&mut self, path: &Path) -> SuiteResult<()> {
        match self {
            Self::Yiguirro(s) => s.save_path(path),
            Self::Hormiga(s) => s.save_path(path),
            Self::Tucan(s) => s.save_path(path),
            Self::Board(s) => s.save_path(path),
        }
    }

    pub fn mark_saved_at(&mut self, path: &Path) -> SuiteResult<()> {
        match self {
            Self::Yiguirro(s) => {
                s.mark_saved_at(path);
                Ok(())
            }
            Self::Hormiga(s) => s.mark_saved_at(path),
            Self::Tucan(s) => s.mark_saved_at(path),
            Self::Board(s) => {
                s.mark_saved_at(path);
                Ok(())
            }
        }
    }
}

pub struct SuiteState {
    pub sessions: HashMap<String, ActiveSession>,
    pub order: Vec<String>,
    pub active_id: Option<String>,
    pub recent: RecentStore,
    pub mcp_log: VecDeque<McpTelemetryEvent>,
    pub startup_module: Option<String>,
    pub startup_standalone: bool,
}

pub type SharedState = Arc<Mutex<SuiteState>>;

impl Default for SuiteState {
    fn default() -> Self {
        Self::new()
    }
}

impl SuiteState {
    pub fn new() -> Self {
        Self {
            sessions: HashMap::new(),
            order: Vec::new(),
            active_id: None,
            recent: RecentStore::load_default(),
            mcp_log: VecDeque::with_capacity(MAX_TELEMETRY_EVENTS),
            startup_module: None,
            startup_standalone: false,
        }
    }

    pub fn new_shared() -> SharedState {
        Arc::new(Mutex::new(Self::new()))
    }

    pub fn list_sessions(&self) -> Vec<SessionSummary> {
        self.order
            .iter()
            .filter_map(|id| self.sessions.get(id).map(|s| s.summary(id)))
            .collect()
    }

    pub fn create_session(&mut self, module: ModuleKind, title: Option<String>) -> SessionSummary {
        let id = Uuid::new_v4().to_string();
        let session = match module {
            ModuleKind::Yiguirro => ActiveSession::Yiguirro(DocsSession::new_blank(title)),
            ModuleKind::Hormiga => ActiveSession::Hormiga(SheetsSession::new_blank(title)),
            ModuleKind::Tucan => ActiveSession::Tucan(SlidesSession::new_blank(title)),
            ModuleKind::Board => ActiveSession::Board(BoardSession::new_blank(title)),
        };
        let summary = session.summary(&id);
        self.sessions.insert(id.clone(), session);
        self.order.push(id.clone());
        self.active_id = Some(id);
        summary
    }

    pub fn open_file(&mut self, path: &Path) -> SuiteResult<SessionSummary> {
        let canonical_str = path.to_string_lossy().to_string();
        for id in &self.order {
            if let Some(s) = self.sessions.get(id) {
                let existing = s.summary(id);
                if existing.path.as_deref() == Some(canonical_str.as_str()) {
                    self.active_id = Some(id.clone());
                    return Ok(existing);
                }
            }
        }

        let module = ModuleKind::from_path(path).ok_or_else(|| {
            SuiteError::InvalidParams(format!(
                "Extensión de archivo no soportada: {}",
                path.display()
            ))
        })?;
        let session = match module {
            ModuleKind::Yiguirro => ActiveSession::Yiguirro(DocsSession::open_path(path)?),
            ModuleKind::Hormiga => ActiveSession::Hormiga(SheetsSession::open_path(path)?),
            ModuleKind::Tucan => ActiveSession::Tucan(SlidesSession::open_path(path)?),
            ModuleKind::Board => ActiveSession::Board(BoardSession::open_path(path)?),
        };
        let id = Uuid::new_v4().to_string();
        let summary = session.summary(&id);
        let _ = self.recent.record(path, &summary.title, module);
        self.sessions.insert(id.clone(), session);
        self.order.push(id.clone());
        self.active_id = Some(id);
        Ok(summary)
    }

    pub fn save_session(&mut self, id: &str, path: Option<&Path>) -> SuiteResult<SessionSummary> {
        let target_path = if let Some(p) = path {
            p.to_path_buf()
        } else {
            let existing = self
                .sessions
                .get(id)
                .ok_or_else(|| SuiteError::NotFound(id.to_string()))?
                .summary(id)
                .path
                .ok_or_else(|| {
                    SuiteError::InvalidParams(
                        "La sesión no tiene ruta asignada; usa Guardar como".to_string(),
                    )
                })?;
            std::path::PathBuf::from(existing)
        };

        let session = self
            .sessions
            .get_mut(id)
            .ok_or_else(|| SuiteError::NotFound(id.to_string()))?;
        session.save_path(&target_path)?;
        let summary = session.summary(id);
        let _ = self
            .recent
            .record(&target_path, &summary.title, summary.module);
        Ok(summary)
    }

    pub fn record_saved_file(&mut self, id: &str, path: &Path) -> SuiteResult<SessionSummary> {
        let session = self
            .sessions
            .get_mut(id)
            .ok_or_else(|| SuiteError::NotFound(id.to_string()))?;
        session.mark_saved_at(path)?;
        let summary = session.summary(id);
        let _ = self.recent.record(path, &summary.title, summary.module);
        Ok(summary)
    }

    pub fn close_session(&mut self, id: &str) -> SuiteResult<()> {
        if self.sessions.remove(id).is_none() {
            return Err(SuiteError::NotFound(id.to_string()));
        }
        self.order.retain(|x| x != id);
        if self.active_id.as_deref() == Some(id) {
            self.active_id = self.order.last().cloned();
        }
        Ok(())
    }

    pub fn set_active(&mut self, id: &str) -> SuiteResult<SessionSummary> {
        let s = self
            .sessions
            .get(id)
            .ok_or_else(|| SuiteError::NotFound(id.to_string()))?;
        self.active_id = Some(id.to_string());
        Ok(s.summary(id))
    }

    pub fn recent_files(&self) -> &[RecentEntry] {
        self.recent.entries()
    }

    pub fn docs_mut(&mut self, id: &str) -> SuiteResult<&mut DocsSession> {
        let s = self
            .sessions
            .get_mut(id)
            .ok_or_else(|| SuiteError::NotFound(id.to_string()))?;
        match s {
            ActiveSession::Yiguirro(d) => Ok(d),
            other => Err(SuiteError::WrongModule {
                expected: "yiguirro".into(),
                actual: other.module().display_name().into(),
            }),
        }
    }

    pub fn docs(&self, id: &str) -> SuiteResult<&DocsSession> {
        let s = self
            .sessions
            .get(id)
            .ok_or_else(|| SuiteError::NotFound(id.to_string()))?;
        match s {
            ActiveSession::Yiguirro(d) => Ok(d),
            other => Err(SuiteError::WrongModule {
                expected: "yiguirro".into(),
                actual: other.module().display_name().into(),
            }),
        }
    }

    pub fn sheets_mut(&mut self, id: &str) -> SuiteResult<&mut SheetsSession> {
        let s = self
            .sessions
            .get_mut(id)
            .ok_or_else(|| SuiteError::NotFound(id.to_string()))?;
        match s {
            ActiveSession::Hormiga(d) => Ok(d),
            other => Err(SuiteError::WrongModule {
                expected: "hormiga".into(),
                actual: other.module().display_name().into(),
            }),
        }
    }

    pub fn sheets(&self, id: &str) -> SuiteResult<&SheetsSession> {
        let s = self
            .sessions
            .get(id)
            .ok_or_else(|| SuiteError::NotFound(id.to_string()))?;
        match s {
            ActiveSession::Hormiga(d) => Ok(d),
            other => Err(SuiteError::WrongModule {
                expected: "hormiga".into(),
                actual: other.module().display_name().into(),
            }),
        }
    }

    pub fn slides_mut(&mut self, id: &str) -> SuiteResult<&mut SlidesSession> {
        let s = self
            .sessions
            .get_mut(id)
            .ok_or_else(|| SuiteError::NotFound(id.to_string()))?;
        match s {
            ActiveSession::Tucan(d) => Ok(d),
            other => Err(SuiteError::WrongModule {
                expected: "tucan".into(),
                actual: other.module().display_name().into(),
            }),
        }
    }

    pub fn slides(&self, id: &str) -> SuiteResult<&SlidesSession> {
        let s = self
            .sessions
            .get(id)
            .ok_or_else(|| SuiteError::NotFound(id.to_string()))?;
        match s {
            ActiveSession::Tucan(d) => Ok(d),
            other => Err(SuiteError::WrongModule {
                expected: "tucan".into(),
                actual: other.module().display_name().into(),
            }),
        }
    }

    pub fn board_mut(&mut self, id: &str) -> SuiteResult<&mut BoardSession> {
        let s = self
            .sessions
            .get_mut(id)
            .ok_or_else(|| SuiteError::NotFound(id.to_string()))?;
        match s {
            ActiveSession::Board(d) => Ok(d),
            other => Err(SuiteError::WrongModule {
                expected: "board".into(),
                actual: other.module().display_name().into(),
            }),
        }
    }

    pub fn board(&self, id: &str) -> SuiteResult<&BoardSession> {
        let s = self
            .sessions
            .get(id)
            .ok_or_else(|| SuiteError::NotFound(id.to_string()))?;
        match s {
            ActiveSession::Board(d) => Ok(d),
            other => Err(SuiteError::WrongModule {
                expected: "board".into(),
                actual: other.module().display_name().into(),
            }),
        }
    }

    pub fn render_frame(
        &mut self,
        module: &str,
        id: &str,
        index: usize,
        scale: f64,
        dark: bool,
        edit: bool,
    ) -> SuiteResult<RenderedFrame> {
        match module {
            "docs" => self
                .docs_mut(id)?
                .render_page_png(index, scale as f32, dark),
            "slides" => self.slides(id)?.render_slide_png(index, scale, edit),
            other => Err(SuiteError::InvalidParams(format!(
                "Módulo de renderizado desconocido: {other}"
            ))),
        }
    }

    pub fn push_telemetry(&mut self, event: McpTelemetryEvent) {
        if self.mcp_log.len() >= MAX_TELEMETRY_EVENTS {
            self.mcp_log.pop_front();
        }
        self.mcp_log.push_back(event);
    }

    pub fn telemetry(&self) -> Vec<McpTelemetryEvent> {
        self.mcp_log.iter().cloned().collect()
    }
}
