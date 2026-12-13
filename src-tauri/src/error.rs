use serde::Serialize;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("{0}")]
    Database(String),
    /// Live database connection is not available (`Mutex<Option<Connection>>` is `None`).
    #[error("{0}")]
    Unavailable(String),
    /// Candidate validation / staging proof failed; live database was not modified.
    #[error("{0}")]
    RestoreValidationFailed(String),
    /// Restore stopped before switch completed; live database remains usable (`Some`).
    #[error("{0}")]
    RestoreAborted(String),
    /// Restore switch failed; safety copy was restored and reopened successfully.
    #[error("{0}")]
    RestoreRolledBack(String),
    #[error("{0}")]
    Io(String),
    #[error("{0}")]
    Validation(String),
    #[error("{0}")]
    NotFound(String),
    #[error("{0}")]
    #[allow(dead_code)]
    Internal(String),
    /// OS credential store cannot be accessed (not the same as DB unavailable).
    #[error("system credential store is unavailable")]
    CredentialUnavailable,
    /// API key rejected (empty, too long, or platform invalid).
    #[error("invalid API key input")]
    CredentialInvalid,
    /// Credential operation failed without a more specific classification.
    #[error("credential operation failed")]
    CredentialFailed,
    /// AI HTTP request exceeded the total timeout.
    #[error("AI request timed out")]
    AiTimeout,
    /// AI provider returned a non-success HTTP status (body never surfaced).
    #[error("AI provider returned an HTTP error")]
    AiHttp,
    /// AI provider response was not a valid Chat Completions payload.
    #[error("AI provider returned an invalid response")]
    AiProtocol,
    /// AI provider response body exceeded the configured size limit.
    #[error("AI provider response exceeded size limit")]
    AiResponseTooLarge,
    /// Agent task exceeded round / wall-clock / payload budget.
    #[error("agent task budget exceeded")]
    AgentBudgetExceeded,
    /// Agent task was cancelled (bind change, Restore, or explicit cancel).
    #[error("agent task cancelled")]
    AgentCancelled,
    /// Agent tools are not enabled for the active provider.
    #[error("agent tools are not supported by the active provider")]
    AgentToolsUnsupported,
}

impl From<rusqlite::Error> for AppError {
    fn from(error: rusqlite::Error) -> Self {
        Self::Database(error.to_string())
    }
}

impl From<std::io::Error> for AppError {
    fn from(error: std::io::Error) -> Self {
        Self::Io(error.to_string())
    }
}

#[derive(Debug, Serialize)]
pub struct CommandError {
    pub code: String,
    pub message: String,
}

impl From<AppError> for CommandError {
    fn from(error: AppError) -> Self {
        let code = match &error {
            AppError::Database(_) => "DATABASE",
            AppError::Unavailable(_) => "DATABASE_UNAVAILABLE",
            AppError::RestoreValidationFailed(_) => "RESTORE_VALIDATION_FAILED",
            AppError::RestoreAborted(_) => "RESTORE_ABORTED",
            AppError::RestoreRolledBack(_) => "RESTORE_ROLLED_BACK",
            AppError::Io(_) => "IO",
            AppError::Validation(_) => "VALIDATION",
            AppError::NotFound(_) => "NOT_FOUND",
            AppError::Internal(_) => "INTERNAL",
            AppError::CredentialUnavailable => "CREDENTIAL_UNAVAILABLE",
            AppError::CredentialInvalid => "CREDENTIAL_INVALID",
            AppError::CredentialFailed => "CREDENTIAL_FAILED",
            AppError::AiTimeout => "AI_TIMEOUT",
            AppError::AiHttp => "AI_HTTP",
            AppError::AiProtocol => "AI_PROTOCOL",
            AppError::AiResponseTooLarge => "AI_RESPONSE_TOO_LARGE",
            AppError::AgentBudgetExceeded => "AGENT_BUDGET_EXCEEDED",
            AppError::AgentCancelled => "AGENT_CANCELLED",
            AppError::AgentToolsUnsupported => "AGENT_TOOLS_UNSUPPORTED",
        };
        Self {
            code: code.to_string(),
            message: error.to_string(),
        }
    }
}
