use tauri::State;

use crate::commands::db_lock::lock_db;
use crate::db::Db;
use crate::error::CommandError;
use crate::models::RelationshipSuggestionView;
use crate::services::relationship_suggest_service;

#[tauri::command]
pub fn list_entry_relationship_suggestions(
    db: State<'_, Db>,
    entry_id: String,
) -> Result<Vec<RelationshipSuggestionView>, CommandError> {
    let connection = lock_db(&db)?;
    Ok(relationship_suggest_service::list_pending_for_entry(
        &connection,
        &entry_id,
    )?)
}

#[tauri::command]
pub fn recompute_entry_relationship_suggestions(
    db: State<'_, Db>,
    entry_id: String,
) -> Result<Vec<RelationshipSuggestionView>, CommandError> {
    let connection = lock_db(&db)?;
    Ok(relationship_suggest_service::recompute_for_entry(
        &connection,
        &entry_id,
    )?)
}

#[tauri::command]
pub fn list_chapter_relationship_suggestions(
    db: State<'_, Db>,
    chapter_id: String,
) -> Result<Vec<RelationshipSuggestionView>, CommandError> {
    let connection = lock_db(&db)?;
    Ok(relationship_suggest_service::list_pending_for_chapter(
        &connection,
        &chapter_id,
    )?)
}

#[tauri::command]
pub fn recompute_chapter_relationship_suggestions(
    db: State<'_, Db>,
    chapter_id: String,
) -> Result<Vec<RelationshipSuggestionView>, CommandError> {
    let connection = lock_db(&db)?;
    Ok(relationship_suggest_service::recompute_for_chapter(
        &connection,
        &chapter_id,
    )?)
}

#[tauri::command]
pub fn accept_relationship_suggestion(
    db: State<'_, Db>,
    id: String,
) -> Result<(), CommandError> {
    let connection = lock_db(&db)?;
    Ok(relationship_suggest_service::accept_suggestion(
        &connection,
        &id,
    )?)
}

#[tauri::command]
pub fn dismiss_relationship_suggestion(
    db: State<'_, Db>,
    id: String,
) -> Result<(), CommandError> {
    let connection = lock_db(&db)?;
    Ok(relationship_suggest_service::dismiss_suggestion(
        &connection,
        &id,
    )?)
}
