#![forbid(unsafe_code)]

pub mod model;

pub use model::{
    BoardDocument, BoardEdge, BoardNode, BoardNodeKind, BoardStroke, BoardViewport, ChecklistItem,
};

use serde_json::{Value, json};
use std::fs;
use std::path::{Path, PathBuf};
use suite_core::{CommandDescriptor, ModuleKind, SessionSummary, SuiteError, SuiteResult};
use uuid::Uuid;

const MAX_UNDO: usize = 64;

#[derive(Debug, Clone)]
pub struct BoardSession {
    pub doc: BoardDocument,
    pub path: Option<PathBuf>,
    pub dirty: bool,
    pub revision: u64,
    undo_stack: Vec<BoardDocument>,
    redo_stack: Vec<BoardDocument>,
}

impl BoardSession {
    pub fn new_blank(title: Option<String>) -> Self {
        let title = title.unwrap_or_else(|| "Tablero de Misión".to_string());
        Self {
            doc: BoardDocument::new_blank(title),
            path: None,
            dirty: false,
            revision: 1,
            undo_stack: Vec::new(),
            redo_stack: Vec::new(),
        }
    }

    pub fn open_path(path: &Path) -> SuiteResult<Self> {
        let raw = fs::read_to_string(path)?;
        let doc: BoardDocument = serde_json::from_str(&raw)?;
        Ok(Self {
            doc,
            path: Some(path.to_path_buf()),
            dirty: false,
            revision: 1,
            undo_stack: Vec::new(),
            redo_stack: Vec::new(),
        })
    }

    pub fn save_path(&mut self, path: &Path) -> SuiteResult<()> {
        let raw = serde_json::to_string_pretty(&self.doc)?;
        fs::write(path, raw)?;
        self.mark_saved_at(path);
        Ok(())
    }

    pub fn mark_saved_at(&mut self, path: &Path) {
        self.path = Some(path.to_path_buf());
        if let Some(stem) = path.file_stem() {
            let name = stem.to_string_lossy();
            let trimmed = name.strip_suffix(".ccrboard").unwrap_or(&name);
            if !trimmed.is_empty() {
                self.doc.title = trimmed.to_string();
            }
        }
        self.dirty = false;
    }

    pub fn summary(&self, id: &str) -> SessionSummary {
        SessionSummary {
            id: id.to_string(),
            module: ModuleKind::Board,
            title: self.doc.title.clone(),
            path: self.path.as_ref().map(|p| p.to_string_lossy().to_string()),
            dirty: self.dirty,
            revision: self.revision,
            accent: ModuleKind::Board.accent_hex().to_string(),
            can_undo: !self.undo_stack.is_empty(),
            can_redo: !self.redo_stack.is_empty(),
        }
    }

    pub fn inspect(&self) -> SuiteResult<Value> {
        Ok(serde_json::to_value(&self.doc)?)
    }

    pub fn commands(&self) -> Vec<CommandDescriptor> {
        vec![
            cmd("board.inspect", "Inspeccionar tablero", "Tablero", None, false),
            cmd("board.addNode", "Añadir elemento al tablero", "Insertar", Some("N"), true),
            cmd("board.updateNode", "Actualizar elemento", "Inicio", None, true),
            cmd("board.moveNode", "Mover elemento", "Organizar", None, true),
            cmd("board.duplicateNode", "Duplicar elemento", "Inicio", Some("Ctrl+D"), true),
            cmd("board.deleteNode", "Eliminar elemento", "Inicio", Some("Del"), true),
            cmd("board.setZOrder", "Cambiar orden Z", "Organizar", None, true),
            cmd("board.alignNodes", "Alinear y distribuir elementos", "Organizar", None, true),
            cmd("board.connect", "Conectar tarjetas", "Conectar", Some("C"), true),
            cmd("board.updateEdge", "Configurar conector", "Conectar", None, true),
            cmd("board.disconnect", "Eliminar conexión", "Conectar", None, true),
            cmd("board.addStroke", "Añadir trazo libre", "Dibujar", Some("P"), true),
            cmd("board.deleteStroke", "Eliminar trazo libre", "Dibujar", None, true),
            cmd("board.clearStrokes", "Limpiar trazos libres", "Dibujar", None, true),
            cmd("board.setViewport", "Actualizar vista espacial", "Vista", None, false),
            cmd("board.setTitle", "Renombrar tablero", "Inicio", None, true),
            cmd("board.exportMarkdown", "Generar informe Markdown para Yigüirro", "Exportar", None, false),
            cmd("board.undo", "Deshacer en tablero", "Edición", Some("Ctrl+Z"), true),
            cmd("board.redo", "Rehacer en tablero", "Edición", Some("Ctrl+Y"), true),
        ]
    }

    fn push_undo(&mut self) {
        self.undo_stack.push(self.doc.clone());
        if self.undo_stack.len() > MAX_UNDO {
            self.undo_stack.remove(0);
        }
        self.redo_stack.clear();
        self.dirty = true;
        self.revision += 1;
    }

    pub fn undo(&mut self) -> bool {
        let Some(prev) = self.undo_stack.pop() else {
            return false;
        };
        let curr = std::mem::replace(&mut self.doc, prev);
        self.redo_stack.push(curr);
        self.dirty = true;
        self.revision += 1;
        true
    }

    pub fn redo(&mut self) -> bool {
        let Some(next) = self.redo_stack.pop() else {
            return false;
        };
        let curr = std::mem::replace(&mut self.doc, next);
        self.undo_stack.push(curr);
        self.dirty = true;
        self.revision += 1;
        true
    }

    pub fn execute_command(&mut self, id: &str, params: &Value) -> SuiteResult<Value> {
        match id {
            "board.inspect" => self.inspect(),
            "board.addNode" => self.cmd_add_node(params),
            "board.updateNode" => self.cmd_update_node(params),
            "board.moveNode" => self.cmd_move_node(params),
            "board.duplicateNode" => self.cmd_duplicate_node(params),
            "board.deleteNode" => self.cmd_delete_node(params),
            "board.setZOrder" => self.cmd_set_z_order(params),
            "board.alignNodes" => self.cmd_align_nodes(params),
            "board.connect" => self.cmd_connect(params),
            "board.updateEdge" => self.cmd_update_edge(params),
            "board.disconnect" => self.cmd_disconnect(params),
            "board.addStroke" => self.cmd_add_stroke(params),
            "board.deleteStroke" => self.cmd_delete_stroke(params),
            "board.clearStrokes" => self.cmd_clear_strokes(),
            "board.setViewport" => self.cmd_set_viewport(params),
            "board.setTitle" => self.cmd_set_title(params),
            "board.loadDocument" => {
                let doc: BoardDocument = serde_json::from_value(params.clone())?;
                self.push_undo();
                self.doc = doc;
                self.inspect()
            }
            "board.exportMarkdown" => self.cmd_export_markdown(),
            "board.undo" => Ok(json!({ "undone": self.undo() })),
            "board.redo" => Ok(json!({ "redone": self.redo() })),
            other => Err(SuiteError::Engine(format!("Comando desconocido: {other}"))),
        }
    }

    fn max_z(&self) -> i32 {
        self.doc.nodes.iter().map(|n| n.z_index).max().unwrap_or(0)
    }

    fn min_z(&self) -> i32 {
        self.doc.nodes.iter().map(|n| n.z_index).min().unwrap_or(0)
    }

    fn cmd_add_node(&mut self, params: &Value) -> SuiteResult<Value> {
        let kind = params
            .get("kind")
            .cloned()
            .map(serde_json::from_value::<BoardNodeKind>)
            .transpose()?
            .unwrap_or(BoardNodeKind::Note);
        let title = params
            .get("title")
            .and_then(Value::as_str)
            .unwrap_or("Nueva tarjeta")
            .to_string();
        let body = params
            .get("body")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        let x = params.get("x").and_then(Value::as_f64).unwrap_or(140.0);
        let y = params.get("y").and_then(Value::as_f64).unwrap_or(140.0);
        let w = params.get("w").and_then(Value::as_f64).unwrap_or(260.0);
        let h = params.get("h").and_then(Value::as_f64).unwrap_or(140.0);
        let linked_path = params
            .get("linkedPath")
            .and_then(Value::as_str)
            .map(ToString::to_string);
        let linked_module = params
            .get("linkedModule")
            .cloned()
            .map(serde_json::from_value::<ModuleKind>)
            .transpose()?
            .or_else(|| {
                linked_path
                    .as_deref()
                    .and_then(|p| ModuleKind::from_path(Path::new(p)))
            });
        let accent = params
            .get("accent")
            .and_then(Value::as_str)
            .map(ToString::to_string)
            .unwrap_or_else(|| {
                linked_module
                    .unwrap_or(ModuleKind::Board)
                    .accent_hex()
                    .to_string()
            });
        let tags = params
            .get("tags")
            .cloned()
            .map(serde_json::from_value::<Vec<String>>)
            .transpose()?
            .unwrap_or_default();
        let checked = params.get("checked").and_then(Value::as_bool);
        let shape_kind = params
            .get("shapeKind")
            .and_then(Value::as_str)
            .map(ToString::to_string);
        let bg_color = params
            .get("bgColor")
            .and_then(Value::as_str)
            .map(ToString::to_string);
        let z_index = params
            .get("zIndex")
            .and_then(Value::as_i64)
            .map(|v| v as i32)
            .unwrap_or_else(|| {
                if kind == BoardNodeKind::Group {
                    self.min_z().saturating_sub(1)
                } else {
                    self.max_z().saturating_add(1)
                }
            });
        let locked = params
            .get("locked")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        let checklist = params
            .get("checklist")
            .cloned()
            .map(serde_json::from_value::<Vec<ChecklistItem>>)
            .transpose()?
            .unwrap_or_default();
        let image_data_url = params
            .get("imageDataUrl")
            .and_then(Value::as_str)
            .map(ToString::to_string);

        let node = BoardNode {
            id: params
                .get("id")
                .and_then(Value::as_str)
                .map(ToString::to_string)
                .unwrap_or_else(|| Uuid::new_v4().to_string()),
            kind,
            title,
            body,
            x,
            y,
            w,
            h,
            accent,
            linked_path,
            linked_module,
            tags,
            checked,
            shape_kind,
            bg_color,
            z_index,
            locked,
            checklist,
            image_data_url,
        };
        let out = serde_json::to_value(&node)?;
        self.push_undo();
        self.doc.nodes.push(node);
        Ok(out)
    }

    fn cmd_update_node(&mut self, params: &Value) -> SuiteResult<Value> {
        let node_id = req_str(params, "id")?;
        if !self.doc.nodes.iter().any(|n| n.id == node_id) {
            return Err(SuiteError::NotFound(format!("Tarjeta {node_id}")));
        }
        self.push_undo();
        let node = self
            .doc
            .nodes
            .iter_mut()
            .find(|n| n.id == node_id)
            .ok_or_else(|| SuiteError::NotFound(node_id.clone()))?;

        if let Some(title) = params.get("title").and_then(Value::as_str) {
            node.title = title.to_string();
        }
        if let Some(body) = params.get("body").and_then(Value::as_str) {
            node.body = body.to_string();
        }
        if let Some(accent) = params.get("accent").and_then(Value::as_str) {
            node.accent = accent.to_string();
        }
        if let Some(x) = params.get("x").and_then(Value::as_f64) {
            node.x = x;
        }
        if let Some(y) = params.get("y").and_then(Value::as_f64) {
            node.y = y;
        }
        if let Some(w) = params.get("w").and_then(Value::as_f64) {
            node.w = w.max(80.0);
        }
        if let Some(h) = params.get("h").and_then(Value::as_f64) {
            node.h = h.max(48.0);
        }
        if let Some(checked) = params.get("checked") {
            node.checked = checked.as_bool();
        }
        if let Some(linked_path) = params.get("linkedPath") {
            node.linked_path = linked_path.as_str().map(ToString::to_string);
            node.linked_module = node
                .linked_path
                .as_deref()
                .and_then(|p| ModuleKind::from_path(Path::new(p)));
        }
        if let Some(linked_module) = params.get("linkedModule") {
            if !linked_module.is_null() {
                node.linked_module = Some(serde_json::from_value(linked_module.clone())?);
            }
        }
        if let Some(tags) = params.get("tags") {
            node.tags = serde_json::from_value(tags.clone())?;
        }
        if let Some(shape_kind) = params.get("shapeKind") {
            node.shape_kind = shape_kind.as_str().map(ToString::to_string);
        }
        if let Some(bg_color) = params.get("bgColor") {
            node.bg_color = bg_color.as_str().map(ToString::to_string);
        }
        if let Some(z_index) = params.get("zIndex").and_then(Value::as_i64) {
            node.z_index = z_index as i32;
        }
        if let Some(locked) = params.get("locked").and_then(Value::as_bool) {
            node.locked = locked;
        }
        if let Some(checklist) = params.get("checklist") {
            node.checklist = serde_json::from_value(checklist.clone())?;
        }
        if let Some(img) = params.get("imageDataUrl") {
            node.image_data_url = img.as_str().map(ToString::to_string);
        }
        Ok(serde_json::to_value(node)?)
    }

    fn cmd_move_node(&mut self, params: &Value) -> SuiteResult<Value> {
        let node_id = req_str(params, "id")?;
        let x = params
            .get("x")
            .and_then(Value::as_f64)
            .ok_or_else(|| SuiteError::InvalidParams("Falta coordenada x".into()))?;
        let y = params
            .get("y")
            .and_then(Value::as_f64)
            .ok_or_else(|| SuiteError::InvalidParams("Falta coordenada y".into()))?;

        if !self.doc.nodes.iter().any(|n| n.id == node_id) {
            return Err(SuiteError::NotFound(format!("Tarjeta {node_id}")));
        }
        self.push_undo();
        let node = self
            .doc
            .nodes
            .iter_mut()
            .find(|n| n.id == node_id)
            .ok_or_else(|| SuiteError::NotFound(node_id))?;
        node.x = x;
        node.y = y;
        Ok(serde_json::to_value(node)?)
    }

    fn cmd_duplicate_node(&mut self, params: &Value) -> SuiteResult<Value> {
        let node_id = req_str(params, "id")?;
        let dx = params.get("dx").and_then(Value::as_f64).unwrap_or(28.0);
        let dy = params.get("dy").and_then(Value::as_f64).unwrap_or(28.0);
        let orig = self
            .doc
            .nodes
            .iter()
            .find(|n| n.id == node_id)
            .cloned()
            .ok_or_else(|| SuiteError::NotFound(format!("Tarjeta {node_id}")))?;
        let mut copy = orig;
        copy.id = Uuid::new_v4().to_string();
        copy.x += dx;
        copy.y += dy;
        copy.z_index = self.max_z().saturating_add(1);
        copy.locked = false;
        let out = serde_json::to_value(&copy)?;
        self.push_undo();
        self.doc.nodes.push(copy);
        Ok(out)
    }

    fn cmd_set_z_order(&mut self, params: &Value) -> SuiteResult<Value> {
        let node_id = req_str(params, "id")?;
        let action = req_str(params, "action")?;
        let current_z = self
            .doc
            .nodes
            .iter()
            .find(|n| n.id == node_id)
            .map(|n| n.z_index)
            .ok_or_else(|| SuiteError::NotFound(format!("Tarjeta {node_id}")))?;
        let next_z = match action.as_str() {
            "front" => self.max_z().saturating_add(1),
            "back" => self.min_z().saturating_sub(1),
            "forward" => current_z.saturating_add(1),
            "backward" => current_z.saturating_sub(1),
            other => {
                return Err(SuiteError::InvalidParams(format!(
                    "Acción de orden Z desconocida: {other}"
                )));
            }
        };
        self.push_undo();
        let node = self
            .doc
            .nodes
            .iter_mut()
            .find(|n| n.id == node_id)
            .ok_or_else(|| SuiteError::NotFound(node_id))?;
        node.z_index = next_z;
        Ok(serde_json::to_value(node)?)
    }

    fn cmd_align_nodes(&mut self, params: &Value) -> SuiteResult<Value> {
        let ids: Vec<String> = params
            .get("ids")
            .cloned()
            .map(serde_json::from_value)
            .transpose()?
            .unwrap_or_default();
        let align = req_str(params, "align")?;
        let mut targets: Vec<usize> = self
            .doc
            .nodes
            .iter()
            .enumerate()
            .filter(|(_, n)| ids.contains(&n.id) && !n.locked)
            .map(|(i, _)| i)
            .collect();
        if targets.len() < 2 {
            return Ok(json!({ "aligned": 0 }));
        }

        self.push_undo();
        let min_x = targets.iter().map(|&i| self.doc.nodes[i].x).fold(f64::INFINITY, f64::min);
        let max_r = targets
            .iter()
            .map(|&i| self.doc.nodes[i].x + self.doc.nodes[i].w)
            .fold(f64::NEG_INFINITY, f64::max);
        let min_y = targets.iter().map(|&i| self.doc.nodes[i].y).fold(f64::INFINITY, f64::min);
        let max_b = targets
            .iter()
            .map(|&i| self.doc.nodes[i].y + self.doc.nodes[i].h)
            .fold(f64::NEG_INFINITY, f64::max);

        match align.as_str() {
            "left" => {
                for &i in &targets {
                    self.doc.nodes[i].x = min_x;
                }
            }
            "centerX" => {
                let cx = (min_x + max_r) / 2.0;
                for &i in &targets {
                    self.doc.nodes[i].x = cx - self.doc.nodes[i].w / 2.0;
                }
            }
            "right" => {
                for &i in &targets {
                    self.doc.nodes[i].x = max_r - self.doc.nodes[i].w;
                }
            }
            "top" => {
                for &i in &targets {
                    self.doc.nodes[i].y = min_y;
                }
            }
            "centerY" => {
                let cy = (min_y + max_b) / 2.0;
                for &i in &targets {
                    self.doc.nodes[i].y = cy - self.doc.nodes[i].h / 2.0;
                }
            }
            "bottom" => {
                for &i in &targets {
                    self.doc.nodes[i].y = max_b - self.doc.nodes[i].h;
                }
            }
            "distributeH" if targets.len() >= 3 => {
                targets.sort_by(|&a, &b| self.doc.nodes[a].x.total_cmp(&self.doc.nodes[b].x));
                let first_x = self.doc.nodes[targets[0]].x;
                let last_r = self.doc.nodes[*targets.last().unwrap()].x
                    + self.doc.nodes[*targets.last().unwrap()].w;
                let total_w: f64 = targets.iter().map(|&i| self.doc.nodes[i].w).sum();
                let gap = (last_r - first_x - total_w) / ((targets.len() - 1) as f64);
                let mut cursor = first_x;
                for &i in &targets {
                    self.doc.nodes[i].x = cursor;
                    cursor += self.doc.nodes[i].w + gap;
                }
            }
            "distributeV" if targets.len() >= 3 => {
                targets.sort_by(|&a, &b| self.doc.nodes[a].y.total_cmp(&self.doc.nodes[b].y));
                let first_y = self.doc.nodes[targets[0]].y;
                let last_b = self.doc.nodes[*targets.last().unwrap()].y
                    + self.doc.nodes[*targets.last().unwrap()].h;
                let total_h: f64 = targets.iter().map(|&i| self.doc.nodes[i].h).sum();
                let gap = (last_b - first_y - total_h) / ((targets.len() - 1) as f64);
                let mut cursor = first_y;
                for &i in &targets {
                    self.doc.nodes[i].y = cursor;
                    cursor += self.doc.nodes[i].h + gap;
                }
            }
            _ => {}
        }
        Ok(json!({ "aligned": targets.len(), "align": align }))
    }

    fn cmd_delete_node(&mut self, params: &Value) -> SuiteResult<Value> {
        let node_id = req_str(params, "id")?;
        if !self.doc.nodes.iter().any(|n| n.id == node_id) {
            return Err(SuiteError::NotFound(format!("Tarjeta {node_id}")));
        }
        self.push_undo();
        self.doc.nodes.retain(|n| n.id != node_id);
        self.doc
            .edges
            .retain(|e| e.from != node_id && e.to != node_id);
        Ok(json!({ "deleted": node_id }))
    }

    fn cmd_connect(&mut self, params: &Value) -> SuiteResult<Value> {
        let from = req_str(params, "from")?;
        let to = req_str(params, "to")?;
        if from == to {
            return Err(SuiteError::InvalidParams(
                "No se puede conectar una tarjeta consigo misma".into(),
            ));
        }
        let has_from = self.doc.nodes.iter().any(|n| n.id == from);
        let has_to = self.doc.nodes.iter().any(|n| n.id == to);
        if !has_from || !has_to {
            return Err(SuiteError::NotFound(
                "Alguna de las tarjetas a conectar no existe".into(),
            ));
        }
        let edge = BoardEdge {
            id: Uuid::new_v4().to_string(),
            from,
            to,
            label: params
                .get("label")
                .and_then(Value::as_str)
                .map(ToString::to_string),
            dashed: params
                .get("dashed")
                .and_then(Value::as_bool)
                .unwrap_or(false),
            style: params
                .get("style")
                .and_then(Value::as_str)
                .unwrap_or("curve")
                .to_string(),
            color: params
                .get("color")
                .and_then(Value::as_str)
                .map(ToString::to_string),
            arrow: params
                .get("arrow")
                .and_then(Value::as_bool)
                .unwrap_or(true),
        };
        let out = serde_json::to_value(&edge)?;
        self.push_undo();
        self.doc.edges.push(edge);
        Ok(out)
    }

    fn cmd_update_edge(&mut self, params: &Value) -> SuiteResult<Value> {
        let edge_id = req_str(params, "id")?;
        if !self.doc.edges.iter().any(|e| e.id == edge_id) {
            return Err(SuiteError::NotFound(format!("Conexión {edge_id}")));
        }
        self.push_undo();
        let edge = self
            .doc
            .edges
            .iter_mut()
            .find(|e| e.id == edge_id)
            .ok_or_else(|| SuiteError::NotFound(edge_id))?;
        if let Some(label) = params.get("label") {
            edge.label = label.as_str().map(ToString::to_string);
        }
        if let Some(dashed) = params.get("dashed").and_then(Value::as_bool) {
            edge.dashed = dashed;
        }
        if let Some(style) = params.get("style").and_then(Value::as_str) {
            edge.style = style.to_string();
        }
        if let Some(color) = params.get("color") {
            edge.color = color.as_str().map(ToString::to_string);
        }
        if let Some(arrow) = params.get("arrow").and_then(Value::as_bool) {
            edge.arrow = arrow;
        }
        Ok(serde_json::to_value(edge)?)
    }

    fn cmd_disconnect(&mut self, params: &Value) -> SuiteResult<Value> {
        let edge_id = req_str(params, "id")?;
        if !self.doc.edges.iter().any(|e| e.id == edge_id) {
            return Err(SuiteError::NotFound(format!("Conexión {edge_id}")));
        }
        self.push_undo();
        self.doc.edges.retain(|e| e.id != edge_id);
        Ok(json!({ "deleted": edge_id }))
    }

    fn cmd_add_stroke(&mut self, params: &Value) -> SuiteResult<Value> {
        let points: Vec<[f64; 2]> = params
            .get("points")
            .cloned()
            .map(serde_json::from_value)
            .transpose()?
            .unwrap_or_default();
        if points.len() < 2 {
            return Err(SuiteError::InvalidParams(
                "Un trazo libre requiere al menos 2 puntos".into(),
            ));
        }
        let stroke = BoardStroke {
            id: params
                .get("id")
                .and_then(Value::as_str)
                .map(ToString::to_string)
                .unwrap_or_else(|| Uuid::new_v4().to_string()),
            color: params
                .get("color")
                .and_then(Value::as_str)
                .unwrap_or("#FF5A36")
                .to_string(),
            width: params.get("width").and_then(Value::as_f64).unwrap_or(3.0),
            opacity: params
                .get("opacity")
                .and_then(Value::as_f64)
                .unwrap_or(1.0),
            points,
        };
        let out = serde_json::to_value(&stroke)?;
        self.push_undo();
        self.doc.strokes.push(stroke);
        Ok(out)
    }

    fn cmd_delete_stroke(&mut self, params: &Value) -> SuiteResult<Value> {
        let stroke_id = req_str(params, "id")?;
        if !self.doc.strokes.iter().any(|s| s.id == stroke_id) {
            return Err(SuiteError::NotFound(format!("Trazo {stroke_id}")));
        }
        self.push_undo();
        self.doc.strokes.retain(|s| s.id != stroke_id);
        Ok(json!({ "deleted": stroke_id }))
    }

    fn cmd_clear_strokes(&mut self) -> SuiteResult<Value> {
        self.push_undo();
        let count = self.doc.strokes.len();
        self.doc.strokes.clear();
        Ok(json!({ "cleared": count }))
    }

    fn cmd_set_viewport(&mut self, params: &Value) -> SuiteResult<Value> {
        if let Some(x) = params.get("x").and_then(Value::as_f64) {
            self.doc.viewport.x = x;
        }
        if let Some(y) = params.get("y").and_then(Value::as_f64) {
            self.doc.viewport.y = y;
        }
        if let Some(zoom) = params.get("zoom").and_then(Value::as_f64) {
            self.doc.viewport.zoom = zoom.clamp(0.25, 2.5);
        }
        Ok(serde_json::to_value(&self.doc.viewport)?)
    }

    fn cmd_set_title(&mut self, params: &Value) -> SuiteResult<Value> {
        let title = req_str(params, "title")?;
        self.push_undo();
        self.doc.title = title;
        Ok(json!({ "title": self.doc.title }))
    }

    fn cmd_export_markdown(&self) -> SuiteResult<Value> {
        let mut md = String::new();
        md.push_str(&format!("# {}\n\n", self.doc.title));
        md.push_str(&format!(
            "> Exportado desde **Tablero de Misión CreativeCR** · {} elementos · {} conexiones\n\n",
            self.doc.nodes.len(),
            self.doc.edges.len()
        ));

        for node in &self.doc.nodes {
            let kind_badge = match node.kind {
                BoardNodeKind::Group => "Marco",
                BoardNodeKind::Note => "Nota",
                BoardNodeKind::Task => "Tarea",
                BoardNodeKind::Checklist => "Checklist",
                BoardNodeKind::FileLink => "Archivo vinculado",
                BoardNodeKind::Metric => "Métrica",
                BoardNodeKind::Shape => "Forma",
                BoardNodeKind::Text => "Texto",
                BoardNodeKind::Image => "Imagen",
            };
            md.push_str(&format!("## [{}] {}\n\n", kind_badge, node.title));
            if let Some(done) = node.checked {
                md.push_str(if done {
                    "- [x] Completado\n\n"
                } else {
                    "- [ ] Pendiente\n\n"
                });
            }
            if !node.body.trim().is_empty() {
                md.push_str(&format!("{}\n\n", node.body.trim()));
            }
            if !node.checklist.is_empty() {
                for item in &node.checklist {
                    let mark = if item.done { "x" } else { " " };
                    md.push_str(&format!("- [{}] {}\n", mark, item.text));
                }
                md.push('\n');
            }
            if let Some(path) = &node.linked_path {
                md.push_str(&format!(
                    "- **Archivo:** `{}` ({})\n\n",
                    path,
                    node.linked_module
                        .map(|m| m.display_name())
                        .unwrap_or("Desconocido")
                ));
            }
        }

        if !self.doc.edges.is_empty() {
            md.push_str("## Conexiones y Flujo\n\n");
            for edge in &self.doc.edges {
                let from_title = self
                    .doc
                    .nodes
                    .iter()
                    .find(|n| n.id == edge.from)
                    .map(|n| n.title.as_str())
                    .unwrap_or(&edge.from);
                let to_title = self
                    .doc
                    .nodes
                    .iter()
                    .find(|n| n.id == edge.to)
                    .map(|n| n.title.as_str())
                    .unwrap_or(&edge.to);
                let label = edge.label.as_deref().unwrap_or("conecta con");
                md.push_str(&format!("- **{}** —({})→ **{}**\n", from_title, label, to_title));
            }
        }

        Ok(json!({ "markdown": md }))
    }
}

fn req_str(params: &Value, key: &str) -> SuiteResult<String> {
    params
        .get(key)
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .ok_or_else(|| SuiteError::InvalidParams(format!("Falta parámetro '{key}'")))
}

fn cmd(
    id: &str,
    label: &str,
    category: &str,
    shortcut: Option<&str>,
    mutates: bool,
) -> CommandDescriptor {
    CommandDescriptor {
        id: id.to_string(),
        label: label.to_string(),
        category: category.to_string(),
        shortcut: shortcut.map(ToString::to_string),
        mutates,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn board_crud_undo_and_roundtrip() {
        let mut board = BoardSession::new_blank(Some("Plan Q1".into()));
        let n1 = board
            .execute_command(
                "board.addNode",
                &json!({
                    "kind": "fileLink",
                    "title": "Presupuesto 2026",
                    "linkedPath": "C:/trabajo/presupuesto.xlsx",
                    "x": 320.0,
                    "y": 100.0
                }),
            )
            .unwrap();
        let n1_id = n1["id"].as_str().unwrap().to_string();
        assert_eq!(n1["linkedModule"], "hormiga");
        assert_eq!(n1["accent"], "#00E599");

        let edge = board
            .execute_command(
                "board.connect",
                &json!({ "from": "mission-root", "to": n1_id, "label": "datos" }),
            )
            .unwrap();
        assert_eq!(board.doc.edges.len(), 1);
        assert_eq!(edge["label"], "datos");

        assert!(board.undo());
        assert_eq!(board.doc.edges.len(), 0);
        assert!(board.redo());
        assert_eq!(board.doc.edges.len(), 1);

        let tmp = std::env::temp_dir().join(format!("ccr-board-{}.ccrboard.json", Uuid::new_v4()));
        board.save_path(&tmp).unwrap();
        let reopened = BoardSession::open_path(&tmp).unwrap();
        assert_eq!(reopened.doc.nodes.len(), 2);
        assert_eq!(reopened.doc.edges.len(), 1);
        let _ = fs::remove_file(tmp);
    }

    #[test]
    fn board_v2_shapes_strokes_align_and_markdown() {
        let mut board = BoardSession::new_blank(Some("Arquitectura CreativeCR".into()));
        let c1 = board
            .execute_command(
                "board.addNode",
                &json!({
                    "kind": "checklist",
                    "title": "Entregables",
                    "x": 400.0,
                    "y": 220.0,
                    "checklist": [
                        { "id": "i1", "text": "Compilar Yigüirro WASM", "done": true },
                        { "id": "i2", "text": "Revisar Hormiga", "done": false }
                    ]
                }),
            )
            .unwrap();
        let c1_id = c1["id"].as_str().unwrap().to_string();

        let dup = board
            .execute_command("board.duplicateNode", &json!({ "id": c1_id }))
            .unwrap();
        let dup_id = dup["id"].as_str().unwrap().to_string();
        assert_ne!(c1_id, dup_id);

        board
            .execute_command("board.setZOrder", &json!({ "id": c1_id, "action": "front" }))
            .unwrap();
        board
            .execute_command(
                "board.alignNodes",
                &json!({ "ids": [c1_id, dup_id], "align": "left" }),
            )
            .unwrap();
        assert_eq!(
            board.doc.nodes.iter().find(|n| n.id == dup_id).unwrap().x,
            board.doc.nodes.iter().find(|n| n.id == c1_id).unwrap().x
        );

        let stroke = board
            .execute_command(
                "board.addStroke",
                &json!({ "color": "#00A8FF", "width": 4.0, "points": [[10.0, 10.0], [50.0, 60.0]] }),
            )
            .unwrap();
        let stroke_id = stroke["id"].as_str().unwrap().to_string();
        assert_eq!(board.doc.strokes.len(), 1);

        let md = board.execute_command("board.exportMarkdown", &json!({})).unwrap();
        let text = md["markdown"].as_str().unwrap();
        assert!(text.contains("# Arquitectura CreativeCR"));
        assert!(text.contains("- [x] Compilar Yigüirro WASM"));
        assert!(text.contains("- [ ] Revisar Hormiga"));

        board
            .execute_command("board.deleteStroke", &json!({ "id": stroke_id }))
            .unwrap();
        assert_eq!(board.doc.strokes.len(), 0);
    }
}
