//! Local startup diagnostics (Phase 6.4-B1).
//!
//! Emits whitelist-only structured log lines via the `log` crate.
//! Never logs paths, SQL, user content, credentials, or raw `Error` Debug.

use crate::error::AppError;

/// Log target namespace for startup / database lifecycle events.
pub const TARGET_STARTUP: &str = "mnemo::startup";
pub const TARGET_DB: &str = "mnemo::db";

/// Allowed startup / DB lifecycle event names (whitelist).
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
        }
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
    emit(
        log::Level::Info,
        target,
        event,
        None,
        Some(migration_id),
    );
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
            "integrity_check failed: C:\\Users\\alice\\AppData\\mnemo.sqlite secret-body"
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
                "mnemo.sqlite",
            ],
        ));
    }

    #[test]
    fn emit_captures_safe_lines_without_injected_secrets() {
        capture::clear();
        let body = "CHAPTER BODY SECRET TEXT";
        let key = "sk-live-secret-key";
        let auth = "Bearer sk-live-secret-key";
        let path = r"D:\Users\Writer\AppData\Local\com.mnemo.app\mnemo.sqlite";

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
        emit_info_migration(TARGET_DB, DiagEvent::MigrationStarted, "0003_volumes_chapters");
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
}
