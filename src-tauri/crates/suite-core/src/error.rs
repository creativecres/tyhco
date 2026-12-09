use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Unified error type across CreativeCR Workspace crates and Tauri IPC.
#[derive(Debug, Error)]
pub enum SuiteError {
    #[error("Sesión no encontrada: {0}")]
    NotFound(String),

    #[error("Módulo incompatible: se esperaba {expected}, se recibió {actual}")]
    WrongModule { expected: String, actual: String },

    #[error("Error del motor: {0}")]
    Engine(String),

    #[error("Error de E/S: {0}")]
    Io(String),

    #[error("Error de serialización: {0}")]
    Serialization(String),

    #[error("Parámetros inválidos: {0}")]
    InvalidParams(String),

    #[error("Error MCP: {0}")]
    Mcp(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SerializableError {
    pub code: &'static str,
    pub message: String,
}

impl SuiteError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::NotFound(_) => "NOT_FOUND",
            Self::WrongModule { .. } => "WRONG_MODULE",
            Self::Engine(_) => "ENGINE_ERROR",
            Self::Io(_) => "IO_ERROR",
            Self::Serialization(_) => "SERIALIZATION_ERROR",
            Self::InvalidParams(_) => "INVALID_PARAMS",
            Self::Mcp(_) => "MCP_ERROR",
        }
    }
}

impl Serialize for SuiteError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        SerializableError {
            code: self.code(),
            message: self.to_string(),
        }
        .serialize(serializer)
    }
}

impl From<std::io::Error> for SuiteError {
    fn from(err: std::io::Error) -> Self {
        Self::Io(err.to_string())
    }
}

impl From<serde_json::Error> for SuiteError {
    fn from(err: serde_json::Error) -> Self {
        Self::Serialization(err.to_string())
    }
}

pub type SuiteResult<T> = Result<T, SuiteError>;
