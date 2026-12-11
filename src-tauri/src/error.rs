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
        };
        Self {
            code: code.to_string(),
            message: error.to_string(),
        }
    }
}
