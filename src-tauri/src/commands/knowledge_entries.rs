use std::sync::MutexGuard;

use rusqlite::Connection;
use tauri::State;

use crate::db::Db;
use crate::error::CommandError;
use crate::models::{
    CreateKnowledgeEntryInput, KnowledgeEntry, KnowledgeEntryDeletePreview,
    KnowledgeEntrySummary, UpdateKnowledgeEntryInput,
};
use crate::services::knowledge_entry_service;

fn lock_db<'a>(db: &'a State<'_, Db>) -> Result<MutexGuard<'a, Connection>, CommandError> {
    db.connection.lock().map_err(|error| CommandError {
        code: "DATABASE".to_string(),
        message: format!("database lock poisoned: {error}"),
    })
}

#[tauri::command]
pub fn list_knowledge_entries(
    db: State<'_, Db>,
    project_id: String,
    type_id: Option<String>,
    tag_id: Option<String>,
) -> Result<Vec<KnowledgeEntrySummary>, CommandError> {
    let connection = lock_db(&db)?;
    Ok(knowledge_entry_service::list_knowledge_entries(
        &connection,
        &project_id,
        type_id.as_deref(),
        tag_id.as_deref(),
    )?)
}

#[tauri::command]
pub fn get_knowledge_entry(
    db: State<'_, Db>,
    id: String,
) -> Result<KnowledgeEntry, CommandError> {
    let connection = lock_db(&db)?;
    Ok(knowledge_entry_service::get_knowledge_entry(&connection, &id)?)
}

#[tauri::command]
pub fn create_knowledge_entry(
    db: State<'_, Db>,
    project_id: String,
    type_id: String,
    name: String,
    summary: Option<String>,
    content: Option<String>,
    custom_fields: Option<String>,
) -> Result<KnowledgeEntry, CommandError> {
    let connection = lock_db(&db)?;
    Ok(knowledge_entry_service::create_knowledge_entry(
        &connection,
        CreateKnowledgeEntryInput {
            project_id,
            type_id,
            name,
            summary,
            content,
            custom_fields,
        },
    )?)
}

#[tauri::command]
pub fn update_knowledge_entry(
    db: State<'_, Db>,
    id: String,
    name: String,
    summary: String,
    content: String,
    custom_fields: String,
) -> Result<KnowledgeEntry, CommandError> {
    let connection = lock_db(&db)?;
    Ok(knowledge_entry_service::update_knowledge_entry(
        &connection,
        UpdateKnowledgeEntryInput {
            id,
            name,
            summary,
            content,
            custom_fields,
        },
    )?)
}

#[tauri::command]
pub fn preview_delete_knowledge_entry(
    db: State<'_, Db>,
    id: String,
) -> Result<KnowledgeEntryDeletePreview, CommandError> {
    let connection = lock_db(&db)?;
    Ok(knowledge_entry_service::preview_delete_knowledge_entry(
        &connection,
        &id,
    )?)
}

#[tauri::command]
pub fn delete_knowledge_entry(db: State<'_, Db>, id: String) -> Result<(), CommandError> {
    let connection = lock_db(&db)?;
    Ok(knowledge_entry_service::delete_knowledge_entry(
        &connection,
        &id,
    )?)
}
