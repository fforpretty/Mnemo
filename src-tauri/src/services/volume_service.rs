use rusqlite::Connection;
use uuid::Uuid;

use crate::error::AppError;
use crate::models::{CreateVolumeInput, DeletePreview, MoveDirection, UpdateVolumeInput, Volume};
use crate::repositories::{relationship_repository, volume_repository};
use crate::services::project_guard;
use crate::time_util::utc_now_iso;

pub fn list_volumes(connection: &Connection, project_id: &str) -> Result<Vec<Volume>, AppError> {
    project_guard::require_existing_project(connection, project_id)?;
    volume_repository::list_by_project(connection, project_id)
}

pub fn get_volume(connection: &Connection, id: &str) -> Result<Volume, AppError> {
    let volume = volume_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("volume not found: {id}")))?;
    project_guard::require_existing_project(connection, &volume.project_id)?;
    Ok(volume)
}

pub fn create_volume(
    connection: &Connection,
    input: CreateVolumeInput,
) -> Result<Volume, AppError> {
    project_guard::require_writable_project(connection, &input.project_id)?;
    let title = normalize_title(&input.title)?;
    let description = input.description.unwrap_or_default().trim().to_string();
    let now = utc_now_iso();

    let tx = connection.unchecked_transaction()?;
    let sort_order = volume_repository::next_sort_order(&tx, &input.project_id)?;
    let volume = Volume {
        id: Uuid::new_v4().to_string(),
        project_id: input.project_id,
        title,
        description,
        sort_order,
        created_at: now.clone(),
        updated_at: now,
    };
    volume_repository::insert(&tx, &volume)?;
    tx.commit()?;
    Ok(volume)
}

pub fn update_volume(
    connection: &Connection,
    input: UpdateVolumeInput,
) -> Result<Volume, AppError> {
    let existing = volume_repository::get_by_id(connection, &input.id)?
        .ok_or_else(|| AppError::NotFound(format!("volume not found: {}", input.id)))?;
    project_guard::require_writable_project(connection, &existing.project_id)?;

    let volume = Volume {
        title: normalize_title(&input.title)?,
        description: input.description.trim().to_string(),
        updated_at: utc_now_iso(),
        ..existing
    };

    let tx = connection.unchecked_transaction()?;
    volume_repository::update(&tx, &volume)?;
    tx.commit()?;
    Ok(volume)
}

pub fn preview_delete_volume(connection: &Connection, id: &str) -> Result<DeletePreview, AppError> {
    let volume = volume_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("volume not found: {id}")))?;
    project_guard::require_existing_project(connection, &volume.project_id)?;
    Ok(DeletePreview {
        chapter_count: volume_repository::count_chapters(connection, id)?,
        relationship_count: relationship_repository::count_for_volume_chapters(
            connection,
            &volume.project_id,
            id,
        )?,
    })
}

pub fn delete_volume(connection: &Connection, id: &str) -> Result<(), AppError> {
    let volume = volume_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("volume not found: {id}")))?;
    project_guard::require_writable_project(connection, &volume.project_id)?;

    let tx = connection.unchecked_transaction()?;
    // Re-validate inside the transaction before cascading delete.
    let still_there = volume_repository::get_by_id(&tx, id)?
        .ok_or_else(|| AppError::NotFound(format!("volume not found: {id}")))?;
    project_guard::require_writable_project(&tx, &still_there.project_id)?;
    // Polymorphic relationship endpoints have no FK CASCADE; clean volume chapter links in-tx.
    relationship_repository::delete_for_volume_chapters(&tx, &still_there.project_id, id)?;
    volume_repository::delete(&tx, id)?;
    tx.commit()?;
    Ok(())
}

pub fn move_volume(
    connection: &Connection,
    id: &str,
    direction: MoveDirection,
) -> Result<Volume, AppError> {
    let volume = volume_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("volume not found: {id}")))?;
    project_guard::require_writable_project(connection, &volume.project_id)?;

    let tx = connection.unchecked_transaction()?;
    let siblings = volume_repository::list_by_project(&tx, &volume.project_id)?;
    let Some(index) = siblings.iter().position(|item| item.id == id) else {
        return Err(AppError::NotFound(format!("volume not found: {id}")));
    };

    let swap_with = match direction {
        MoveDirection::Up if index > 0 => Some(index - 1),
        MoveDirection::Down if index + 1 < siblings.len() => Some(index + 1),
        _ => None,
    };

    if let Some(other_index) = swap_with {
        let now = utc_now_iso();
        let left = &siblings[index];
        let right = &siblings[other_index];
        volume_repository::set_sort_order(&tx, &left.id, right.sort_order, &now)?;
        volume_repository::set_sort_order(&tx, &right.id, left.sort_order, &now)?;
    }

    tx.commit()?;
    volume_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("volume not found: {id}")))
}

/// Move a volume among project volumes to `target_index` (0-based, clamped).
pub fn reorder_volume(
    connection: &Connection,
    id: &str,
    target_index: i64,
) -> Result<Volume, AppError> {
    let volume = volume_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("volume not found: {id}")))?;
    project_guard::require_writable_project(connection, &volume.project_id)?;

    let tx = connection.unchecked_transaction()?;
    let mut siblings = volume_repository::list_by_project(&tx, &volume.project_id)?;
    let Some(from) = siblings.iter().position(|item| item.id == id) else {
        return Err(AppError::NotFound(format!("volume not found: {id}")));
    };
    if siblings.is_empty() {
        return Err(AppError::NotFound(format!("volume not found: {id}")));
    }
    let max = siblings.len() - 1;
    let to = target_index.clamp(0, max as i64) as usize;
    if from != to {
        let row = siblings.remove(from);
        siblings.insert(to, row);
        let now = utc_now_iso();
        for (index, sibling) in siblings.iter().enumerate() {
            volume_repository::set_sort_order(&tx, &sibling.id, index as i64, &now)?;
        }
    }

    tx.commit()?;
    volume_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("volume not found: {id}")))
}

fn normalize_title(title: &str) -> Result<String, AppError> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("volume title is required".to_string()));
    }
    Ok(trimmed.to_string())
}
