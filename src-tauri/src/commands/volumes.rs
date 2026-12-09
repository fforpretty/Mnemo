use std::sync::MutexGuard;

use rusqlite::Connection;
use tauri::State;

use crate::db::Db;
use crate::error::CommandError;
use crate::models::{
    CreateVolumeInput, DeletePreview, MoveDirection, UpdateVolumeInput, Volume,
};
use crate::services::volume_service;

fn lock_db<'a>(db: &'a State<'_, Db>) -> Result<MutexGuard<'a, Connection>, CommandError> {
    db.connection.lock().map_err(|error| CommandError {
        code: "DATABASE".to_string(),
        message: format!("database lock poisoned: {error}"),
    })
}

#[tauri::command]
pub fn list_volumes(db: State<'_, Db>, project_id: String) -> Result<Vec<Volume>, CommandError> {
    let connection = lock_db(&db)?;
    Ok(volume_service::list_volumes(&connection, &project_id)?)
}

#[tauri::command]
pub fn create_volume(
    db: State<'_, Db>,
    project_id: String,
    title: String,
    description: Option<String>,
) -> Result<Volume, CommandError> {
    let connection = lock_db(&db)?;
    Ok(volume_service::create_volume(
        &connection,
        CreateVolumeInput {
            project_id,
            title,
            description,
        },
    )?)
}

#[tauri::command]
pub fn update_volume(
    db: State<'_, Db>,
    id: String,
    title: String,
    description: String,
) -> Result<Volume, CommandError> {
    let connection = lock_db(&db)?;
    Ok(volume_service::update_volume(
        &connection,
        UpdateVolumeInput {
            id,
            title,
            description,
        },
    )?)
}

#[tauri::command]
pub fn preview_delete_volume(
    db: State<'_, Db>,
    id: String,
) -> Result<DeletePreview, CommandError> {
    let connection = lock_db(&db)?;
    Ok(volume_service::preview_delete_volume(&connection, &id)?)
}

#[tauri::command]
pub fn delete_volume(db: State<'_, Db>, id: String) -> Result<(), CommandError> {
    let connection = lock_db(&db)?;
    Ok(volume_service::delete_volume(&connection, &id)?)
}

#[tauri::command]
pub fn move_volume(
    db: State<'_, Db>,
    id: String,
    direction: MoveDirection,
) -> Result<Volume, CommandError> {
    let connection = lock_db(&db)?;
    Ok(volume_service::move_volume(&connection, &id, direction)?)
}
