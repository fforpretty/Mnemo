use tauri::State;

use crate::commands::db_lock::lock_db;
use crate::db::Db;
use crate::error::{AppError, CommandError};
use crate::services::backup_service;
use std::path::PathBuf;

/// Manual database backup to `destination_path` (ADR-020 / ADR-022).
///
/// Holds the live Db mutex for the entire operation so other commands cannot write.
#[tauri::command]
pub fn backup_database(
    db: State<'_, Db>,
    destination_path: String,
) -> Result<(), CommandError> {
    Ok(backup_database_inner(&db, &destination_path)?)
}

/// Shared entry used by the Tauri command and unit tests.
pub(crate) fn backup_database_inner(db: &Db, destination_path: &str) -> Result<(), AppError> {
    let connection = lock_db(db)?;
    let destination = PathBuf::from(destination_path);
    backup_service::backup_database(&connection, &destination)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::db_lock::{lock_db, lock_db_state};
    use crate::db::{self, open_and_migrate};
    use crate::error::CommandError;
    use sha2::{Digest, Sha256};
    use std::fs;
    use std::path::{Path, PathBuf};
    use std::sync::Mutex;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!(
            "mnemo-backup-cmd-{}-{}-{}",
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

    fn make_db(dir: &Path) -> Db {
        let path = dir.join("mnemo.sqlite");
        let conn = open_and_migrate(&path).expect("live");
        conn.execute(
            "INSERT INTO app_meta (key, value) VALUES ('backup_cmd_probe', 'live-seed')
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            [],
        )
        .expect("seed");
        drop(conn);
        let conn = open_and_migrate(&path).expect("reopen");
        Db {
            connection: Mutex::new(Some(conn)),
            path,
        }
    }

    fn none_db(dir: &Path) -> Db {
        Db {
            connection: Mutex::new(None),
            path: dir.join("mnemo.sqlite"),
        }
    }

    fn sha256_hex(path: &Path) -> String {
        let bytes = fs::read(path).expect("read");
        Sha256::digest(&bytes)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect()
    }

    fn backup_temp_leftovers(dir: &Path) -> Vec<PathBuf> {
        fs::read_dir(dir)
            .expect("list")
            .filter_map(Result::ok)
            .map(|e| e.path())
            .filter(|p| {
                let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
                name.starts_with(".mnemo-backup-") && name.ends_with(".tmp")
            })
            .collect()
    }

    fn read_probe(db: &Db) -> String {
        let guard = lock_db(db).expect("lock");
        guard
            .query_row(
                "SELECT value FROM app_meta WHERE key = 'backup_cmd_probe'",
                [],
                |row| row.get(0),
            )
            .expect("probe")
    }

    #[test]
    fn none_connection_returns_database_unavailable_without_reopening() {
        let dir = temp_dir("none");
        let db = none_db(&dir);
        let dest = dir.join("backup.sqlite");
        assert!(!db.path.exists(), "fixture path must not exist");

        let err = backup_database_inner(&db, dest.to_str().expect("utf8")).expect_err("none");
        let command = CommandError::from(err);
        assert_eq!(command.code, "DATABASE_UNAVAILABLE");

        assert!(!db.path.exists(), "must not create or open db.path");
        assert!(
            lock_db_state(&db).expect("state").is_none(),
            "None must remain None"
        );
        assert!(!dest.exists(), "must not create destination");
        assert!(
            backup_temp_leftovers(&dir).is_empty(),
            "must not leave temp files"
        );

        remove_tree(&dir);
    }

    #[test]
    fn empty_destination_returns_validation_without_files() {
        let dir = temp_dir("empty");
        let db = make_db(&dir);
        let before = list_dir_names(&dir);

        let err = backup_database_inner(&db, "").expect_err("empty");
        let command = CommandError::from(err);
        assert_eq!(command.code, "VALIDATION");

        let blank = backup_database_inner(&db, "   ").expect_err("blank");
        let blank_cmd = CommandError::from(blank);
        // Service may map blank to VALIDATION or IO depending on parent checks.
        assert!(
            blank_cmd.code == "VALIDATION" || blank_cmd.code == "IO",
            "unexpected code {}",
            blank_cmd.code
        );

        assert_eq!(list_dir_names(&dir), before, "no new files for empty path");
        assert!(backup_temp_leftovers(&dir).is_empty());
        assert_eq!(read_probe(&db), "live-seed");

        remove_tree(&dir);
    }

    #[test]
    fn successful_backup_writes_integrity_ok_file_and_keeps_live_usable() {
        let dir = temp_dir("ok");
        let db = make_db(&dir);
        let dest = dir.join("backup.sqlite");

        backup_database_inner(&db, dest.to_str().expect("utf8")).expect("backup");

        assert!(dest.exists(), "destination must exist");
        assert!(
            backup_temp_leftovers(&dir).is_empty(),
            "temp must be cleaned after publish"
        );

        let backup = rusqlite::Connection::open(&dest).expect("open backup");
        db::integrity_check(&backup).expect("integrity");
        let value: String = backup
            .query_row(
                "SELECT value FROM app_meta WHERE key = 'backup_cmd_probe'",
                [],
                |row| row.get(0),
            )
            .expect("probe in backup");
        assert_eq!(value, "live-seed");
        drop(backup);

        assert_eq!(read_probe(&db), "live-seed");
        let guard = lock_db(&db).expect("live still Some");
        guard
            .execute(
                "INSERT INTO app_meta (key, value) VALUES ('after_backup', '1')
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                [],
            )
            .expect("write after backup");
        drop(guard);

        remove_tree(&dir);
    }

    #[test]
    fn existing_destination_fails_without_clobber_or_temps() {
        let dir = temp_dir("exists");
        let db = make_db(&dir);
        let dest = dir.join("backup.sqlite");
        fs::write(&dest, b"do-not-clobber").expect("seed");
        let hash_before = sha256_hex(&dest);

        let err = backup_database_inner(&db, dest.to_str().expect("utf8")).expect_err("exists");
        let command = CommandError::from(err);
        assert_eq!(command.code, "VALIDATION");
        assert!(
            command.message.contains("already exists"),
            "{}",
            command.message
        );

        assert_eq!(sha256_hex(&dest), hash_before);
        assert_eq!(fs::read(&dest).expect("read"), b"do-not-clobber");
        assert!(
            backup_temp_leftovers(&dir).is_empty(),
            "reject-before-work must leave no .mnemo-backup-*.tmp"
        );
        assert_eq!(read_probe(&db), "live-seed");

        remove_tree(&dir);
    }

    #[test]
    fn service_errors_map_to_established_command_codes() {
        // Contract mirror: AppError → CommandError codes used by backup paths.
        assert_eq!(
            CommandError::from(AppError::Unavailable("u".into())).code,
            "DATABASE_UNAVAILABLE"
        );
        assert_eq!(
            CommandError::from(AppError::Validation("v".into())).code,
            "VALIDATION"
        );
        assert_eq!(
            CommandError::from(AppError::Io("io".into())).code,
            "IO"
        );
        assert_eq!(
            CommandError::from(AppError::Database("db".into())).code,
            "DATABASE"
        );

        // Live path: missing parent is Io from the service; Command maps to IO unchanged.
        let dir = temp_dir("missing-parent");
        let db = make_db(&dir);
        let missing = dir.join("no-such-dir").join("backup.sqlite");
        let err = backup_database_inner(&db, missing.to_str().expect("utf8")).expect_err("parent");
        let command = CommandError::from(err);
        assert_eq!(command.code, "IO");
        assert!(
            command.message.contains("does not exist")
                || command.message.contains("not a directory"),
            "{}",
            command.message
        );
        assert!(backup_temp_leftovers(&dir).is_empty());
        assert!(!missing.exists());

        remove_tree(&dir);
    }

    fn list_dir_names(dir: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(dir)
            .expect("list")
            .filter_map(Result::ok)
            .filter_map(|e| e.file_name().into_string().ok())
            .collect();
        names.sort();
        names
    }
}
