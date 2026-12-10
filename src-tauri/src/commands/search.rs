use tauri::State;

use crate::commands::db_lock::lock_db;
use crate::db::Db;
use crate::error::CommandError;
use crate::models::SearchHit;
use crate::services::search_service;

#[tauri::command]
pub fn search_project(
    db: State<'_, Db>,
    project_id: String,
    query: String,
    type_id: Option<String>,
    tag_id: Option<String>,
) -> Result<Vec<SearchHit>, CommandError> {
    let connection = lock_db(&db)?;
    Ok(search_service::search_project(
        &connection,
        &project_id,
        &query,
        type_id.as_deref(),
        tag_id.as_deref(),
    )?)
}
