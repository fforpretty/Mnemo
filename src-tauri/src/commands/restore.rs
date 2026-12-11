//! Tauri command for live database restore (Phase 4.3-D4-D).
//!
//! Does **not** acquire the Db mutex — [`restore_service::restore_database`] owns the lock lifecycle.

use std::path::PathBuf;

use tauri::State;

use crate::db::Db;
use crate::error::{AppError, CommandError};
use crate::services::restore_service::{self, RestoreReport};

/// Restore the live database from a user-selected candidate SQLite file.
///
/// `candidate_path` must be the original candidate database path (not staging/safety internals).
#[tauri::command]
pub fn restore_database(
    db: State<'_, Db>,
    candidate_path: String,
) -> Result<RestoreReport, CommandError> {
    Ok(restore_database_inner(&db, &candidate_path)?)
}

/// Shared entry used by the Tauri command and unit tests (no mutex taken here).
pub(crate) fn restore_database_inner(
    db: &Db,
    candidate_path: &str,
) -> Result<RestoreReport, AppError> {
    let path = parse_candidate_path(candidate_path)?;
    restore_service::restore_database(db, &path)
}

fn parse_candidate_path(raw: &str) -> Result<PathBuf, AppError> {
    if raw.trim().is_empty() {
        return Err(AppError::Validation(
            "candidate path must not be empty".to_string(),
        ));
    }
    Ok(PathBuf::from(raw))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::db_lock::lock_db;
    use crate::db::{self, open_and_migrate};
    use crate::services::restore_service::{restore_database_with_faults, RestoreFaults};
    use serde_json::json;
    use std::fs;
    use std::path::Path;
    use std::sync::Mutex;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!(
            "mnemo-restore-cmd-{}-{}-{}",
            label,
            std::process::id(),
            nanos
        ));
        fs::create_dir_all(&dir).expect("dir");
        dir
    }

    fn remove_tree(path: &Path) {
        let _ = fs::remove_dir_all(path);
    }

    fn make_db(dir: &Path, seed: &str) -> Db {
        let path = dir.join("mnemo.sqlite");
        let conn = open_and_migrate(&path).expect("live");
        conn.execute(
            "INSERT INTO app_meta (key, value) VALUES ('restore_probe', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            [seed],
        )
        .expect("seed");
        drop(conn);
        let conn = open_and_migrate(&path).expect("reopen");
        Db {
            connection: Mutex::new(Some(conn)),
            path,
        }
    }

    fn make_candidate(dir: &Path, name: &str, seed: &str) -> PathBuf {
        let path = dir.join(name);
        let conn = open_and_migrate(&path).expect("candidate");
        conn.execute(
            "INSERT INTO app_meta (key, value) VALUES ('restore_probe', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            [seed],
        )
        .expect("seed");
        drop(conn);
        path
    }

    fn read_probe(db: &Db) -> String {
        let guard = lock_db(db).expect("lock");
        guard
            .query_row(
                "SELECT value FROM app_meta WHERE key = 'restore_probe'",
                [],
                |row| row.get(0),
            )
            .expect("probe")
    }

    #[test]
    fn empty_candidate_path_returns_validation() {
        let dir = temp_dir("empty");
        let db = make_db(&dir, "live");
        let err = restore_database_inner(&db, "   ").expect_err("empty");
        let command = CommandError::from(err);
        assert_eq!(command.code, "VALIDATION");
        assert_eq!(read_probe(&db), "live");
        remove_tree(&dir);
    }

    #[test]
    fn missing_candidate_maps_to_restore_validation_failed() {
        let dir = temp_dir("missing");
        let db = make_db(&dir, "live");
        let missing = dir.join("nope.sqlite");
        let err = restore_database_inner(&db, missing.to_str().unwrap()).expect_err("missing");
        let command = CommandError::from(err);
        assert_eq!(command.code, "RESTORE_VALIDATION_FAILED");
        assert_eq!(read_probe(&db), "live");
        remove_tree(&dir);
    }

    #[test]
    fn successful_restore_returns_report_without_internal_paths() {
        let dir = temp_dir("ok");
        let db = make_db(&dir, "live-before");
        let candidate = make_candidate(&dir, "candidate.sqlite", "from-candidate");

        let report = restore_database_inner(&db, candidate.to_str().unwrap()).expect("restore");
        assert_eq!(
            report.known_migration_count,
            db::known_migration_versions().len()
        );
        assert_eq!(read_probe(&db), "from-candidate");

        let value = serde_json::to_value(&report).expect("serialize");
        assert_eq!(
            value,
            json!({
                "applied_prefix_len": report.applied_prefix_len,
                "known_migration_count": report.known_migration_count,
            })
        );
        let text = serde_json::to_string(&report).expect("string");
        assert!(!text.contains("staging"));
        assert!(!text.contains("safety"));
        assert!(!text.contains("displaced"));
        assert!(!text.contains("mnemo-restore"));

        remove_tree(&dir);
    }

    #[test]
    fn rolled_back_maps_to_restore_rolled_back_code() {
        let dir = temp_dir("rolled");
        let db = make_db(&dir, "live-before");
        let candidate = make_candidate(&dir, "candidate.sqlite", "from-candidate");
        let faults = RestoreFaults {
            fail_open_after_install: true,
            ..RestoreFaults::default()
        };
        let err = restore_database_with_faults(&db, &candidate, &faults).expect_err("rollback");
        let command = CommandError::from(err);
        assert_eq!(command.code, "RESTORE_ROLLED_BACK");
        assert_eq!(read_probe(&db), "live-before");
        remove_tree(&dir);
    }

    #[test]
    fn rollback_unavailable_maps_to_database_unavailable() {
        let dir = temp_dir("unavail");
        let db = make_db(&dir, "live-before");
        let candidate = make_candidate(&dir, "candidate.sqlite", "from-candidate");
        let faults = RestoreFaults {
            fail_open_after_install: true,
            fail_open_after_rollback: true,
            ..RestoreFaults::default()
        };
        let err = restore_database_with_faults(&db, &candidate, &faults).expect_err("unavailable");
        let command = CommandError::from(err);
        assert_eq!(command.code, "DATABASE_UNAVAILABLE");
        assert!(db.connection.lock().expect("lock").is_none());
        remove_tree(&dir);
    }

    #[test]
    fn aborted_maps_to_restore_aborted_code() {
        let dir = temp_dir("abort");
        let db = make_db(&dir, "live-before");
        let candidate = make_candidate(&dir, "candidate.sqlite", "from-candidate");
        let faults = RestoreFaults {
            fail_close: true,
            ..RestoreFaults::default()
        };
        let err = restore_database_with_faults(&db, &candidate, &faults).expect_err("abort");
        let command = CommandError::from(err);
        assert_eq!(command.code, "RESTORE_ABORTED");
        assert_eq!(read_probe(&db), "live-before");
        remove_tree(&dir);
    }

    #[test]
    fn command_inner_does_not_double_lock() {
        // restore_database_inner must not call lock_db before the service; otherwise
        // restore_service's lock_db_state would deadlock on the same Mutex.
        let dir = temp_dir("no-deadlock");
        let db = make_db(&dir, "live-before");
        let candidate = make_candidate(&dir, "candidate.sqlite", "from-candidate");
        let report = restore_database_inner(&db, candidate.to_str().unwrap()).expect("restore");
        assert!(report.known_migration_count > 0);
        lock_db(&db).expect("usable after restore");
        remove_tree(&dir);
    }

    #[test]
    fn restore_error_codes_are_exact_strings() {
        for (error, code) in [
            (
                AppError::Unavailable("u".into()),
                "DATABASE_UNAVAILABLE",
            ),
            (
                AppError::RestoreRolledBack("r".into()),
                "RESTORE_ROLLED_BACK",
            ),
            (AppError::RestoreAborted("a".into()), "RESTORE_ABORTED"),
            (
                AppError::RestoreValidationFailed("v".into()),
                "RESTORE_VALIDATION_FAILED",
            ),
            (AppError::Database("d".into()), "DATABASE"),
            (AppError::Io("i".into()), "IO"),
            (AppError::Validation("val".into()), "VALIDATION"),
        ] {
            assert_eq!(CommandError::from(error).code, code);
        }
    }
}
