use std::sync::MutexGuard;

use rusqlite::Connection;
use tauri::State;

use crate::db::Db;
use crate::error::CommandError;
use crate::models::{
    CreateEntryRelationshipInput, EntryRelationshipView, UpdateRelationshipInput,
};
use crate::services::relationship_service;

fn lock_db<'a>(db: &'a State<'_, Db>) -> Result<MutexGuard<'a, Connection>, CommandError> {
    db.connection.lock().map_err(|error| CommandError {
        code: "DATABASE".to_string(),
        message: format!("database lock poisoned: {error}"),
    })
}

#[tauri::command]
pub fn list_entry_relationships(
    db: State<'_, Db>,
    entry_id: String,
) -> Result<Vec<EntryRelationshipView>, CommandError> {
    let connection = lock_db(&db)?;
    Ok(relationship_service::list_entry_relationships(
        &connection,
        &entry_id,
    )?)
}

#[tauri::command]
pub fn create_entry_relationship(
    db: State<'_, Db>,
    source_entry_id: String,
    target_entry_id: String,
    relationship_type: String,
    description: Option<String>,
) -> Result<EntryRelationshipView, CommandError> {
    let connection = lock_db(&db)?;
    Ok(relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id,
            target_entry_id,
            relationship_type,
            description,
        },
    )?)
}

#[tauri::command]
pub fn update_relationship(
    db: State<'_, Db>,
    id: String,
    relationship_type: String,
    description: String,
) -> Result<EntryRelationshipView, CommandError> {
    let connection = lock_db(&db)?;
    Ok(relationship_service::update_relationship(
        &connection,
        UpdateRelationshipInput {
            id,
            relationship_type,
            description,
        },
    )?)
}

#[tauri::command]
pub fn delete_relationship(db: State<'_, Db>, id: String) -> Result<(), CommandError> {
    let connection = lock_db(&db)?;
    Ok(relationship_service::delete_relationship(&connection, &id)?)
}
