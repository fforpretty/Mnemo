//! Local structured diagnostics (Phase 6.4-B1 / B2-B1).
//!
//! Emits whitelist-only structured log lines via the `log` crate.
//! Never logs paths, SQL, user content, credentials, or raw `Error` Debug.

use crate::error::AppError;

/// Log target namespaces (whitelist).
pub const TARGET_STARTUP: &str = "opalus::startup";
pub const TARGET_DB: &str = "opalus::db";
pub const TARGET_BACKUP: &str = "opalus::backup";
pub const TARGET_RESTORE: &str = "opalus::restore";
pub const TARGET_AI: &str = "opalus::ai";

/// Allowed diagnostic event names (whitelist).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DiagEvent {
    AppStart,
    DatabaseOpenStarted,
    DatabaseOpenSucceeded,
    DatabaseOpenFailed,
    MigrationStarted,
    MigrationSucceeded,
    MigrationFailed,
    IntegrityCheckSucceeded,
    IntegrityCheckFailed,
    BackupStarted,
    BackupSucceeded,
    BackupFailed,
    RestoreStarted,
    RestoreSucceeded,
    RestoreValidationFailed,
    RestoreAborted,
    RestoreRolledBack,
    RestoreUnavailable,
    AiRequestStarted,
    AiRequestSucceeded,
    AiRequestFailed,
}

impl DiagEvent {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::AppStart => "app_start",
            Self::DatabaseOpenStarted => "database_open_started",
            Self::DatabaseOpenSucceeded => "database_open_succeeded",
            Self::DatabaseOpenFailed => "database_open_failed",
            Self::MigrationStarted => "migration_started",
            Self::MigrationSucceeded => "migration_succeeded",
            Self::MigrationFailed => "migration_failed",
            Self::IntegrityCheckSucceeded => "integrity_check_succeeded",
            Self::IntegrityCheckFailed => "integrity_check_failed",
            Self::BackupStarted => "backup_started",
            Self::BackupSucceeded => "backup_succeeded",
            Self::BackupFailed => "backup_failed",
            Self::RestoreStarted => "restore_started",
            Self::RestoreSucceeded => "restore_succeeded",
            Self::RestoreValidationFailed => "restore_validation_failed",
            Self::RestoreAborted => "restore_aborted",
            Self::RestoreRolledBack => "restore_rolled_back",
            Self::RestoreUnavailable => "restore_unavailable",
            Self::AiRequestStarted => "ai_request_started",
            Self::AiRequestSucceeded => "ai_request_succeeded",
            Self::AiRequestFailed => "ai_request_failed",
        }
    }
}

/// Map a restore terminal [`AppError`] to a restore outcome event.
///
/// - `RestoreRolledBack` → main restore failed, safety rollback succeeded
/// - `Unavailable` → final DB unavailable (includes rollback failure)
pub fn restore_outcome_event(error: &AppError) -> DiagEvent {
    match error {
        AppError::RestoreValidationFailed(_) | AppError::Validation(_) => {
            DiagEvent::RestoreValidationFailed
        }
        AppError::RestoreAborted(_) => DiagEvent::RestoreAborted,
        AppError::RestoreRolledBack(_) => DiagEvent::RestoreRolledBack,
        AppError::Unavailable(_) => DiagEvent::RestoreUnavailable,
        // Unexpected pre-switch failures (Io/Internal/Database): treat as aborted, not unavailable.
        _ => DiagEvent::RestoreAborted,
    }
}

/// Map an [`AppError`] to a stable log code without using `error.to_string()`.
pub fn classify_app_error(error: &AppError) -> &'static str {
    match error {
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
    }
}

/// Validate migration ids before they enter a log line (digits/letters/underscore only).
pub fn sanitize_migration_id(migration_id: &str) -> Option<&str> {
    if migration_id.is_empty() || migration_id.len() > 64 {
        return None;
    }
    if migration_id
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'_')
    {
        Some(migration_id)
    } else {
        None
    }
}

/// Validate error codes (uppercase letters/digits/underscore).
pub fn sanitize_code(code: &str) -> Option<&str> {
    if code.is_empty() || code.len() > 64 {
        return None;
    }
    if code
        .bytes()
        .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_')
    {
        Some(code)
    } else {
        None
    }
}

/// Build a whitelist-only message body: `event=… [code=…] [migration_id=…]`.
///
/// Timestamp / level / target are supplied by the logger formatter, not here.
pub fn format_diag_message(
    event: DiagEvent,
    code: Option<&str>,
    migration_id: Option<&str>,
) -> String {
    let mut message = format!("event={}", event.as_str());
    if let Some(code) = code.and_then(sanitize_code) {
        message.push_str(" code=");
        message.push_str(code);
    }
    if let Some(migration_id) = migration_id.and_then(sanitize_migration_id) {
        message.push_str(" migration_id=");
        message.push_str(migration_id);
    }
    message
}

/// Emit a diagnostic event. Never panics; logging failures are ignored.
pub fn emit(
    level: log::Level,
    target: &str,
    event: DiagEvent,
    code: Option<&str>,
    migration_id: Option<&str>,
) {
    let message = format_diag_message(event, code, migration_id);
    log::log!(target: target, level, "{message}");
    #[cfg(test)]
    capture_for_tests(target, level, &message);
}

pub fn emit_info(target: &str, event: DiagEvent) {
    emit(log::Level::Info, target, event, None, None);
}

pub fn emit_info_migration(target: &str, event: DiagEvent, migration_id: &str) {
    emit(log::Level::Info, target, event, None, Some(migration_id));
}

pub fn emit_error_code(target: &str, event: DiagEvent, error: &AppError) {
    emit(
        log::Level::Error,
        target,
        event,
        Some(classify_app_error(error)),
        None,
    );
}

pub fn emit_error_migration(target: &str, event: DiagEvent, migration_id: &str, error: &AppError) {
    emit(
        log::Level::Error,
        target,
        event,
        Some(classify_app_error(error)),
        Some(migration_id),
    );
}

/// Reject messages that look like they violate the privacy denylist (tests / scrubber).
pub fn message_contains_forbidden_substring(message: &str, forbidden: &[&str]) -> bool {
    let lower = message.to_ascii_lowercase();
    forbidden.iter().any(|needle| {
        let n = needle.to_ascii_lowercase();
        !n.is_empty() && lower.contains(&n)
    })
}

#[cfg(test)]
pub mod capture {
    use std::cell::RefCell;

    // Thread-local so parallel lib tests do not interleave events.
    thread_local! {
        static CAPTURE: RefCell<Vec<String>> = const { RefCell::new(Vec::new()) };
    }

    pub fn clear() {
        CAPTURE.with(|cell| cell.borrow_mut().clear());
    }

    pub fn snapshot() -> Vec<String> {
        CAPTURE.with(|cell| cell.borrow().clone())
    }

    pub fn push(target: &str, level: log::Level, message: &str) {
        CAPTURE.with(|cell| {
            cell.borrow_mut()
                .push(format!("{target}|{level}|{message}"));
        });
    }
}

#[cfg(test)]
fn capture_for_tests(target: &str, level: log::Level, message: &str) {
    capture::push(target, level, message);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn format_includes_only_whitelist_fields() {
        let message = format_diag_message(
            DiagEvent::MigrationFailed,
            Some("DATABASE"),
            Some("0002_projects"),
        );
        assert_eq!(
            message,
            "event=migration_failed code=DATABASE migration_id=0002_projects"
        );
        assert!(!message.contains("path"));
        assert!(!message.contains('\\'));
        assert!(!message.contains('/'));
    }

    #[test]
    fn sanitize_rejects_paths_and_spaces_in_migration_id() {
        assert!(sanitize_migration_id("C:\\Users\\secret\\db.sqlite").is_none());
        assert!(sanitize_migration_id("0001 init").is_none());
        assert_eq!(sanitize_migration_id("0001_init"), Some("0001_init"));
    }

    #[test]
    fn sanitize_rejects_unsafe_codes() {
        assert!(sanitize_code("DATABASE; DROP").is_none());
        assert!(sanitize_code("bearer sk-secret").is_none());
        assert_eq!(sanitize_code("AI_HTTP"), Some("AI_HTTP"));
    }

    #[test]
    fn classify_does_not_use_error_display_text() {
        let error = AppError::Database(
            "integrity_check failed: C:\\Users\\alice\\AppData\\opalus.sqlite secret-body"
                .to_string(),
        );
        assert_eq!(classify_app_error(&error), "DATABASE");
        let message = format_diag_message(
            DiagEvent::IntegrityCheckFailed,
            Some(classify_app_error(&error)),
            None,
        );
        assert!(!message_contains_forbidden_substring(
            &message,
            &[
                "alice",
                "AppData",
                "secret-body",
                "integrity_check failed",
                "opalus.sqlite",
            ],
        ));
    }

    #[test]
    fn emit_captures_safe_lines_without_injected_secrets() {
        capture::clear();
        let body = "CHAPTER BODY SECRET TEXT";
        let key = "sk-live-secret-key";
        let auth = "Bearer sk-live-secret-key";
        let path = r"D:\Users\Writer\AppData\Local\com.opalus.app\opalus.sqlite";

        emit_info(TARGET_STARTUP, DiagEvent::AppStart);
        emit_error_code(
            TARGET_DB,
            DiagEvent::DatabaseOpenFailed,
            &AppError::Io(format!("failed to open {path} with {body} {key} {auth}")),
        );

        let lines = capture::snapshot();
        assert!(lines.iter().any(|line| line.contains("event=app_start")));
        assert!(lines
            .iter()
            .any(|line| line.contains("event=database_open_failed") && line.contains("code=IO")));

        let joined = lines.join("\n");
        assert!(!message_contains_forbidden_substring(
            &joined,
            &[body, key, auth, path, r"D:\Users", "Writer"],
        ));
    }

    #[test]
    fn migration_events_include_sanitized_id_only() {
        capture::clear();
        emit_info_migration(
            TARGET_DB,
            DiagEvent::MigrationStarted,
            "0003_volumes_chapters",
        );
        emit_error_migration(
            TARGET_DB,
            DiagEvent::MigrationFailed,
            "0003_volumes_chapters",
            &AppError::Database("SQL error near SELECT with user text".into()),
        );
        let joined = capture::snapshot().join("\n");
        assert!(joined.contains("migration_id=0003_volumes_chapters"));
        assert!(joined.contains("code=DATABASE"));
        assert!(!joined.contains("SQL error"));
        assert!(!joined.contains("user text"));
    }

    #[test]
    fn backup_restore_and_ai_targets_and_events_are_whitelisted() {
        assert_eq!(TARGET_BACKUP, "opalus::backup");
        assert_eq!(TARGET_RESTORE, "opalus::restore");
        assert_eq!(TARGET_AI, "opalus::ai");
        assert_eq!(DiagEvent::BackupStarted.as_str(), "backup_started");
        assert_eq!(DiagEvent::BackupSucceeded.as_str(), "backup_succeeded");
        assert_eq!(DiagEvent::BackupFailed.as_str(), "backup_failed");
        assert_eq!(DiagEvent::RestoreStarted.as_str(), "restore_started");
        assert_eq!(DiagEvent::RestoreSucceeded.as_str(), "restore_succeeded");
        assert_eq!(
            DiagEvent::RestoreValidationFailed.as_str(),
            "restore_validation_failed"
        );
        assert_eq!(DiagEvent::RestoreAborted.as_str(), "restore_aborted");
        assert_eq!(DiagEvent::RestoreRolledBack.as_str(), "restore_rolled_back");
        assert_eq!(
            DiagEvent::RestoreUnavailable.as_str(),
            "restore_unavailable"
        );
        assert_eq!(DiagEvent::AiRequestStarted.as_str(), "ai_request_started");
        assert_eq!(
            DiagEvent::AiRequestSucceeded.as_str(),
            "ai_request_succeeded"
        );
        assert_eq!(DiagEvent::AiRequestFailed.as_str(), "ai_request_failed");
    }

    #[test]
    fn restore_outcome_event_distinguishes_rollback_from_unavailable() {
        assert_eq!(
            restore_outcome_event(&AppError::RestoreRolledBack("x".into())),
            DiagEvent::RestoreRolledBack
        );
        assert_eq!(
            restore_outcome_event(&AppError::Unavailable("x".into())),
            DiagEvent::RestoreUnavailable
        );
        assert_eq!(
            restore_outcome_event(&AppError::RestoreAborted("x".into())),
            DiagEvent::RestoreAborted
        );
        assert_eq!(
            restore_outcome_event(&AppError::RestoreValidationFailed("x".into())),
            DiagEvent::RestoreValidationFailed
        );
    }

    #[test]
    fn backup_restore_emit_never_includes_error_display_text() {
        capture::clear();
        let path = r"D:\Users\Writer\AppData\Local\com.opalus.app\opalus.sqlite";
        emit_error_code(
            TARGET_BACKUP,
            DiagEvent::BackupFailed,
            &AppError::Io(format!("failed to publish backup to {path}")),
        );
        emit_error_code(
            TARGET_RESTORE,
            DiagEvent::RestoreUnavailable,
            &AppError::Unavailable(format!(
                "database unavailable: safety rollback reopen failed ({path}): UNIQUE constraint"
            )),
        );
        let joined = capture::snapshot().join("\n");
        assert!(joined.contains("opalus::backup|ERROR|event=backup_failed code=IO"));
        assert!(joined
            .contains("opalus::restore|ERROR|event=restore_unavailable code=DATABASE_UNAVAILABLE"));
        assert!(!message_contains_forbidden_substring(
            &joined,
            &[path, r"D:\Users", "Writer", "UNIQUE constraint", "publish"],
        ));
    }
}
