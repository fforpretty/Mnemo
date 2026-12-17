use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::Connection;

use crate::diagnostics::{self, DiagEvent, TARGET_DB};
use crate::error::AppError;
use crate::services::migration_history;
use crate::time_util::utc_now_iso;

pub struct Db {
    /// `None` means the live connection is closed or unavailable (ADR-022 / Phase 4.3-D4-B).
    /// Callers must not reopen via `path` outside the restore lifecycle.
    pub connection: Mutex<Option<Connection>>,
    pub path: PathBuf,
}

const MIGRATIONS: &[(&str, &str)] = &[
    ("0001_init", include_str!("../migrations/0001_init.sql")),
    (
        "0002_projects",
        include_str!("../migrations/0002_projects.sql"),
    ),
    (
        "0003_volumes_chapters",
        include_str!("../migrations/0003_volumes_chapters.sql"),
    ),
    (
        "0004_knowledge_types_entries",
        include_str!("../migrations/0004_knowledge_types_entries.sql"),
    ),
    ("0005_tags", include_str!("../migrations/0005_tags.sql")),
    (
        "0006_relationships",
        include_str!("../migrations/0006_relationships.sql"),
    ),
    (
        "0007_ai_provider_configs",
        include_str!("../migrations/0007_ai_provider_configs.sql"),
    ),
    (
        "0008_ai_provider_supports_tools",
        include_str!("../migrations/0008_ai_provider_supports_tools.sql"),
    ),
    (
        "0009_agent_sessions",
        include_str!("../migrations/0009_agent_sessions.sql"),
    ),
    (
        "0010_agent_chat_sessions",
        include_str!("../migrations/0010_agent_chat_sessions.sql"),
    ),
    (
        "0011_agent_undo_ledger",
        include_str!("../migrations/0011_agent_undo_ledger.sql"),
    ),
    (
        "0012_relationship_suggestions",
        include_str!("../migrations/0012_relationship_suggestions.sql"),
    ),
    (
        "0013_builtin_knowledge_schemas",
        include_str!("../migrations/0013_builtin_knowledge_schemas.sql"),
    ),
];

/// Known migration version ids in apply order (derived from [`MIGRATIONS`], not a second list).
pub(crate) fn known_migration_versions() -> &'static [&'static str] {
    use std::sync::OnceLock;
    static VERSIONS: OnceLock<Vec<&'static str>> = OnceLock::new();
    VERSIONS
        .get_or_init(|| MIGRATIONS.iter().map(|(version, _)| *version).collect())
        .as_slice()
}

/// SQLite `PRAGMA synchronous=FULL` read-back value.
const SYNCHRONOUS_FULL: i64 = 2;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum DbBackend {
    /// On-disk database: WAL is required (ADR-021).
    File,
    /// In-memory database: WAL is not required or guaranteed.
    /// Constructed from `open_memory_migrated` (test-only).
    #[cfg_attr(not(test), allow(dead_code))]
    Memory,
}

/// Shared connection hardening (ADR-021). Same call path for production and tests.
fn configure_connection(connection: &Connection, backend: DbBackend) -> Result<(), AppError> {
    connection.pragma_update(None, "foreign_keys", "ON")?;
    connection.pragma_update(None, "synchronous", "FULL")?;

    if matches!(backend, DbBackend::File) {
        // journal_mode returns a row; use query_row so set failures and mode are visible.
        let mode: String =
            connection.query_row("PRAGMA journal_mode = WAL", [], |row| row.get(0))?;
        if !mode.eq_ignore_ascii_case("wal") {
            return Err(AppError::Database(format!(
                "failed to enable WAL: journal_mode is '{mode}', expected 'wal'"
            )));
        }
    }

    verify_connection_config(connection, backend)
}

fn verify_connection_config(connection: &Connection, backend: DbBackend) -> Result<(), AppError> {
    let foreign_keys: i64 = connection.query_row("PRAGMA foreign_keys", [], |row| row.get(0))?;
    if foreign_keys != 1 {
        return Err(AppError::Database(format!(
            "foreign_keys must be ON (1), got {foreign_keys}"
        )));
    }

    let synchronous: i64 = connection.query_row("PRAGMA synchronous", [], |row| row.get(0))?;
    if synchronous != SYNCHRONOUS_FULL {
        return Err(AppError::Database(format!(
            "synchronous must be FULL ({SYNCHRONOUS_FULL}), got {synchronous}"
        )));
    }

    if matches!(backend, DbBackend::File) {
        let mode: String = connection.query_row("PRAGMA journal_mode", [], |row| row.get(0))?;
        if !mode.eq_ignore_ascii_case("wal") {
            return Err(AppError::Database(format!(
                "journal_mode must be wal for file databases, got '{mode}'"
            )));
        }
    }

    Ok(())
}

/// Physical/structure check. Passes only when PRAGMA returns exactly one row: `ok`.
/// Used on startup open and on backup snapshots (ADR-022).
pub(crate) fn integrity_check(connection: &Connection) -> Result<(), AppError> {
    let mut statement = connection.prepare("PRAGMA integrity_check")?;
    let rows = statement.query_map([], |row| row.get::<_, String>(0))?;

    let mut messages = Vec::new();
    for row in rows {
        messages.push(row.map_err(AppError::from)?);
    }

    evaluate_integrity_check_messages(&messages)
}

fn evaluate_integrity_check_messages(messages: &[String]) -> Result<(), AppError> {
    match messages {
        [single] if single.eq_ignore_ascii_case("ok") => Ok(()),
        [] => Err(AppError::Database(
            "integrity_check returned no rows".to_string(),
        )),
        [single] => Err(AppError::Database(format!(
            "integrity_check failed: {single}"
        ))),
        many => Err(AppError::Database(format!(
            "integrity_check failed with {} messages: {}",
            many.len(),
            many.join("; ")
        ))),
    }
}

pub fn open_and_migrate(path: &Path) -> Result<Connection, AppError> {
    diagnostics::emit_info(TARGET_DB, DiagEvent::DatabaseOpenStarted);

    match open_and_migrate_inner(path) {
        Ok(connection) => {
            diagnostics::emit_info(TARGET_DB, DiagEvent::DatabaseOpenSucceeded);
            Ok(connection)
        }
        Err(error) => {
            diagnostics::emit_error_code(TARGET_DB, DiagEvent::DatabaseOpenFailed, &error);
            Err(error)
        }
    }
}

fn open_and_migrate_inner(path: &Path) -> Result<Connection, AppError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }

    let connection = Connection::open(path)?;
    configure_connection(&connection, DbBackend::File)?;
    apply_migrations(&connection)?;
    run_startup_integrity_check(&connection)?;
    Ok(connection)
}

#[cfg(test)]
pub fn open_memory_migrated() -> Result<Connection, AppError> {
    let connection = Connection::open_in_memory()?;
    configure_connection(&connection, DbBackend::Memory)?;
    apply_migrations(&connection)?;
    run_startup_integrity_check(&connection)?;
    Ok(connection)
}

fn ensure_schema_migrations_table(connection: &Connection) -> Result<(), AppError> {
    connection.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version TEXT PRIMARY KEY NOT NULL,
            applied_at TEXT NOT NULL
        );",
    )?;
    Ok(())
}

/// True when the DB has user/schema objects beyond an empty migration ledger.
///
/// Used to distinguish a fresh database (empty history allowed) from a DB that
/// already has business schema but no recorded history (must fail closed).
fn has_business_schema(connection: &Connection) -> Result<bool, AppError> {
    // Tables only: indexes/triggers alone are not treated as an initialized app DB.
    // (Also avoids false positives from test-only triggers on schema_migrations.)
    let exists: i64 = connection.query_row(
        "SELECT EXISTS(
            SELECT 1 FROM sqlite_master
            WHERE type = 'table'
              AND name NOT LIKE 'sqlite_%'
              AND name != 'schema_migrations'
         )",
        [],
        |row| row.get(0),
    )?;
    Ok(exists != 0)
}

/// Fail-closed history check before applying any pending migration.
///
/// - Empty history + no business schema → fresh DB, allow initialize.
/// - Empty history + business schema → reject (do not treat as fresh).
/// - Non-empty history → must be a continuous prefix of known versions
///   (same rules as restore candidate validation via [`assert_migration_prefix`]).
fn validate_startup_migration_history(connection: &Connection) -> Result<(), AppError> {
    let applied = migration_history::read_applied_migration_versions(connection)?;
    if applied.is_empty() {
        if has_business_schema(connection)? {
            return Err(AppError::Validation(
                "database contains schema objects without a recorded migration history; \
                 refusing to initialize as a fresh database"
                    .to_string(),
            ));
        }
        return Ok(());
    }
    migration_history::assert_migration_prefix(&applied, known_migration_versions())?;
    Ok(())
}

fn apply_migrations(connection: &Connection) -> Result<(), AppError> {
    ensure_schema_migrations_table(connection)?;
    // Reject unknown/gapped/corrupt history before mutating schema further.
    validate_startup_migration_history(connection)?;

    for (version, sql) in MIGRATIONS {
        let already_applied: bool = connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = ?1)",
            [version],
            |row| row.get(0),
        )?;

        if already_applied {
            continue;
        }

        diagnostics::emit_info_migration(TARGET_DB, DiagEvent::MigrationStarted, version);

        // One transaction per version: migration SQL + schema_migrations row.
        // On any error, dropping the Transaction rolls back both.
        let apply_result = (|| -> Result<(), AppError> {
            let tx = connection.unchecked_transaction()?;
            tx.execute_batch(sql)?;
            tx.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                [*version, &utc_now_iso()],
            )?;
            tx.commit()?;
            Ok(())
        })();

        match apply_result {
            Ok(()) => {
                diagnostics::emit_info_migration(TARGET_DB, DiagEvent::MigrationSucceeded, version);
            }
            Err(app_error) => {
                diagnostics::emit_error_migration(
                    TARGET_DB,
                    DiagEvent::MigrationFailed,
                    version,
                    &app_error,
                );
                return Err(app_error);
            }
        }
    }

    Ok(())
}

/// Startup-path integrity check with diagnostic events (not used for backup snapshots).
fn run_startup_integrity_check(connection: &Connection) -> Result<(), AppError> {
    match integrity_check(connection) {
        Ok(()) => {
            diagnostics::emit_info(TARGET_DB, DiagEvent::IntegrityCheckSucceeded);
            Ok(())
        }
        Err(error) => {
            diagnostics::emit_error_code(TARGET_DB, DiagEvent::IntegrityCheckFailed, &error);
            Err(error)
        }
    }
}

pub fn write_health_check(connection: &Connection) -> Result<String, AppError> {
    let value = unix_now();
    connection.execute(
        "INSERT INTO app_meta (key, value) VALUES ('phase0_health', ?1)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [&value],
    )?;
    Ok(value)
}

pub fn read_meta(connection: &Connection, key: &str) -> Result<Option<String>, AppError> {
    let mut statement = connection.prepare("SELECT value FROM app_meta WHERE key = ?1")?;
    let mut rows = statement.query([key])?;
    match rows.next()? {
        Some(row) => Ok(Some(row.get(0)?)),
        None => Ok(None),
    }
}

fn unix_now() -> String {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs().to_string())
        .unwrap_or_else(|_| "0".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_sqlite_path(label: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "opalus-{label}-{}-{}.sqlite",
            std::process::id(),
            unix_now()
        ))
    }

    fn remove_sqlite_files(path: &Path) {
        let _ = fs::remove_file(path);
        let wal = path.with_extension("sqlite-wal");
        let shm = path.with_extension("sqlite-shm");
        // Also try common -wal / -shm suffix next to the db file.
        let wal_alt = PathBuf::from(format!("{}-wal", path.display()));
        let shm_alt = PathBuf::from(format!("{}-shm", path.display()));
        let _ = fs::remove_file(wal);
        let _ = fs::remove_file(shm);
        let _ = fs::remove_file(wal_alt);
        let _ = fs::remove_file(shm_alt);
    }

    #[test]
    fn file_db_configure_sets_wal_full_and_foreign_keys() {
        let path = temp_sqlite_path("cfg-file");
        remove_sqlite_files(&path);

        let connection = open_and_migrate(&path).expect("open file db");

        let journal_mode: String = connection
            .query_row("PRAGMA journal_mode", [], |row| row.get(0))
            .expect("journal_mode");
        let synchronous: i64 = connection
            .query_row("PRAGMA synchronous", [], |row| row.get(0))
            .expect("synchronous");
        let foreign_keys: i64 = connection
            .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
            .expect("foreign_keys");

        assert!(
            journal_mode.eq_ignore_ascii_case("wal"),
            "expected wal, got {journal_mode}"
        );
        assert_eq!(
            synchronous, SYNCHRONOUS_FULL,
            "expected synchronous FULL ({SYNCHRONOUS_FULL})"
        );
        assert_eq!(foreign_keys, 1, "expected foreign_keys ON");

        drop(connection);
        remove_sqlite_files(&path);
    }

    #[test]
    fn memory_db_configure_sets_full_and_foreign_keys_without_requiring_wal() {
        let connection = open_memory_migrated().expect("open memory db");

        let foreign_keys: i64 = connection
            .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
            .expect("foreign_keys");
        let synchronous: i64 = connection
            .query_row("PRAGMA synchronous", [], |row| row.get(0))
            .expect("synchronous");
        let journal_mode: String = connection
            .query_row("PRAGMA journal_mode", [], |row| row.get(0))
            .expect("journal_mode");

        assert_eq!(foreign_keys, 1, "expected foreign_keys ON");
        assert_eq!(
            synchronous, SYNCHRONOUS_FULL,
            "expected synchronous FULL ({SYNCHRONOUS_FULL})"
        );
        // Observed on bundled SQLite: "memory". Do not require "wal".
        assert!(
            !journal_mode.is_empty(),
            "journal_mode should be readable, got {journal_mode:?}"
        );
    }

    #[test]
    fn verify_file_config_returns_err_when_journal_mode_is_not_wal() {
        let path = temp_sqlite_path("cfg-nowal");
        remove_sqlite_files(&path);

        let connection = Connection::open(&path).expect("open");
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("fk");
        connection
            .pragma_update(None, "synchronous", "FULL")
            .expect("sync");
        let mode: String = connection
            .query_row("PRAGMA journal_mode = DELETE", [], |row| row.get(0))
            .expect("force delete");
        assert!(
            mode.eq_ignore_ascii_case("delete"),
            "precondition: delete mode, got {mode}"
        );

        let error = verify_connection_config(&connection, DbBackend::File)
            .expect_err("non-WAL file config must err");
        let message = error.to_string();
        assert!(
            message.contains("journal_mode"),
            "expected journal_mode error, got {message}"
        );

        drop(connection);
        remove_sqlite_files(&path);
    }

    #[test]
    fn verify_config_returns_err_when_synchronous_is_not_full() {
        let connection = Connection::open_in_memory().expect("memory");
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("fk");
        connection
            .pragma_update(None, "synchronous", "OFF")
            .expect("sync off");

        let error = verify_connection_config(&connection, DbBackend::Memory)
            .expect_err("synchronous OFF must err");
        let message = error.to_string();
        assert!(
            message.contains("synchronous"),
            "expected synchronous error, got {message}"
        );
    }

    #[test]
    fn verify_config_returns_err_when_foreign_keys_are_off() {
        let connection = Connection::open_in_memory().expect("memory");
        // Intentionally leave foreign_keys OFF; set other required knobs so
        // the failure is attributable to foreign_keys alone.
        connection
            .pragma_update(None, "foreign_keys", "OFF")
            .expect("fk off");
        connection
            .pragma_update(None, "synchronous", "FULL")
            .expect("sync full");

        let before: i64 = connection
            .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
            .expect("fk before");
        assert_eq!(before, 0, "precondition: foreign_keys must be OFF");

        let error = verify_connection_config(&connection, DbBackend::Memory)
            .expect_err("foreign_keys OFF must err");
        let message = error.to_string();
        assert!(
            message.contains("foreign_keys"),
            "expected foreign_keys error, got {message}"
        );

        // verify_connection_config must not re-enable foreign_keys to mask the failure.
        let after: i64 = connection
            .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
            .expect("fk after");
        assert_eq!(after, 0, "verify must not turn foreign_keys back ON");
    }

    #[test]
    fn file_db_open_passes_integrity_check() {
        let path = temp_sqlite_path("integrity-file");
        remove_sqlite_files(&path);

        let connection = open_and_migrate(&path).expect("open file db");
        // Re-run the real PRAGMA; must be exactly one "ok" row.
        let messages = {
            let mut statement = connection
                .prepare("PRAGMA integrity_check")
                .expect("prepare integrity_check");
            statement
                .query_map([], |row| row.get(0))
                .expect("query")
                .collect::<Result<Vec<String>, _>>()
                .expect("rows")
        };
        assert_eq!(messages, vec!["ok".to_string()]);

        drop(connection);
        remove_sqlite_files(&path);
    }

    #[test]
    fn file_db_survives_close_and_reopen_under_wal() {
        let dir = std::env::temp_dir().join(format!(
            "opalus-wal-reopen-{}-{}",
            std::process::id(),
            unix_now()
        ));
        fs::create_dir_all(&dir).expect("temp dir");
        let path = dir.join("opalus.sqlite");
        remove_sqlite_files(&path);

        {
            let connection = open_and_migrate(&path).expect("first open");
            assert_file_connection_pragmas(&connection);

            connection
                .execute_batch(
                    "CREATE TABLE phase41_reopen_probe (
                        id TEXT PRIMARY KEY NOT NULL,
                        note TEXT NOT NULL
                     );
                     INSERT INTO phase41_reopen_probe (id, note)
                     VALUES ('probe-1', 'wal-reopen-ok');",
                )
                .expect("write probe row");

            // Normal close: drop the Connection (no custom checkpoint).
            drop(connection);
        }

        // Reopen must not depend on -wal/-shm still being present.
        let connection = open_and_migrate(&path).expect("reopen after close");
        assert_file_connection_pragmas(&connection);

        let note: String = connection
            .query_row(
                "SELECT note FROM phase41_reopen_probe WHERE id = 'probe-1'",
                [],
                |row| row.get(0),
            )
            .expect("probe row must survive reopen");
        assert_eq!(note, "wal-reopen-ok");

        // open_and_migrate already ran integrity_check; assert the live PRAGMA too.
        let messages = {
            let mut statement = connection
                .prepare("PRAGMA integrity_check")
                .expect("prepare integrity_check");
            statement
                .query_map([], |row| row.get(0))
                .expect("query")
                .collect::<Result<Vec<String>, _>>()
                .expect("rows")
        };
        assert_eq!(messages, vec!["ok".to_string()]);

        drop(connection);
        remove_sqlite_files(&path);
        let _ = fs::remove_dir_all(&dir);
    }

    fn assert_file_connection_pragmas(connection: &Connection) {
        let journal_mode: String = connection
            .query_row("PRAGMA journal_mode", [], |row| row.get(0))
            .expect("journal_mode");
        let synchronous: i64 = connection
            .query_row("PRAGMA synchronous", [], |row| row.get(0))
            .expect("synchronous");
        let foreign_keys: i64 = connection
            .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
            .expect("foreign_keys");

        assert!(
            journal_mode.eq_ignore_ascii_case("wal"),
            "expected wal, got {journal_mode}"
        );
        assert_eq!(
            synchronous, SYNCHRONOUS_FULL,
            "expected synchronous FULL ({SYNCHRONOUS_FULL}), got {synchronous}"
        );
        assert_eq!(foreign_keys, 1, "expected foreign_keys ON");
    }

    #[test]
    fn memory_db_open_passes_integrity_check() {
        let connection = open_memory_migrated().expect("open memory db");
        let messages = {
            let mut statement = connection
                .prepare("PRAGMA integrity_check")
                .expect("prepare integrity_check");
            statement
                .query_map([], |row| row.get(0))
                .expect("query")
                .collect::<Result<Vec<String>, _>>()
                .expect("rows")
        };
        assert_eq!(messages, vec!["ok".to_string()]);
    }

    #[test]
    fn evaluate_integrity_check_rejects_non_ok_and_multiple_rows() {
        let non_ok = evaluate_integrity_check_messages(&["*** in database main ***".to_string()]);
        let non_ok_message = non_ok.expect_err("non-ok must err").to_string();
        assert!(
            non_ok_message.contains("integrity_check failed"),
            "got {non_ok_message}"
        );

        let multi =
            evaluate_integrity_check_messages(&["row 1 bad".to_string(), "row 2 bad".to_string()]);
        let multi_message = multi.expect_err("multi must err").to_string();
        assert!(
            multi_message.contains("integrity_check failed"),
            "got {multi_message}"
        );
        assert!(multi_message.contains("2 messages"), "got {multi_message}");

        let empty = evaluate_integrity_check_messages(&[]);
        let empty_message = empty.expect_err("empty must err").to_string();
        assert!(empty_message.contains("no rows"), "got {empty_message}");

        evaluate_integrity_check_messages(&["ok".to_string()]).expect("ok passes");
        evaluate_integrity_check_messages(&["OK".to_string()]).expect("OK passes");
    }

    #[test]
    fn open_and_migrate_returns_err_when_database_fails_integrity_check() {
        let path = temp_sqlite_path("integrity-corrupt");
        remove_sqlite_files(&path);

        {
            let connection = open_and_migrate(&path).expect("create healthy db");
            drop(connection);
        }
        // Ensure sidecars are not masking a corrupted main file on reopen.
        remove_sqlite_files_sidecars_only(&path);

        let mut bytes = fs::read(&path).expect("read db bytes");
        assert!(
            bytes.len() > 400,
            "expected migrated db to have page payload to corrupt"
        );
        // Zero page payload after the 100-byte SQLite header so structure is invalid.
        for byte in bytes.iter_mut().skip(100) {
            *byte = 0;
        }
        fs::write(&path, &bytes).expect("write corrupt db");

        let error = open_and_migrate(&path).expect_err("corrupt db must not open successfully");
        let message = error.to_string().to_lowercase();
        assert!(
            message.contains("integrity_check")
                || message.contains("database")
                || message.contains("disk")
                || message.contains("file is not a database")
                || message.contains("malformed")
                || message.contains("corrupt")
                || message.contains("page"),
            "expected open/integrity failure, got {message}"
        );

        remove_sqlite_files(&path);
    }

    fn remove_sqlite_files_sidecars_only(path: &Path) {
        let wal_alt = PathBuf::from(format!("{}-wal", path.display()));
        let shm_alt = PathBuf::from(format!("{}-shm", path.display()));
        let _ = fs::remove_file(path.with_extension("sqlite-wal"));
        let _ = fs::remove_file(path.with_extension("sqlite-shm"));
        let _ = fs::remove_file(wal_alt);
        let _ = fs::remove_file(shm_alt);
    }

    #[test]
    fn integrity_check_function_passes_and_maps_failures_to_database_error() {
        let connection = open_memory_migrated().expect("open memory db");
        integrity_check(&connection).expect("second integrity_check after open");

        // Logical failure paths (non-ok / empty / multi) surface as AppError::Database.
        // Real PRAGMA execution errors also use `?` → AppError::from(rusqlite::Error).
        let err =
            evaluate_integrity_check_messages(&["corruption detected".into()]).expect_err("non-ok");
        assert!(
            matches!(err, AppError::Database(_)),
            "integrity failures must be AppError::Database, got {err:?}"
        );
    }

    #[test]
    fn applies_init_projects_and_structure_migrations() {
        let connection = open_memory_migrated().expect("migrated");
        let enabled: i64 = connection
            .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
            .expect("pragma");
        assert_eq!(enabled, 1);

        let written = write_health_check(&connection).expect("write");
        let read = read_meta(&connection, "phase0_health").expect("read");
        assert_eq!(read, Some(written));

        connection
            .execute_batch(
                "INSERT INTO projects (id, name, description, status, created_at, updated_at)
                 VALUES ('1', 'Test', '', 'active', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');
                 INSERT INTO volumes (id, project_id, title, description, sort_order, created_at, updated_at)
                 VALUES ('v1', '1', 'Vol', '', 0, '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');
                 INSERT INTO chapters (
                    id, project_id, volume_id, parent_id, title, content, sort_order, status,
                    word_count, created_at, updated_at
                 ) VALUES ('c1', '1', 'v1', NULL, 'Ch', '', 0, 'draft', 0, '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');",
            )
            .expect("seed structure");
        let count: i64 = connection
            .query_row("SELECT COUNT(*) FROM chapters", [], |row| row.get(0))
            .expect("count");
        assert_eq!(count, 1);

        let builtins: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM knowledge_types WHERE is_builtin = 1",
                [],
                |row| row.get(0),
            )
            .expect("builtin count");
        assert_eq!(builtins, 6);

        assert_table_exists(&connection, "tags");
        assert_table_exists(&connection, "knowledge_entry_tags");
        assert_table_exists(&connection, "relationships");
    }

    /// Apply production [`MIGRATIONS`] through `last_inclusive` (inclusive), recording versions.
    fn seed_partial_migrated_file(path: &Path, last_inclusive: &str) {
        let connection = Connection::open(path).expect("create partial db");
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .expect("fk on");
        connection
            .execute_batch(
                "CREATE TABLE IF NOT EXISTS schema_migrations (
                    version TEXT PRIMARY KEY NOT NULL,
                    applied_at TEXT NOT NULL
                );",
            )
            .expect("schema_migrations");

        let mut applied_any = false;
        for (version, sql) in MIGRATIONS {
            connection.execute_batch(sql).expect("apply migration sql");
            connection
                .execute(
                    "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                    [*version, "2024-01-01T00:00:00Z"],
                )
                .expect("record migration");
            applied_any = true;
            if *version == last_inclusive {
                break;
            }
        }
        assert!(
            applied_any,
            "last_inclusive {last_inclusive} must match a MIGRATIONS version"
        );
        let recorded: String = connection
            .query_row(
                "SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1",
                [],
                |row| row.get(0),
            )
            .expect("latest recorded");
        assert_eq!(
            recorded, last_inclusive,
            "fixture head must be {last_inclusive}"
        );
        drop(connection);
    }

    fn assert_schema_migrations_match_known(connection: &Connection) {
        let applied =
            crate::services::migration_history::read_applied_migration_versions(connection)
                .expect("read applied");
        let mut applied_sorted = applied;
        applied_sorted.sort();
        let mut known: Vec<String> = known_migration_versions()
            .iter()
            .map(|v| (*v).to_string())
            .collect();
        known.sort();
        assert_eq!(
            applied_sorted, known,
            "schema_migrations must equal MIGRATIONS / known_migration_versions"
        );
    }

    fn assert_head_tables_and_indexes(connection: &Connection) {
        for table in [
            "app_meta",
            "projects",
            "volumes",
            "chapters",
            "knowledge_types",
            "knowledge_entries",
            "tags",
            "knowledge_entry_tags",
            "relationships",
            "ai_provider_configs",
        ] {
            assert_table_exists(connection, table);
        }
        for index in [
            "idx_projects_status_updated",
            "idx_volumes_project_sort",
            "idx_chapters_volume_parent_sort",
            "idx_chapters_project",
            "idx_ai_provider_configs_one_enabled",
            "idx_ai_provider_configs_updated",
        ] {
            let exists: i64 = connection
                .query_row(
                    "SELECT EXISTS(
                        SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?1
                     )",
                    [index],
                    |row| row.get(0),
                )
                .unwrap_or_else(|_| panic!("index lookup failed: {index}"));
            assert_eq!(exists, 1, "expected index {index}");
        }
    }

    fn assert_upgraded_connection_basics(connection: &Connection) {
        assert_file_connection_pragmas(connection);
        integrity_check(connection).expect("integrity_check");
        assert_schema_migrations_match_known(connection);
        assert_head_tables_and_indexes(connection);

        // Basic write/read after upgrade.
        let written = write_health_check(connection).expect("write health");
        let read = read_meta(connection, "phase0_health").expect("read health");
        assert_eq!(read, Some(written));
    }

    #[test]
    fn upgrades_from_0001_to_current_head_preserves_app_meta() {
        let path = temp_sqlite_path("upgrade-0001");
        remove_sqlite_files(&path);

        seed_partial_migrated_file(&path, "0001_init");
        {
            let connection = Connection::open(&path).expect("seed meta");
            connection
                .execute(
                    "INSERT INTO app_meta (key, value) VALUES ('legacy_probe', 'from-0001')",
                    [],
                )
                .expect("seed app_meta");
            drop(connection);
        }

        let connection = open_and_migrate(&path).expect("upgrade from 0001");
        assert_upgraded_connection_basics(&connection);

        let probe: String = connection
            .query_row(
                "SELECT value FROM app_meta WHERE key = 'legacy_probe'",
                [],
                |row| row.get(0),
            )
            .expect("legacy meta retained");
        assert_eq!(probe, "from-0001");

        connection
            .execute(
                "INSERT INTO projects (id, name, description, status, created_at, updated_at)
                 VALUES ('p-new', 'After Upgrade', '', 'active', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z')",
                [],
            )
            .expect("write project after upgrade");

        drop(connection);
        remove_sqlite_files(&path);
    }

    #[test]
    fn upgrades_from_0002_to_current_head_preserves_projects() {
        let path = temp_sqlite_path("upgrade-0002");
        remove_sqlite_files(&path);

        seed_partial_migrated_file(&path, "0002_projects");
        {
            let connection = Connection::open(&path).expect("seed projects");
            connection
                .execute_batch(
                    "INSERT INTO app_meta (key, value) VALUES ('legacy_probe', 'from-0002');
                     INSERT INTO projects (id, name, description, status, created_at, updated_at)
                     VALUES
                       ('p1', 'Legacy Project', 'desc', 'active', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');",
                )
                .expect("seed");
            drop(connection);
        }

        let connection = open_and_migrate(&path).expect("upgrade from 0002");
        assert_upgraded_connection_basics(&connection);

        let name: String = connection
            .query_row("SELECT name FROM projects WHERE id = 'p1'", [], |row| {
                row.get(0)
            })
            .expect("project retained");
        assert_eq!(name, "Legacy Project");
        let probe: String = connection
            .query_row(
                "SELECT value FROM app_meta WHERE key = 'legacy_probe'",
                [],
                |row| row.get(0),
            )
            .expect("meta retained");
        assert_eq!(probe, "from-0002");

        connection
            .execute(
                "INSERT INTO volumes (id, project_id, title, description, sort_order, created_at, updated_at)
                 VALUES ('v-new', 'p1', 'Vol After', '', 0, '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z')",
                [],
            )
            .expect("write volume after upgrade");

        drop(connection);
        remove_sqlite_files(&path);
    }

    #[test]
    fn upgrades_from_0003_to_current_head_preserves_structure() {
        let path = temp_sqlite_path("upgrade-0003");
        remove_sqlite_files(&path);

        seed_partial_migrated_file(&path, "0003_volumes_chapters");
        {
            let connection = Connection::open(&path).expect("seed structure");
            connection
                .pragma_update(None, "foreign_keys", "ON")
                .expect("fk");
            connection
                .execute_batch(
                    "INSERT INTO app_meta (key, value) VALUES ('legacy_probe', 'from-0003');
                     INSERT INTO projects (id, name, description, status, created_at, updated_at)
                     VALUES
                       ('p1', 'Structure Project', '', 'active', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');
                     INSERT INTO volumes (id, project_id, title, description, sort_order, created_at, updated_at)
                     VALUES ('v1', 'p1', 'Vol One', '', 0, '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');
                     INSERT INTO chapters (
                        id, project_id, volume_id, parent_id, title, content, sort_order, status,
                        word_count, created_at, updated_at
                     ) VALUES (
                        'c1', 'p1', 'v1', NULL, 'Chapter One', 'legacy-body', 0, 'draft', 11,
                        '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'
                     );",
                )
                .expect("seed");
            drop(connection);
        }

        let connection = open_and_migrate(&path).expect("upgrade from 0003");
        assert_upgraded_connection_basics(&connection);

        let body: String = connection
            .query_row("SELECT content FROM chapters WHERE id = 'c1'", [], |row| {
                row.get(0)
            })
            .expect("chapter retained");
        assert_eq!(body, "legacy-body");
        let volume: String = connection
            .query_row("SELECT title FROM volumes WHERE id = 'v1'", [], |row| {
                row.get(0)
            })
            .expect("volume retained");
        assert_eq!(volume, "Vol One");

        connection
            .execute(
                "INSERT INTO knowledge_entries (
                    id, project_id, type_id, name, summary, content, custom_fields,
                    created_at, updated_at
                 ) VALUES (
                    'e-new', 'p1', '11111111-1111-4111-8111-111111111101',
                    'After Upgrade', '', '', '{}',
                    '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'
                 )",
                [],
            )
            .expect("write knowledge entry after upgrade");

        drop(connection);
        remove_sqlite_files(&path);
    }

    #[test]
    fn upgrades_from_0005_preserves_data_and_enforces_relationship_constraints() {
        let path = std::env::temp_dir().join(format!(
            "opalus-rel-upgrade-{}-{}.sqlite",
            std::process::id(),
            unix_now()
        ));
        let _ = fs::remove_file(&path);

        {
            let connection = Connection::open(&path).expect("create 0005 db file");
            connection
                .pragma_update(None, "foreign_keys", "ON")
                .expect("fk on");
            connection
                .execute_batch(
                    "CREATE TABLE IF NOT EXISTS schema_migrations (
                        version TEXT PRIMARY KEY NOT NULL,
                        applied_at TEXT NOT NULL
                    );",
                )
                .expect("schema_migrations");

            for (version, sql) in MIGRATIONS
                .iter()
                .take_while(|(v, _)| *v != "0006_relationships")
            {
                connection.execute_batch(sql).expect("apply through 0005");
                connection
                    .execute(
                        "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                        [*version, "2024-01-01T00:00:00Z"],
                    )
                    .expect("record migration");
            }

            connection
                .execute_batch(
                    "INSERT INTO projects (id, name, description, status, created_at, updated_at)
                     VALUES
                       ('p1', 'Project One', '', 'active', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');
                     INSERT INTO volumes (id, project_id, title, description, sort_order, created_at, updated_at)
                     VALUES ('v1', 'p1', 'Vol', '', 0, '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');
                     INSERT INTO chapters (
                        id, project_id, volume_id, parent_id, title, content, sort_order, status,
                        word_count, created_at, updated_at
                     ) VALUES (
                        'c1', 'p1', 'v1', NULL, 'Ch', 'body', 0, 'draft', 4,
                        '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'
                     );
                     INSERT INTO knowledge_entries (
                        id, project_id, type_id, name, summary, content, custom_fields,
                        created_at, updated_at
                     ) VALUES (
                        'e1', 'p1', '11111111-1111-4111-8111-111111111101',
                        'Hero', 's', 'c', '{}',
                        '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'
                     );
                     INSERT INTO tags (id, project_id, name, created_at)
                     VALUES ('t1', 'p1', 'faction', '2024-01-01T00:00:00Z');
                     INSERT INTO knowledge_entry_tags (entry_id, tag_id, project_id, created_at)
                     VALUES ('e1', 't1', 'p1', '2024-01-01T00:00:00Z');",
                )
                .expect("seed pre-0006 data");
        }

        let connection = open_and_migrate(&path).expect("upgrade file db to 0006");
        let _ = fs::remove_file(&path);

        let enabled: i64 = connection
            .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
            .expect("pragma");
        assert_eq!(enabled, 1);

        let rel_migration: i64 = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = '0006_relationships')",
                [],
                |row| row.get(0),
            )
            .expect("0006 recorded");
        assert_eq!(rel_migration, 1);

        assert_table_exists(&connection, "relationships");

        let chapter_body: String = connection
            .query_row("SELECT content FROM chapters WHERE id = 'c1'", [], |row| {
                row.get(0)
            })
            .expect("chapter");
        assert_eq!(chapter_body, "body");

        let tag_links: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM knowledge_entry_tags WHERE entry_id = 'e1'",
                [],
                |row| row.get(0),
            )
            .expect("tag links");
        assert_eq!(tag_links, 1);

        connection
            .execute(
                "INSERT INTO relationships (
                    id, project_id, source_type, source_id, target_type, target_id,
                    relationship_type, description, created_at
                 ) VALUES (
                    'r1', 'p1', 'chapter', 'c1', 'knowledge_entry', 'e1',
                    'mentions', '', '2024-01-01T00:00:00Z'
                 )",
                [],
            )
            .expect("chapter -> entry");

        connection
            .execute(
                "INSERT INTO relationships (
                    id, project_id, source_type, source_id, target_type, target_id,
                    relationship_type, description, created_at
                 ) VALUES (
                    'r2', 'p1', 'knowledge_entry', 'e1', 'chapter', 'c1',
                    'appears_in', '', '2024-01-01T00:00:00Z'
                 )",
                [],
            )
            .expect("entry -> chapter");

        connection
            .execute(
                "INSERT INTO relationships (
                    id, project_id, source_type, source_id, target_type, target_id,
                    relationship_type, description, created_at
                 ) VALUES (
                    'r3', 'p1', 'chapter', 'c1', 'knowledge_entry', 'e1',
                    'takes_place_in', '', '2024-01-01T00:00:00Z'
                 )",
                [],
            )
            .expect("same endpoints different type");

        let duplicate = connection.execute(
            "INSERT INTO relationships (
                id, project_id, source_type, source_id, target_type, target_id,
                relationship_type, description, created_at
             ) VALUES (
                'r4', 'p1', 'chapter', 'c1', 'knowledge_entry', 'e1',
                'mentions', 'dup', '2024-01-01T00:00:00Z'
             )",
            [],
        );
        assert!(duplicate.is_err(), "duplicate relationship must fail");

        let bad_source_type = connection.execute(
            "INSERT INTO relationships (
                id, project_id, source_type, source_id, target_type, target_id,
                relationship_type, description, created_at
             ) VALUES (
                'r5', 'p1', 'volume', 'c1', 'knowledge_entry', 'e1',
                'mentions', '', '2024-01-01T00:00:00Z'
             )",
            [],
        );
        assert!(bad_source_type.is_err(), "illegal source_type must fail");

        let bad_target_type = connection.execute(
            "INSERT INTO relationships (
                id, project_id, source_type, source_id, target_type, target_id,
                relationship_type, description, created_at
             ) VALUES (
                'r6', 'p1', 'chapter', 'c1', 'tag', 'e1',
                'mentions', '', '2024-01-01T00:00:00Z'
             )",
            [],
        );
        assert!(bad_target_type.is_err(), "illegal target_type must fail");

        let self_link = connection.execute(
            "INSERT INTO relationships (
                id, project_id, source_type, source_id, target_type, target_id,
                relationship_type, description, created_at
             ) VALUES (
                'r7', 'p1', 'knowledge_entry', 'e1', 'knowledge_entry', 'e1',
                'related_to', '', '2024-01-01T00:00:00Z'
             )",
            [],
        );
        assert!(self_link.is_err(), "self relationship must fail");

        let empty_type = connection.execute(
            "INSERT INTO relationships (
                id, project_id, source_type, source_id, target_type, target_id,
                relationship_type, description, created_at
             ) VALUES (
                'r8', 'p1', 'chapter', 'c1', 'knowledge_entry', 'e1',
                '   ', '', '2024-01-01T00:00:00Z'
             )",
            [],
        );
        assert!(empty_type.is_err(), "blank relationship_type must fail");

        let missing_project = connection.execute(
            "INSERT INTO relationships (
                id, project_id, source_type, source_id, target_type, target_id,
                relationship_type, description, created_at
             ) VALUES (
                'r9', 'missing', 'chapter', 'c1', 'knowledge_entry', 'e1',
                'mentions', '', '2024-01-01T00:00:00Z'
             )",
            [],
        );
        assert!(
            missing_project.is_err(),
            "project_id foreign key must reject missing project"
        );

        let rel_count: i64 = connection
            .query_row("SELECT COUNT(*) FROM relationships", [], |row| row.get(0))
            .expect("rel count");
        assert_eq!(rel_count, 3);
    }

    #[test]
    fn upgrades_from_0006_to_0007_preserves_data_and_creates_provider_table() {
        let path = temp_sqlite_path("upgrade-0006");
        remove_sqlite_files(&path);

        seed_partial_migrated_file(&path, "0006_relationships");
        {
            let connection = Connection::open(&path).expect("seed 0006 data");
            connection
                .execute(
                    "INSERT INTO projects (id, name, description, status, created_at, updated_at)
                     VALUES (
                        'p-keep', 'Keep Me', '', 'active',
                        '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'
                     )",
                    [],
                )
                .expect("seed project");
            drop(connection);
        }

        let connection = open_and_migrate(&path).expect("upgrade to 0007");
        assert_upgraded_connection_basics(&connection);

        let has_0007: i64 = connection
            .query_row(
                "SELECT EXISTS(
                    SELECT 1 FROM schema_migrations WHERE version = '0007_ai_provider_configs'
                 )",
                [],
                |row| row.get(0),
            )
            .expect("0007 lookup");
        assert_eq!(has_0007, 1);

        let project_name: String = connection
            .query_row("SELECT name FROM projects WHERE id = 'p-keep'", [], |row| {
                row.get(0)
            })
            .expect("project retained");
        assert_eq!(project_name, "Keep Me");

        connection
            .execute(
                "INSERT INTO ai_provider_configs (
                    id, display_name, base_url, model, enabled, created_at, updated_at
                 ) VALUES (
                    'cfg-1', 'Local', 'http://127.0.0.1:8080', 'test-model', 0,
                    '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'
                 )",
                [],
            )
            .expect("insert into new table");

        let blank_name = connection.execute(
            "INSERT INTO ai_provider_configs (
                id, display_name, base_url, model, enabled, created_at, updated_at
             ) VALUES (
                'cfg-bad', '  ', 'https://example.com', 'm', 0,
                '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'
             )",
            [],
        );
        assert!(blank_name.is_err(), "CHECK must reject blank display_name");

        drop(connection);
        remove_sqlite_files(&path);
    }

    #[test]
    fn upgrades_from_0004_applies_wal_full_and_integrity_check() {
        let path = temp_sqlite_path("upgrade-0004-hardening");
        remove_sqlite_files(&path);

        {
            let connection = Connection::open(&path).expect("create 0004 db file");
            connection
                .pragma_update(None, "foreign_keys", "ON")
                .expect("fk on");
            connection
                .execute_batch(
                    "CREATE TABLE IF NOT EXISTS schema_migrations (
                        version TEXT PRIMARY KEY NOT NULL,
                        applied_at TEXT NOT NULL
                    );",
                )
                .expect("schema_migrations");

            for (version, sql) in MIGRATIONS.iter().take_while(|(v, _)| *v != "0005_tags") {
                connection.execute_batch(sql).expect("apply through 0004");
                connection
                    .execute(
                        "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                        [*version, "2024-01-01T00:00:00Z"],
                    )
                    .expect("record migration");
            }

            // Minimal seed: one project row (from the existing 0004 upgrade fixture).
            connection
                .execute_batch(
                    "INSERT INTO projects (id, name, description, status, created_at, updated_at)
                     VALUES
                       ('p1', 'Project One', '', 'active', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');",
                )
                .expect("seed project");
        }

        let connection = open_and_migrate(&path).expect("upgrade from 0004 through current head");

        let project_name: String = connection
            .query_row("SELECT name FROM projects WHERE id = 'p1'", [], |row| {
                row.get(0)
            })
            .expect("project must survive upgrade");
        assert_eq!(project_name, "Project One");

        let has_0005: i64 = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = '0005_tags')",
                [],
                |row| row.get(0),
            )
            .expect("0005 lookup");
        let has_0006: i64 = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = '0006_relationships')",
                [],
                |row| row.get(0),
            )
            .expect("0006 lookup");
        assert_eq!(has_0005, 1, "0005_tags must be applied");
        assert_eq!(has_0006, 1, "0006_relationships must be applied");

        assert_file_connection_pragmas(&connection);

        let messages = {
            let mut statement = connection
                .prepare("PRAGMA integrity_check")
                .expect("prepare integrity_check");
            statement
                .query_map([], |row| row.get(0))
                .expect("query")
                .collect::<Result<Vec<String>, _>>()
                .expect("rows")
        };
        assert_eq!(messages, vec!["ok".to_string()]);

        drop(connection);
        remove_sqlite_files(&path);
    }

    #[test]
    fn upgrades_from_0004_preserves_data_and_enforces_tag_fks() {
        let path = std::env::temp_dir().join(format!(
            "opalus-tag-upgrade-{}-{}.sqlite",
            std::process::id(),
            unix_now()
        ));
        let _ = fs::remove_file(&path);

        {
            let connection = Connection::open(&path).expect("create 0004 db file");
            connection
                .pragma_update(None, "foreign_keys", "ON")
                .expect("fk on");
            connection
                .execute_batch(
                    "CREATE TABLE IF NOT EXISTS schema_migrations (
                        version TEXT PRIMARY KEY NOT NULL,
                        applied_at TEXT NOT NULL
                    );",
                )
                .expect("schema_migrations");

            for (version, sql) in MIGRATIONS.iter().take_while(|(v, _)| *v != "0005_tags") {
                connection.execute_batch(sql).expect("apply through 0004");
                connection
                    .execute(
                        "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                        [*version, "2024-01-01T00:00:00Z"],
                    )
                    .expect("record migration");
            }

            connection
                .execute_batch(
                    "INSERT INTO projects (id, name, description, status, created_at, updated_at)
                     VALUES
                       ('p1', 'Project One', '', 'active', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'),
                       ('p2', 'Project Two', '', 'active', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');
                     INSERT INTO volumes (id, project_id, title, description, sort_order, created_at, updated_at)
                     VALUES ('v1', 'p1', 'Vol', '', 0, '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');
                     INSERT INTO chapters (
                        id, project_id, volume_id, parent_id, title, content, sort_order, status,
                        word_count, created_at, updated_at
                     ) VALUES (
                        'c1', 'p1', 'v1', NULL, 'Ch', 'body', 0, 'draft', 4,
                        '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'
                     );
                     INSERT INTO knowledge_types (
                        id, project_id, name, description, is_builtin, schema, created_at
                     ) VALUES (
                        'kt-custom', 'p1', 'Custom', '', 0, '{}', '2024-01-01T00:00:00Z'
                     );
                     INSERT INTO knowledge_entries (
                        id, project_id, type_id, name, summary, content, custom_fields,
                        created_at, updated_at
                     ) VALUES
                       (
                         'e1', 'p1', '11111111-1111-4111-8111-111111111101',
                         'Hero', 's', 'c', '{}',
                         '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'
                       ),
                       (
                         'e2', 'p2', '11111111-1111-4111-8111-111111111101',
                         'Other', 's', 'c', '{}',
                         '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'
                       );",
                )
                .expect("seed pre-0005 data");
        }

        let connection = open_and_migrate(&path).expect("upgrade file db to 0005");
        let _ = fs::remove_file(&path);

        let tag_migration: i64 = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = '0005_tags')",
                [],
                |row| row.get(0),
            )
            .expect("0005 recorded");
        assert_eq!(tag_migration, 1);

        let chapter_body: String = connection
            .query_row("SELECT content FROM chapters WHERE id = 'c1'", [], |row| {
                row.get(0)
            })
            .expect("chapter");
        assert_eq!(chapter_body, "body");

        let custom_types: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM knowledge_types WHERE id = 'kt-custom'",
                [],
                |row| row.get(0),
            )
            .expect("custom type");
        assert_eq!(custom_types, 1);

        let entries: i64 = connection
            .query_row("SELECT COUNT(*) FROM knowledge_entries", [], |row| {
                row.get(0)
            })
            .expect("entries");
        assert_eq!(entries, 2);

        connection
            .execute(
                "INSERT INTO tags (id, project_id, name, created_at)
                 VALUES ('t1', 'p1', 'faction', '2024-01-01T00:00:00Z')",
                [],
            )
            .expect("create tag");
        connection
            .execute(
                "INSERT INTO knowledge_entry_tags (entry_id, tag_id, project_id, created_at)
                 VALUES ('e1', 't1', 'p1', '2024-01-01T00:00:00Z')",
                [],
            )
            .expect("same-project link");

        let cross_project = connection.execute(
            "INSERT INTO knowledge_entry_tags (entry_id, tag_id, project_id, created_at)
             VALUES ('e2', 't1', 'p1', '2024-01-01T00:00:00Z')",
            [],
        );
        assert!(
            cross_project.is_err(),
            "cross-project entry/tag link must fail"
        );

        let cross_project_mismatched_project_id = connection.execute(
            "INSERT INTO knowledge_entry_tags (entry_id, tag_id, project_id, created_at)
             VALUES ('e2', 't1', 'p2', '2024-01-01T00:00:00Z')",
            [],
        );
        assert!(
            cross_project_mismatched_project_id.is_err(),
            "tag/entry from different projects must fail even with entry project_id"
        );

        connection
            .execute("DELETE FROM tags WHERE id = 't1'", [])
            .expect("delete tag");
        let links_after_tag_delete: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM knowledge_entry_tags WHERE tag_id = 't1'",
                [],
                |row| row.get(0),
            )
            .expect("links after tag delete");
        assert_eq!(links_after_tag_delete, 0);

        connection
            .execute(
                "INSERT INTO tags (id, project_id, name, created_at)
                 VALUES ('t2', 'p1', 'faction', '2024-01-01T00:00:00Z')",
                [],
            )
            .expect("recreate tag");
        connection
            .execute(
                "INSERT INTO knowledge_entry_tags (entry_id, tag_id, project_id, created_at)
                 VALUES ('e1', 't2', 'p1', '2024-01-01T00:00:00Z')",
                [],
            )
            .expect("relink");
        connection
            .execute("DELETE FROM knowledge_entries WHERE id = 'e1'", [])
            .expect("delete entry");
        let links_after_entry_delete: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM knowledge_entry_tags WHERE entry_id = 'e1'",
                [],
                |row| row.get(0),
            )
            .expect("links after entry delete");
        assert_eq!(links_after_entry_delete, 0);

        let remaining_tag: i64 = connection
            .query_row("SELECT COUNT(*) FROM tags WHERE id = 't2'", [], |row| {
                row.get(0)
            })
            .expect("tag remains");
        assert_eq!(remaining_tag, 1);
    }

    fn assert_table_exists(connection: &Connection, name: &str) {
        let exists: i64 = connection
            .query_row(
                "SELECT EXISTS(
                    SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1
                 )",
                [name],
                |row| row.get(0),
            )
            .unwrap_or_else(|_| panic!("table lookup failed: {name}"));
        assert_eq!(exists, 1, "expected table {name}");
    }

    #[test]
    fn open_memory_emits_migration_and_integrity_success_events() {
        crate::diagnostics::capture::clear();
        let _connection = open_memory_migrated().expect("migrated");
        let lines = crate::diagnostics::capture::snapshot().join("\n");
        assert!(
            lines.contains("event=migration_started"),
            "expected migration_started, got {lines}"
        );
        assert!(
            lines.contains("event=migration_succeeded"),
            "expected migration_succeeded, got {lines}"
        );
        assert!(
            lines.contains("event=integrity_check_succeeded"),
            "expected integrity_check_succeeded, got {lines}"
        );
        assert!(!lines.contains("event=migration_failed"));
        assert!(!lines.contains("Authorization"));
        assert!(!lines.contains("sk-"));
    }

    #[test]
    fn migration_failure_emits_safe_error_code_without_sql_text() {
        crate::diagnostics::capture::clear();
        let connection = Connection::open_in_memory().expect("memory");
        connection
            .execute_batch(
                "CREATE TABLE IF NOT EXISTS schema_migrations (
                    version TEXT PRIMARY KEY NOT NULL,
                    applied_at TEXT NOT NULL
                );",
            )
            .expect("schema_migrations");

        let version = "0099_bad_sql";
        let sql = "THIS IS NOT VALID SQL ;;; secret-chapter-body sk-test-key C:\\Users\\secret\\db";
        diagnostics::emit_info_migration(TARGET_DB, DiagEvent::MigrationStarted, version);
        let error = match connection.execute_batch(sql) {
            Ok(()) => panic!("expected SQL failure"),
            Err(error) => AppError::from(error),
        };
        diagnostics::emit_error_migration(TARGET_DB, DiagEvent::MigrationFailed, version, &error);

        let lines = crate::diagnostics::capture::snapshot().join("\n");
        assert!(lines.contains("event=migration_started"));
        assert!(lines.contains("event=migration_failed"));
        assert!(lines.contains("code=DATABASE"));
        assert!(lines.contains("migration_id=0099_bad_sql"));
        assert!(!lines.contains("secret-chapter-body"));
        assert!(!lines.contains("sk-test-key"));
        assert!(!lines.contains(r"C:\Users"));
        assert!(!lines.contains("NOT VALID SQL"));
    }

    fn table_exists(connection: &Connection, name: &str) -> bool {
        connection
            .query_row(
                "SELECT EXISTS(
                    SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1
                 )",
                [name],
                |row| row.get::<_, i64>(0),
            )
            .map(|value| value != 0)
            .unwrap_or(false)
    }

    #[test]
    fn uncommitted_transaction_drop_rolls_back_ddl() {
        // Documents the rusqlite Transaction Drop contract our per-migration
        // atomicity relies on (SQL + version INSERT share one txn).
        let connection = Connection::open_in_memory().expect("memory");
        {
            let tx = connection.unchecked_transaction().expect("tx");
            tx.execute_batch("CREATE TABLE rollback_probe (id INTEGER PRIMARY KEY);")
                .expect("ddl");
            assert!(table_exists(&tx, "rollback_probe"));
            // Drop without commit → ROLLBACK.
        }
        assert!(
            !table_exists(&connection, "rollback_probe"),
            "DDL must roll back when the transaction is dropped uncommitted"
        );
    }

    #[test]
    fn migration_sql_rolls_back_when_schema_migrations_insert_fails() {
        let connection = Connection::open_in_memory().expect("memory");
        configure_connection(&connection, DbBackend::Memory).expect("configure");
        ensure_schema_migrations_table(&connection).expect("ledger");

        // Fail only the version INSERT for 0001; migration SQL would otherwise create app_meta.
        connection
            .execute_batch(
                "CREATE TRIGGER fail_0001_history_insert
                 BEFORE INSERT ON schema_migrations
                 WHEN NEW.version = '0001_init'
                 BEGIN
                   SELECT RAISE(ABORT, 'injected schema_migrations insert failure');
                 END;",
            )
            .expect("trigger");

        let err = apply_migrations(&connection).expect_err("insert must fail closed");
        assert!(
            matches!(err, AppError::Database(_)),
            "expected database error from aborted insert, got {err:?}"
        );
        assert!(
            !table_exists(&connection, "app_meta"),
            "0001 SQL must roll back with the failed history insert"
        );
        let applied =
            migration_history::read_applied_migration_versions(&connection).expect("read");
        assert!(
            applied.is_empty(),
            "failed migration must not leave a history row: {applied:?}"
        );

        connection
            .execute_batch("DROP TRIGGER fail_0001_history_insert;")
            .expect("drop trigger");

        apply_migrations(&connection).expect("retry after removing fault");
        assert!(table_exists(&connection, "app_meta"));
        assert_schema_migrations_match_known(&connection);
        assert_table_exists(&connection, "projects");
        assert_table_exists(&connection, "ai_provider_configs");
    }

    #[test]
    fn fresh_database_with_empty_history_initializes() {
        let path = temp_sqlite_path("fresh-empty-history");
        remove_sqlite_files(&path);
        let connection = open_and_migrate(&path).expect("fresh open");
        assert_schema_migrations_match_known(&connection);
        assert!(table_exists(&connection, "app_meta"));
        drop(connection);
        remove_sqlite_files(&path);
    }

    #[test]
    fn business_schema_without_history_is_rejected() {
        let path = temp_sqlite_path("orphan-schema");
        remove_sqlite_files(&path);
        {
            let connection = Connection::open(&path).expect("create");
            connection
                .execute_batch(
                    "CREATE TABLE projects (
                        id TEXT PRIMARY KEY NOT NULL,
                        name TEXT NOT NULL
                     );",
                )
                .expect("orphan business table");
        }
        let err = open_and_migrate(&path).expect_err("must reject");
        assert!(
            matches!(err, AppError::Validation(_)),
            "expected validation fail-closed, got {err:?}"
        );
        let message = err.to_string();
        assert!(
            message.contains("without a recorded migration history")
                || message.contains("refusing to initialize"),
            "{message}"
        );
        remove_sqlite_files(&path);
    }

    #[test]
    fn unknown_future_migration_history_is_rejected_on_open() {
        let path = temp_sqlite_path("future-history");
        remove_sqlite_files(&path);
        seed_partial_migrated_file(&path, "0002_projects");
        {
            let connection = Connection::open(&path).expect("open");
            connection
                .execute(
                    "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                    ["0099_from_the_future", "2024-01-01T00:00:00Z"],
                )
                .expect("future row");
        }
        let err = open_and_migrate(&path).expect_err("future must fail");
        assert!(
            matches!(err, AppError::Validation(_)),
            "expected validation, got {err:?}"
        );
        assert!(
            err.to_string().contains("unknown or future"),
            "{}",
            err.to_string()
        );
        remove_sqlite_files(&path);
    }

    #[test]
    fn gapped_migration_history_is_rejected_on_open() {
        let path = temp_sqlite_path("gapped-history");
        remove_sqlite_files(&path);
        seed_partial_migrated_file(&path, "0001_init");
        {
            let connection = Connection::open(&path).expect("open");
            // Record 0003 without 0002 → discontinuous prefix.
            connection
                .execute(
                    "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                    ["0003_volumes_chapters", "2024-01-01T00:00:00Z"],
                )
                .expect("gap row");
        }
        let err = open_and_migrate(&path).expect_err("gap must fail");
        assert!(
            matches!(err, AppError::Validation(_)),
            "expected validation, got {err:?}"
        );
        assert!(
            err.to_string().contains("continuous prefix") || err.to_string().contains("gap"),
            "{}",
            err.to_string()
        );
        remove_sqlite_files(&path);
    }

    #[test]
    fn duplicate_migration_history_is_rejected_on_open() {
        let path = temp_sqlite_path("dup-history");
        remove_sqlite_files(&path);
        // Bypass PRIMARY KEY by creating a non-PK ledger, then open_and_migrate
        // creates IF NOT EXISTS (keeps broken table) and reads duplicates.
        {
            let connection = Connection::open(&path).expect("create");
            connection
                .execute_batch(
                    "CREATE TABLE schema_migrations (
                        version TEXT NOT NULL,
                        applied_at TEXT NOT NULL
                     );
                     INSERT INTO schema_migrations (version, applied_at) VALUES
                        ('0001_init', '2024-01-01T00:00:00Z'),
                        ('0001_init', '2024-01-01T00:00:00Z');",
                )
                .expect("dup ledger");
        }
        let err = open_and_migrate(&path).expect_err("dup must fail");
        assert!(
            matches!(err, AppError::Validation(_)),
            "expected validation, got {err:?}"
        );
        assert!(
            err.to_string().contains("duplicate"),
            "{}",
            err.to_string()
        );
        remove_sqlite_files(&path);
    }

    #[test]
    fn empty_schema_migrations_table_without_business_schema_allows_init() {
        let path = temp_sqlite_path("empty-ledger-only");
        remove_sqlite_files(&path);
        {
            let connection = Connection::open(&path).expect("create");
            connection
                .execute_batch(
                    "CREATE TABLE schema_migrations (
                        version TEXT PRIMARY KEY NOT NULL,
                        applied_at TEXT NOT NULL
                     );",
                )
                .expect("empty ledger");
        }
        let connection = open_and_migrate(&path).expect("should init");
        assert_schema_migrations_match_known(&connection);
        drop(connection);
        remove_sqlite_files(&path);
    }

    #[test]
    fn integrity_check_failure_emits_event_with_database_code_only() {
        crate::diagnostics::capture::clear();
        let error = evaluate_integrity_check_messages(&[
            "corruption at C:\\Users\\alice\\secret.sqlite with chapter body".into(),
        ])
        .expect_err("non-ok");
        diagnostics::emit_error_code(TARGET_DB, DiagEvent::IntegrityCheckFailed, &error);
        let lines = crate::diagnostics::capture::snapshot().join("\n");
        assert!(
            !lines.contains("event=integrity_check_succeeded"),
            "unexpected success event in {lines}"
        );
        assert!(lines.contains("event=integrity_check_failed"));
        assert!(lines.contains("code=DATABASE"));
        assert!(!lines.contains("alice"));
        assert!(!lines.contains("chapter body"));
        assert!(!lines.contains("secret.sqlite"));
    }

    #[test]
    fn open_and_migrate_success_emits_open_lifecycle_without_paths() {
        crate::diagnostics::capture::clear();
        let path = temp_sqlite_path("diag-open-ok");
        remove_sqlite_files(&path);
        let connection = open_and_migrate(&path).expect("open");
        drop(connection);
        let lines = crate::diagnostics::capture::snapshot().join("\n");
        assert!(lines.contains("event=database_open_started"));
        assert!(lines.contains("event=database_open_succeeded"));
        assert!(lines.contains("event=integrity_check_succeeded"));
        let path_str = path.to_string_lossy();
        assert!(
            !lines.contains(path_str.as_ref()),
            "log must not contain db path {path_str}; lines={lines}"
        );
        remove_sqlite_files(&path);
    }
}
