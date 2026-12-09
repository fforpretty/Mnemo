use serde::Serialize;
use tauri::State;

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
        message: "Mnemo Rust backend is running.".to_string(),
    })
}

#[tauri::command]
pub fn db_health(db: State<'_, Db>) -> Result<DbHealthResponse, CommandError> {
    let connection = db
        .connection
        .lock()
        .map_err(|error| CommandError {
            code: "DATABASE".to_string(),
            message: format!("database lock poisoned: {error}"),
        })?;

    let written_value = db::write_health_check(&connection)?;
    let read_value = db::read_meta(&connection, "phase0_health")?.unwrap_or_default();

    Ok(DbHealthResponse {
        ok: written_value == read_value,
        db_path: db.path.to_string_lossy().to_string(),
        written_value,
        read_value,
    })
}
