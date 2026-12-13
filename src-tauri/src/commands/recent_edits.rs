use tauri::State;

use crate::commands::db_lock::lock_db;
use crate::db::Db;
use crate::error::CommandError;
use crate::models::RecentlyEditedItem;
use crate::services::recent_edit_service;

#[tauri::command]
pub fn list_recently_edited(
    db: State<'_, Db>,
    limit: Option<u32>,
) -> Result<Vec<RecentlyEditedItem>, CommandError> {
    let connection = lock_db(&db)?;
    Ok(recent_edit_service::list_recently_edited(
        &connection,
        limit,
    )?)
}
