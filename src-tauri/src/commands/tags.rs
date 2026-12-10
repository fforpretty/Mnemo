use std::sync::MutexGuard;

use rusqlite::Connection;
use tauri::State;

use crate::db::Db;
use crate::error::CommandError;
use crate::models::{CreateTagInput, RenameTagInput, Tag, TagDeletePreview};
use crate::services::tag_service;

fn lock_db<'a>(db: &'a State<'_, Db>) -> Result<MutexGuard<'a, Connection>, CommandError> {
    db.connection.lock().map_err(|error| CommandError {
        code: "DATABASE".to_string(),
        message: format!("database lock poisoned: {error}"),
    })
}

#[tauri::command]
pub fn list_tags(db: State<'_, Db>, project_id: String) -> Result<Vec<Tag>, CommandError> {
    let connection = lock_db(&db)?;
    Ok(tag_service::list_tags(&connection, &project_id)?)
}

#[tauri::command]
pub fn create_tag(
    db: State<'_, Db>,
    project_id: String,
    name: String,
) -> Result<Tag, CommandError> {
    let connection = lock_db(&db)?;
    Ok(tag_service::create_tag(
        &connection,
        CreateTagInput { project_id, name },
    )?)
}

#[tauri::command]
pub fn rename_tag(db: State<'_, Db>, id: String, name: String) -> Result<Tag, CommandError> {
    let connection = lock_db(&db)?;
    Ok(tag_service::rename_tag(
        &connection,
        RenameTagInput { id, name },
    )?)
}

#[tauri::command]
pub fn preview_delete_tag(
    db: State<'_, Db>,
    id: String,
) -> Result<TagDeletePreview, CommandError> {
    let connection = lock_db(&db)?;
    Ok(tag_service::preview_delete_tag(&connection, &id)?)
}

#[tauri::command]
pub fn delete_tag(db: State<'_, Db>, id: String) -> Result<(), CommandError> {
    let connection = lock_db(&db)?;
    Ok(tag_service::delete_tag(&connection, &id)?)
}

#[tauri::command]
pub fn list_entry_tags(db: State<'_, Db>, entry_id: String) -> Result<Vec<Tag>, CommandError> {
    let connection = lock_db(&db)?;
    Ok(tag_service::list_entry_tags(&connection, &entry_id)?)
}

#[tauri::command]
pub fn attach_tag_to_entry(
    db: State<'_, Db>,
    entry_id: String,
    tag_id: String,
) -> Result<(), CommandError> {
    let connection = lock_db(&db)?;
    Ok(tag_service::attach_tag_to_entry(
        &connection,
        &entry_id,
        &tag_id,
    )?)
}

#[tauri::command]
pub fn detach_tag_from_entry(
    db: State<'_, Db>,
    entry_id: String,
    tag_id: String,
) -> Result<(), CommandError> {
    let connection = lock_db(&db)?;
    Ok(tag_service::detach_tag_from_entry(
        &connection,
        &entry_id,
        &tag_id,
    )?)
}
