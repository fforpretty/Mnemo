use tauri::State;

use crate::commands::db_lock::lock_db;
use crate::db::Db;
use crate::error::CommandError;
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
    let connection = lock_db(&db)?;
    let destination = PathBuf::from(destination_path);
    Ok(backup_service::backup_database(
        &connection,
        &destination,
    )?)
}
