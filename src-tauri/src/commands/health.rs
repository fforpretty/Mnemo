use serde::Serialize;
use tauri::State;

use crate::commands::db_lock::lock_db;
use crate::db::{self, Db};
use crate::error::CommandError;

#[derive(Serialize)]
pub struct PingResponse {
    pub ok: bool,
    pub message: String,
}

#[derive(Serialize)]
pub struct DbHealthResponse {
    pub ok: bool,
    pub db_path: String,
    pub written_value: String,
    pub read_value: String,
}

#[tauri::command]
pub fn ping() -> Result<PingResponse, CommandError> {
    Ok(PingResponse {
        ok: true,
        message: "OPALUS Rust backend is running.".to_string(),
    })
}

#[tauri::command]
pub fn db_health(db: State<'_, Db>) -> Result<DbHealthResponse, CommandError> {
    let connection = lock_db(&db)?;

    let written_value = db::write_health_check(&connection)?;
    let read_value = db::read_meta(&connection, "phase0_health")?.unwrap_or_default();

    Ok(DbHealthResponse {
        ok: written_value == read_value,
        db_path: db.path.to_string_lossy().to_string(),
        written_value,
        read_value,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::db_lock::{lock_db, lock_db_state};
    use crate::db::open_memory_migrated;
    use crate::error::AppError;
    use std::path::PathBuf;
    use std::sync::Mutex;

    fn test_db(connection: Option<rusqlite::Connection>) -> Db {
        Db {
            connection: Mutex::new(connection),
            path: PathBuf::from("health-test.sqlite"),
        }
    }

    #[test]
    fn db_health_logic_works_when_some() {
        let db = test_db(Some(open_memory_migrated().expect("memory")));
        let connection = lock_db(&db).expect("lock");
        let written = db::write_health_check(&connection).expect("write");
        let read = db::read_meta(&connection, "phase0_health")
            .expect("read")
            .unwrap_or_default();
        assert_eq!(written, read);
    }

    #[test]
    fn db_health_path_unavailable_when_none() {
        let db = test_db(None);
        let err = lock_db(&db).expect_err("none");
        let command = CommandError::from(err);
        assert_eq!(command.code, "DATABASE_UNAVAILABLE");

        // Same entry health uses; still None — no reopen.
        assert!(lock_db_state(&db).expect("state").is_none());
        assert!(matches!(
            lock_db(&db).expect_err("still none"),
            AppError::Unavailable(_)
        ));
    }
}
