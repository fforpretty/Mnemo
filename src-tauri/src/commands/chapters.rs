use tauri::State;

use crate::commands::db_lock::lock_db;
use crate::db::Db;
use crate::error::CommandError;
use crate::models::{
    Chapter, ChapterSummary, CreateChapterInput, DeletePreview, MoveDirection,
    SaveChapterContentInput, UpdateChapterInput,
};
use crate::services::chapter_service;

#[tauri::command]
pub fn list_chapters(
    db: State<'_, Db>,
    project_id: String,
) -> Result<Vec<ChapterSummary>, CommandError> {
    let connection = lock_db(&db)?;
    Ok(chapter_service::list_chapters(&connection, &project_id)?)
}

#[tauri::command]
pub fn get_chapter(db: State<'_, Db>, id: String) -> Result<Chapter, CommandError> {
    let connection = lock_db(&db)?;
    Ok(chapter_service::get_chapter(&connection, &id)?)
}

#[tauri::command]
pub fn create_chapter(
    db: State<'_, Db>,
    project_id: String,
    volume_id: String,
    parent_id: Option<String>,
    title: String,
) -> Result<ChapterSummary, CommandError> {
    let connection = lock_db(&db)?;
    Ok(chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id,
            volume_id,
            parent_id,
            title,
        },
    )?)
}

#[tauri::command]
pub fn update_chapter(
    db: State<'_, Db>,
    id: String,
    title: String,
    parent_id: Option<String>,
) -> Result<ChapterSummary, CommandError> {
    let connection = lock_db(&db)?;
    Ok(chapter_service::update_chapter(
        &connection,
        UpdateChapterInput {
            id,
            title,
            parent_id,
        },
    )?)
}

#[tauri::command]
pub fn save_chapter_content(
    db: State<'_, Db>,
    id: String,
    content: String,
) -> Result<Chapter, CommandError> {
    let connection = lock_db(&db)?;
    Ok(chapter_service::save_chapter_content(
        &connection,
        SaveChapterContentInput { id, content },
    )?)
}

#[tauri::command]
pub fn preview_delete_chapter(
    db: State<'_, Db>,
    id: String,
) -> Result<DeletePreview, CommandError> {
    let connection = lock_db(&db)?;
    Ok(chapter_service::preview_delete_chapter(&connection, &id)?)
}

#[tauri::command]
pub fn delete_chapter(db: State<'_, Db>, id: String) -> Result<(), CommandError> {
    let connection = lock_db(&db)?;
    Ok(chapter_service::delete_chapter(&connection, &id)?)
}

#[tauri::command]
pub fn move_chapter(
    db: State<'_, Db>,
    id: String,
    direction: MoveDirection,
) -> Result<ChapterSummary, CommandError> {
    let connection = lock_db(&db)?;
    Ok(chapter_service::move_chapter(&connection, &id, direction)?)
}

#[tauri::command]
pub fn reorder_chapter(
    db: State<'_, Db>,
    id: String,
    target_index: i64,
) -> Result<ChapterSummary, CommandError> {
    let connection = lock_db(&db)?;
    Ok(chapter_service::reorder_chapter(
        &connection,
        &id,
        target_index,
    )?)
}

#[tauri::command]
pub fn relocate_chapter(
    db: State<'_, Db>,
    id: String,
    volume_id: String,
    parent_id: Option<String>,
    target_index: i64,
) -> Result<ChapterSummary, CommandError> {
    let connection = lock_db(&db)?;
    Ok(chapter_service::relocate_chapter(
        &connection,
        &id,
        &volume_id,
        parent_id,
        target_index,
    )?)
}
