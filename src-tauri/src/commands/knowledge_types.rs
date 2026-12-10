use std::sync::MutexGuard;

use rusqlite::Connection;
use tauri::State;

use crate::db::Db;
use crate::error::CommandError;
use crate::models::{
    CreateCustomKnowledgeTypeInput, KnowledgeType, KnowledgeTypeDeletePreview,
    UpdateCustomKnowledgeTypeInput,
};
use crate::services::knowledge_type_service;

fn lock_db<'a>(db: &'a State<'_, Db>) -> Result<MutexGuard<'a, Connection>, CommandError> {
    db.connection.lock().map_err(|error| CommandError {
        code: "DATABASE".to_string(),
        message: format!("database lock poisoned: {error}"),
    })
}

#[tauri::command]
pub fn list_knowledge_types(
    db: State<'_, Db>,
    project_id: String,
) -> Result<Vec<KnowledgeType>, CommandError> {
    let connection = lock_db(&db)?;
    Ok(knowledge_type_service::list_knowledge_types(
        &connection,
        &project_id,
    )?)
}

#[tauri::command]
pub fn create_custom_knowledge_type(
    db: State<'_, Db>,
    project_id: String,
    name: String,
    description: Option<String>,
    schema: Option<String>,
) -> Result<KnowledgeType, CommandError> {
    let connection = lock_db(&db)?;
    Ok(knowledge_type_service::create_custom_knowledge_type(
        &connection,
        CreateCustomKnowledgeTypeInput {
            project_id,
            name,
            description,
            schema,
        },
    )?)
}

#[tauri::command]
pub fn update_custom_knowledge_type(
    db: State<'_, Db>,
    id: String,
    name: String,
    description: String,
    schema: String,
) -> Result<KnowledgeType, CommandError> {
    let connection = lock_db(&db)?;
    Ok(knowledge_type_service::update_custom_knowledge_type(
        &connection,
        UpdateCustomKnowledgeTypeInput {
            id,
            name,
            description,
            schema,
        },
    )?)
}

#[tauri::command]
pub fn preview_delete_custom_knowledge_type(
    db: State<'_, Db>,
    id: String,
) -> Result<KnowledgeTypeDeletePreview, CommandError> {
    let connection = lock_db(&db)?;
    Ok(knowledge_type_service::preview_delete_custom_knowledge_type(
        &connection,
        &id,
    )?)
}

#[tauri::command]
pub fn delete_custom_knowledge_type(
    db: State<'_, Db>,
    id: String,
) -> Result<(), CommandError> {
    let connection = lock_db(&db)?;
    Ok(knowledge_type_service::delete_custom_knowledge_type(
        &connection,
        &id,
    )?)
}
