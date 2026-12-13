use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::Connection;

use crate::db;
use crate::diagnostics::{self, DiagEvent, TARGET_BACKUP};
use crate::error::AppError;

/// Create a consistent SQLite backup of `connection` at `destination`.
///
/// Holds no locks itself — the caller must hold the live Db mutex for the whole call
/// (ADR-020 / ADR-022). Uses `VACUUM INTO` only; never copies the live main file or WAL/SHM.
///
/// Emits at most one terminal backup diagnostic (`backup_succeeded` or `backup_failed`)
/// per call, in addition to `backup_started`.
pub fn backup_database(connection: &Connection, destination: &Path) -> Result<(), AppError> {
    diagnostics::emit_info(TARGET_BACKUP, DiagEvent::BackupStarted);
    match backup_database_inner(connection, destination) {
        Ok(()) => {
            diagnostics::emit_info(TARGET_BACKUP, DiagEvent::BackupSucceeded);
            Ok(())
        }
        Err(error) => {
            diagnostics::emit_error_code(TARGET_BACKUP, DiagEvent::BackupFailed, &error);
            Err(error)
        }
    }
}

/// Backup implementation without diagnostics.
///
/// Used by restore safety-copy so restore outcome events remain the sole
/// operation-level restore diagnostics (nested backup_* noise is avoided).
pub(crate) fn backup_database_inner(
    connection: &Connection,
    destination: &Path,
) -> Result<(), AppError> {
    let destination = validate_destination(destination)?;
    let parent = destination.parent().ok_or_else(|| {
        AppError::Validation("backup destination must have a parent directory".to_string())
    })?;

    if !parent.exists() {
        return Err(AppError::Io(format!(
            "backup destination directory does not exist: {}",
            parent.display()
        )));
    }
    if !parent.is_dir() {
        return Err(AppError::Io(format!(
            "backup destination parent is not a directory: {}",
            parent.display()
        )));
    }

    // Clearer error before work; publish step still enforces no-clobber (TOCTOU-safe).
    if destination.exists() {
        return Err(AppError::Validation(format!(
            "backup destination already exists: {}",
            destination.display()
        )));
    }

    let temp_path = create_temp_backup_path(parent)?;
    let mut temp_guard = TempPathGuard::new(temp_path.clone());

    vacuum_into(connection, &temp_path)?;

    {
        let backup_connection = Connection::open(&temp_path).map_err(|error| {
            AppError::Database(format!(
                "failed to open temporary backup for integrity_check: {error}"
            ))
        })?;
        db::integrity_check(&backup_connection).map_err(|error| {
            AppError::Database(format!("temporary backup integrity_check failed: {error}"))
        })?;
        // Drop before publish so Windows can rename/link the file.
    }

    publish_no_clobber(&temp_path, &destination).map_err(|error| {
        AppError::Io(format!(
            "failed to publish backup to {}: {error}",
            destination.display()
        ))
    })?;
    temp_guard.defuse();

    if !destination.exists() {
        return Err(AppError::Io(format!(
            "backup publish reported success but destination is missing: {}",
            destination.display()
        )));
    }

    Ok(())
}

fn validate_destination(destination: &Path) -> Result<PathBuf, AppError> {
    let raw = destination.to_str().ok_or_else(|| {
        AppError::Validation("backup destination path is not valid UTF-8".to_string())
    })?;
    if raw.trim().is_empty() {
        return Err(AppError::Validation(
            "backup destination path must not be empty".to_string(),
        ));
    }
    if destination.as_os_str().is_empty() {
        return Err(AppError::Validation(
            "backup destination path must not be empty".to_string(),
        ));
    }
    Ok(destination.to_path_buf())
}

fn create_temp_backup_path(parent: &Path) -> Result<PathBuf, AppError> {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    for attempt in 0..32 {
        let name = format!(
            ".opalus-backup-{}-{}-{attempt}.tmp",
            std::process::id(),
            nanos
        );
        let candidate = parent.join(name);
        if !candidate.exists() {
            return Ok(candidate);
        }
    }
    Err(AppError::Io(
        "failed to allocate a unique temporary backup path".to_string(),
    ))
}

/// Quote a filesystem path as a SQLite string literal for `VACUUM INTO`.
fn quote_sqlite_path(path: &Path) -> Result<String, AppError> {
    let raw = path.to_str().ok_or_else(|| {
        AppError::Validation("backup path is not valid UTF-8 for VACUUM INTO".to_string())
    })?;
    Ok(format!("'{}'", raw.replace('\'', "''")))
}

fn vacuum_into(connection: &Connection, dest: &Path) -> Result<(), AppError> {
    let quoted = quote_sqlite_path(dest)?;
    connection
        .execute_batch(&format!("VACUUM INTO {quoted}"))
        .map_err(|error| AppError::Database(format!("VACUUM INTO failed: {error}")))?;
    if !dest.exists() {
        return Err(AppError::Database(
            "VACUUM INTO completed but temporary backup file is missing".to_string(),
        ));
    }
    Ok(())
}

/// Publish `temp` to `dest` without replacing an existing `dest` (no-clobber).
///
/// Uses `hard_link(temp, dest)` then `remove_file(temp)`:
/// - Fails with `AlreadyExists` (or OS equivalent) if `dest` already exists — no overwrite.
/// - Requires the same directory/filesystem (caller places temp next to dest).
///
/// Note: Rust's `fs::rename` on Windows can replace an existing `dest` in practice, so it is
/// not used here. Filesystems without hard links (e.g. some FAT volumes) will fail publish
/// with a clear I/O error rather than risk clobbering.
fn publish_no_clobber(temp: &Path, dest: &Path) -> io::Result<()> {
    fs::hard_link(temp, dest)?;
    // Destination now references the backup; remove the temporary directory entry.
    match fs::remove_file(temp) {
        Ok(()) => Ok(()),
        Err(_cleanup_error) => {
            // Backup is already published at dest; do not report failure after success.
            Ok(())
        }
    }
}

struct TempPathGuard {
    path: Option<PathBuf>,
}

impl TempPathGuard {
    fn new(path: PathBuf) -> Self {
        Self { path: Some(path) }
    }

    fn defuse(&mut self) {
        self.path = None;
    }
}

impl Drop for TempPathGuard {
    fn drop(&mut self) {
        if let Some(path) = self.path.take() {
            let _ = fs::remove_file(path);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{open_and_migrate, open_memory_migrated};
    use crate::models::{CreateProjectInput, ProjectStatus};
    use crate::services::project_service;
    use std::sync::{Arc, Mutex};
    use std::thread;
    use std::time::Duration;

    fn temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "opalus-backup-{}-{}-{}",
            label,
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        fs::create_dir_all(&dir).expect("temp dir");
        dir
    }

    fn remove_tree(path: &Path) {
        let _ = fs::remove_dir_all(path);
    }

    #[test]
    fn backup_round_trip_preserves_committed_data_and_passes_integrity() {
        let dir = temp_dir("ok");
        let source_path = dir.join("source.sqlite");
        let dest_path = dir.join("backup.sqlite");

        let connection = open_and_migrate(&source_path).expect("source");
        let project = project_service::create_project(
            &connection,
            CreateProjectInput {
                name: "Backup Probe".to_string(),
                description: Some("from-source".to_string()),
                status: Some(ProjectStatus::Active),
            },
        )
        .expect("project");

        backup_database(&connection, &dest_path).expect("backup");

        assert!(dest_path.exists(), "final backup must exist");
        assert!(!dir.join(".opalus-backup-orphan").exists(), "sanity");

        let backup = Connection::open(&dest_path).expect("open backup");
        db::integrity_check(&backup).expect("backup integrity");
        let name: String = backup
            .query_row(
                "SELECT name FROM projects WHERE id = ?1",
                [&project.id],
                |row| row.get(0),
            )
            .expect("project in backup");
        assert_eq!(name, "Backup Probe");

        // Source remains usable.
        let again = project_service::create_project(
            &connection,
            CreateProjectInput {
                name: "After Backup".to_string(),
                description: None,
                status: Some(ProjectStatus::Active),
            },
        )
        .expect("source write after backup");
        assert!(!again.id.is_empty());

        drop(connection);
        drop(backup);
        remove_tree(&dir);
    }

    #[test]
    fn backup_includes_committed_rows_while_source_stays_open_under_wal() {
        let dir = temp_dir("wal");
        let source_path = dir.join("source.sqlite");
        let dest_path = dir.join("backup.sqlite");

        let connection = open_and_migrate(&source_path).expect("source");
        connection
            .execute(
                "INSERT INTO app_meta (key, value) VALUES ('backup_wal_probe', 'committed-in-wal')
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                [],
            )
            .expect("commit while WAL likely active");

        backup_database(&connection, &dest_path).expect("backup");

        let backup = Connection::open(&dest_path).expect("open backup");
        let value: String = backup
            .query_row(
                "SELECT value FROM app_meta WHERE key = 'backup_wal_probe'",
                [],
                |row| row.get(0),
            )
            .expect("probe in backup");
        assert_eq!(value, "committed-in-wal");

        drop(connection);
        drop(backup);
        remove_tree(&dir);
    }

    #[test]
    fn backup_rejects_existing_destination_without_overwrite() {
        let dir = temp_dir("exists");
        let source_path = dir.join("source.sqlite");
        let dest_path = dir.join("backup.sqlite");
        fs::write(&dest_path, b"do-not-clobber").expect("seed dest");

        let connection = open_and_migrate(&source_path).expect("source");
        let err = backup_database(&connection, &dest_path).expect_err("must reject");
        match err {
            AppError::Validation(message) => {
                assert!(message.contains("already exists"), "{message}");
            }
            other => panic!("expected Validation, got {other:?}"),
        }
        assert_eq!(
            fs::read(&dest_path).expect("read dest"),
            b"do-not-clobber",
            "existing destination must be unchanged"
        );

        drop(connection);
        remove_tree(&dir);
    }

    #[test]
    fn backup_rejects_empty_destination() {
        let connection = open_memory_migrated().expect("memory");
        // In-memory VACUUM INTO still needs a real path; empty should fail before that.
        let err = backup_database(&connection, Path::new("")).expect_err("empty");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");
        let err = backup_database(&connection, Path::new("   ")).expect_err("blank");
        // blank may fail UTF parent checks — still must not succeed
        assert!(
            matches!(err, AppError::Validation(_) | AppError::Io(_)),
            "{err:?}"
        );
    }

    #[test]
    fn backup_rejects_missing_parent_directory() {
        let dir = temp_dir("missing-parent");
        let source_path = dir.join("source.sqlite");
        let connection = open_and_migrate(&source_path).expect("source");
        let dest = dir.join("no-such-dir").join("backup.sqlite");
        let err = backup_database(&connection, &dest).expect_err("missing parent");
        match err {
            AppError::Io(message) => {
                assert!(
                    message.contains("does not exist") || message.contains("not a directory"),
                    "{message}"
                );
            }
            other => panic!("expected Io, got {other:?}"),
        }
        drop(connection);
        remove_tree(&dir);
    }

    #[test]
    fn publish_no_clobber_refuses_existing_target() {
        let dir = temp_dir("noclobber");
        let temp = dir.join("temp.sqlite");
        let dest = dir.join("dest.sqlite");
        fs::write(&temp, b"temp-bytes").expect("temp");
        fs::write(&dest, b"original").expect("dest");

        let err = publish_no_clobber(&temp, &dest).expect_err("must fail");
        assert!(
            err.kind() == io::ErrorKind::AlreadyExists || err.raw_os_error().is_some(),
            "expected no-clobber failure, got {err:?}"
        );
        assert_eq!(fs::read(&dest).expect("dest"), b"original");
        assert!(temp.exists(), "temp remains for caller cleanup on failure");

        remove_tree(&dir);
    }

    #[test]
    fn backup_temp_path_is_in_destination_directory() {
        let dir = temp_dir("same-dir");
        let parent = dir.join("out");
        fs::create_dir_all(&parent).expect("out");
        let temp = create_temp_backup_path(&parent).expect("temp");
        assert_eq!(temp.parent(), Some(parent.as_path()));
        assert!(temp
            .file_name()
            .and_then(|n| n.to_str())
            .is_some_and(|n| n.starts_with(".opalus-backup-") && n.ends_with(".tmp")));
        remove_tree(&dir);
    }

    #[test]
    fn quote_sqlite_path_escapes_single_quotes() {
        let path = Path::new("/tmp/o'brian.sqlite");
        assert_eq!(
            quote_sqlite_path(path).expect("quote"),
            "'/tmp/o''brian.sqlite'"
        );
    }

    #[test]
    fn backup_mutex_is_held_for_duration_of_backup() {
        // Mirrors production: other commands take the same Mutex; while backup holds it
        // they cannot proceed. We simulate with an Arc<Mutex<Connection>>.
        let dir = temp_dir("mutex");
        let source_path = dir.join("source.sqlite");
        let dest_path = dir.join("backup.sqlite");
        let connection = open_and_migrate(&source_path).expect("source");
        let db = Arc::new(Mutex::new(connection));

        let blocker = Arc::clone(&db);
        let started = Arc::new(Mutex::new(false));
        let started_flag = Arc::clone(&started);

        let handle = thread::spawn(move || {
            let guard = blocker.lock().expect("lock for backup");
            *started_flag.lock().expect("flag") = true;
            // Hold longer than the contending thread's try window.
            thread::sleep(Duration::from_millis(200));
            backup_database(&guard, &dest_path).expect("backup under lock");
        });

        // Wait until backup thread holds the mutex.
        for _ in 0..50 {
            if *started.lock().expect("flag") {
                break;
            }
            thread::sleep(Duration::from_millis(10));
        }
        assert!(
            *started.lock().expect("flag"),
            "backup thread did not start"
        );

        let contended = db.try_lock();
        assert!(
            contended.is_err(),
            "other command must not acquire Db mutex during backup"
        );

        handle.join().expect("backup thread");
        let _guard = db.lock().expect("reacquire after backup");
        remove_tree(&dir);
    }

    #[test]
    fn vacuum_into_rejects_sql_injection_via_path_quoting() {
        // A path containing SQL delimiters must be quoted so SQLite treats it as a filename.
        let dir = temp_dir("inject");
        let source_path = dir.join("source.sqlite");
        let connection = open_and_migrate(&source_path).expect("source");
        let nasty = dir.join("evil';drop table projects;--.sqlite");
        // Parent exists; destination does not. Backup should either succeed as a weird
        // filename or fail as Io/Database — never execute injected SQL.
        let result = backup_database(&connection, &nasty);
        let projects_exist: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='projects'",
                [],
                |row| row.get(0),
            )
            .expect("count");
        assert_eq!(projects_exist, 1, "injection must not drop projects");
        let _ = result;
        drop(connection);
        remove_tree(&dir);
    }

    #[test]
    fn backup_success_emits_started_and_succeeded_without_paths() {
        use crate::diagnostics::{self, message_contains_forbidden_substring};

        let dir = temp_dir("diag-ok");
        let source_path = dir.join("source.sqlite");
        let dest_path = dir.join("backup.sqlite");
        let connection = open_and_migrate(&source_path).expect("source");

        diagnostics::capture::clear();
        backup_database(&connection, &dest_path).expect("backup");
        let lines = diagnostics::capture::snapshot();
        let joined = lines.join("\n");

        assert!(
            lines
                .iter()
                .any(|line| { line.contains("opalus::backup|INFO|event=backup_started") }),
            "missing backup_started: {joined}"
        );
        assert!(
            lines
                .iter()
                .any(|line| { line.contains("opalus::backup|INFO|event=backup_succeeded") }),
            "missing backup_succeeded: {joined}"
        );
        assert_eq!(
            lines
                .iter()
                .filter(|line| line.contains("event=backup_succeeded")
                    || line.contains("event=backup_failed"))
                .count(),
            1,
            "exactly one terminal backup event: {joined}"
        );
        assert!(!message_contains_forbidden_substring(
            &joined,
            &[
                source_path.to_string_lossy().as_ref(),
                dest_path.to_string_lossy().as_ref(),
                dir.to_string_lossy().as_ref(),
                ".opalus-backup-",
                "VACUUM",
            ],
        ));

        drop(connection);
        remove_tree(&dir);
    }

    #[test]
    fn backup_failure_emits_single_failed_event_with_safe_code() {
        use crate::diagnostics::{self, message_contains_forbidden_substring};

        let dir = temp_dir("diag-fail");
        let source_path = dir.join("source.sqlite");
        let dest_path = dir.join("backup.sqlite");
        fs::write(&dest_path, b"occupied").expect("seed");
        let connection = open_and_migrate(&source_path).expect("source");

        diagnostics::capture::clear();
        let err = backup_database(&connection, &dest_path).expect_err("exists");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");

        let lines = diagnostics::capture::snapshot();
        let joined = lines.join("\n");
        assert!(
            lines
                .iter()
                .any(|line| { line.contains("opalus::backup|INFO|event=backup_started") }),
            "{joined}"
        );
        assert!(
            lines.iter().any(|line| {
                line.contains("opalus::backup|ERROR|event=backup_failed")
                    && line.contains("code=VALIDATION")
            }),
            "{joined}"
        );
        assert_eq!(
            lines
                .iter()
                .filter(|line| line.contains("event=backup_failed"))
                .count(),
            1,
            "no duplicated backup_failed: {joined}"
        );
        assert!(!lines.iter().any(|line| line.contains("backup_succeeded")));
        assert!(!message_contains_forbidden_substring(
            &joined,
            &[
                dest_path.to_string_lossy().as_ref(),
                dir.to_string_lossy().as_ref(),
                "already exists",
                "occupied",
            ],
        ));

        drop(connection);
        remove_tree(&dir);
    }
}
