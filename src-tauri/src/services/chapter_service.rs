use rusqlite::Connection;
use uuid::Uuid;

use crate::error::AppError;
use crate::models::{
    Chapter, ChapterStatus, ChapterSummary, CreateChapterInput, DeletePreview, MoveDirection,
    SaveChapterContentInput, UpdateChapterInput,
};
use crate::repositories::{chapter_repository, relationship_repository, volume_repository};
use crate::services::project_guard;
use crate::time_util::utc_now_iso;

pub fn list_chapters(
    connection: &Connection,
    project_id: &str,
) -> Result<Vec<ChapterSummary>, AppError> {
    project_guard::require_existing_project(connection, project_id)?;
    chapter_repository::list_summaries_by_project(connection, project_id)
}

pub fn get_chapter(connection: &Connection, id: &str) -> Result<Chapter, AppError> {
    let chapter = chapter_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("chapter not found: {id}")))?;
    project_guard::require_existing_project(connection, &chapter.project_id)?;
    Ok(chapter)
}

pub fn create_chapter(
    connection: &Connection,
    input: CreateChapterInput,
) -> Result<ChapterSummary, AppError> {
    project_guard::require_writable_project(connection, &input.project_id)?;
    let title = normalize_title(&input.title)?;
    let parent_id = normalize_parent_id(input.parent_id);

    let tx = connection.unchecked_transaction()?;
    let volume = volume_repository::get_by_id(&tx, &input.volume_id)?
        .ok_or_else(|| AppError::NotFound(format!("volume not found: {}", input.volume_id)))?;
    if volume.project_id != input.project_id {
        return Err(AppError::Validation(
            "volume does not belong to the given project".to_string(),
        ));
    }

    if let Some(ref parent) = parent_id {
        validate_parent(&tx, parent, &input.project_id, &input.volume_id, None)?;
    }

    let now = utc_now_iso();
    let sort_order =
        chapter_repository::next_sort_order(&tx, &input.volume_id, parent_id.as_deref())?;
    let chapter = Chapter {
        id: Uuid::new_v4().to_string(),
        project_id: input.project_id,
        volume_id: input.volume_id,
        parent_id,
        title,
        content: String::new(),
        sort_order,
        status: ChapterStatus::Draft,
        word_count: 0,
        created_at: now.clone(),
        updated_at: now,
    };
    chapter_repository::insert(&tx, &chapter)?;
    tx.commit()?;
    Ok(ChapterSummary::from(chapter))
}

pub fn update_chapter(
    connection: &Connection,
    input: UpdateChapterInput,
) -> Result<ChapterSummary, AppError> {
    let existing = chapter_repository::get_by_id(connection, &input.id)?
        .ok_or_else(|| AppError::NotFound(format!("chapter not found: {}", input.id)))?;
    project_guard::require_writable_project(connection, &existing.project_id)?;

    let title = normalize_title(&input.title)?;
    let parent_id = normalize_parent_id(input.parent_id);

    let tx = connection.unchecked_transaction()?;
    if let Some(ref parent) = parent_id {
        validate_parent(
            &tx,
            parent,
            &existing.project_id,
            &existing.volume_id,
            Some(&existing.id),
        )?;
    }

    let chapter = Chapter {
        title,
        parent_id,
        updated_at: utc_now_iso(),
        ..existing
    };
    chapter_repository::update_title_and_parent(&tx, &chapter)?;
    tx.commit()?;
    Ok(ChapterSummary::from(chapter))
}

pub fn save_chapter_content(
    connection: &Connection,
    input: SaveChapterContentInput,
) -> Result<Chapter, AppError> {
    let existing = chapter_repository::get_by_id(connection, &input.id)?
        .ok_or_else(|| AppError::NotFound(format!("chapter not found: {}", input.id)))?;
    project_guard::require_writable_project(connection, &existing.project_id)?;

    let updated_at = utc_now_iso();
    let tx = connection.unchecked_transaction()?;
    chapter_repository::update_content(&tx, &input.id, &input.content, &updated_at)?;
    tx.commit()?;

    chapter_repository::get_by_id(connection, &input.id)?
        .ok_or_else(|| AppError::NotFound(format!("chapter not found: {}", input.id)))
}

pub fn preview_delete_chapter(
    connection: &Connection,
    id: &str,
) -> Result<DeletePreview, AppError> {
    let chapter = chapter_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("chapter not found: {id}")))?;
    project_guard::require_existing_project(connection, &chapter.project_id)?;
    Ok(DeletePreview {
        chapter_count: chapter_repository::count_subtree(connection, id)?,
        relationship_count: relationship_repository::count_for_chapter_subtree(
            connection,
            &chapter.project_id,
            id,
        )?,
    })
}

pub fn delete_chapter(connection: &Connection, id: &str) -> Result<(), AppError> {
    let chapter = chapter_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("chapter not found: {id}")))?;
    project_guard::require_writable_project(connection, &chapter.project_id)?;

    let tx = connection.unchecked_transaction()?;
    let still_there = chapter_repository::get_by_id(&tx, id)?
        .ok_or_else(|| AppError::NotFound(format!("chapter not found: {id}")))?;
    project_guard::require_writable_project(&tx, &still_there.project_id)?;
    // Polymorphic relationship endpoints have no FK CASCADE; clean subtree links in-tx.
    relationship_repository::delete_for_chapter_subtree(&tx, &still_there.project_id, id)?;
    chapter_repository::delete(&tx, id)?;
    tx.commit()?;
    Ok(())
}

pub fn move_chapter(
    connection: &Connection,
    id: &str,
    direction: MoveDirection,
) -> Result<ChapterSummary, AppError> {
    let chapter = chapter_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("chapter not found: {id}")))?;
    project_guard::require_writable_project(connection, &chapter.project_id)?;

    let tx = connection.unchecked_transaction()?;
    let siblings = chapter_repository::list_sibling_sort_rows(
        &tx,
        &chapter.volume_id,
        chapter.parent_id.as_deref(),
    )?;
    let Some(index) = siblings.iter().position(|item| item.id == id) else {
        return Err(AppError::NotFound(format!("chapter not found: {id}")));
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
        chapter_repository::set_sort_order(&tx, &left.id, right.sort_order, &now)?;
        chapter_repository::set_sort_order(&tx, &right.id, left.sort_order, &now)?;
    }

    tx.commit()?;
    let chapter = chapter_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("chapter not found: {id}")))?;
    Ok(ChapterSummary::from(chapter))
}

/// Move a chapter among its siblings to `target_index` (0-based, clamped).
pub fn reorder_chapter(
    connection: &Connection,
    id: &str,
    target_index: i64,
) -> Result<ChapterSummary, AppError> {
    let chapter = chapter_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("chapter not found: {id}")))?;
    project_guard::require_writable_project(connection, &chapter.project_id)?;

    let tx = connection.unchecked_transaction()?;
    let mut siblings = chapter_repository::list_sibling_sort_rows(
        &tx,
        &chapter.volume_id,
        chapter.parent_id.as_deref(),
    )?;
    let Some(from) = siblings.iter().position(|item| item.id == id) else {
        return Err(AppError::NotFound(format!("chapter not found: {id}")));
    };
    if siblings.is_empty() {
        return Err(AppError::NotFound(format!("chapter not found: {id}")));
    }
    let max = siblings.len() - 1;
    let to = target_index.clamp(0, max as i64) as usize;
    if from != to {
        let row = siblings.remove(from);
        siblings.insert(to, row);
        let now = utc_now_iso();
        for (index, sibling) in siblings.iter().enumerate() {
            chapter_repository::set_sort_order(&tx, &sibling.id, index as i64, &now)?;
        }
    }

    tx.commit()?;
    let chapter = chapter_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("chapter not found: {id}")))?;
    Ok(ChapterSummary::from(chapter))
}

/// Move a chapter (and its subtree) into another volume / parent group at `target_index`.
///
/// Same volume + same parent delegates to [`reorder_chapter`].
pub fn relocate_chapter(
    connection: &Connection,
    id: &str,
    target_volume_id: &str,
    target_parent_id: Option<String>,
    target_index: i64,
) -> Result<ChapterSummary, AppError> {
    let chapter = chapter_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("chapter not found: {id}")))?;
    project_guard::require_writable_project(connection, &chapter.project_id)?;

    let target_parent_id = normalize_parent_id(target_parent_id);
    let same_group = chapter.volume_id == target_volume_id
        && chapter.parent_id.as_deref() == target_parent_id.as_deref();
    if same_group {
        return reorder_chapter(connection, id, target_index);
    }

    let volume = volume_repository::get_by_id(connection, target_volume_id)?
        .ok_or_else(|| AppError::NotFound(format!("volume not found: {target_volume_id}")))?;
    if volume.project_id != chapter.project_id {
        return Err(AppError::Validation(
            "volume does not belong to the same project".to_string(),
        ));
    }

    let tx = connection.unchecked_transaction()?;
    if let Some(ref parent) = target_parent_id {
        validate_parent(
            &tx,
            parent,
            &chapter.project_id,
            target_volume_id,
            Some(&chapter.id),
        )?;
    }

    let now = utc_now_iso();
    let old_siblings = chapter_repository::list_sibling_sort_rows(
        &tx,
        &chapter.volume_id,
        chapter.parent_id.as_deref(),
    )?;
    let mut old_remaining = Vec::with_capacity(old_siblings.len().saturating_sub(1));
    for sibling in old_siblings {
        if sibling.id != id {
            old_remaining.push(sibling);
        }
    }
    for (index, sibling) in old_remaining.iter().enumerate() {
        chapter_repository::set_sort_order(&tx, &sibling.id, index as i64, &now)?;
    }

    if chapter.volume_id != target_volume_id {
        chapter_repository::set_volume_for_subtree(&tx, id, target_volume_id, &now)?;
    }
    chapter_repository::set_parent(&tx, id, target_parent_id.as_deref(), &now)?;

    let mut new_siblings =
        chapter_repository::list_sibling_sort_rows(&tx, target_volume_id, target_parent_id.as_deref())?;
    let Some(from) = new_siblings.iter().position(|item| item.id == id) else {
        return Err(AppError::NotFound(format!("chapter not found: {id}")));
    };
    let row = new_siblings.remove(from);
    let to = (target_index.clamp(0, new_siblings.len() as i64)) as usize;
    new_siblings.insert(to, row);
    for (index, sibling) in new_siblings.iter().enumerate() {
        chapter_repository::set_sort_order(&tx, &sibling.id, index as i64, &now)?;
    }

    tx.commit()?;
    let chapter = chapter_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("chapter not found: {id}")))?;
    Ok(ChapterSummary::from(chapter))
}

fn validate_parent(
    connection: &Connection,
    parent_id: &str,
    project_id: &str,
    volume_id: &str,
    current_id: Option<&str>,
) -> Result<(), AppError> {
    if let Some(current) = current_id {
        if parent_id == current {
            return Err(AppError::Validation(
                "chapter cannot be its own parent".to_string(),
            ));
        }
        if chapter_repository::is_descendant(connection, current, parent_id)? {
            return Err(AppError::Validation(
                "chapter cannot use a descendant as its parent".to_string(),
            ));
        }
    }

    let parent = chapter_repository::get_by_id(connection, parent_id)?
        .ok_or_else(|| AppError::NotFound(format!("parent chapter not found: {parent_id}")))?;
    if parent.project_id != project_id || parent.volume_id != volume_id {
        return Err(AppError::Validation(
            "parent chapter must belong to the same project and volume".to_string(),
        ));
    }
    Ok(())
}

fn normalize_title(title: &str) -> Result<String, AppError> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(
            "chapter title is required".to_string(),
        ));
    }
    Ok(trimmed.to_string())
}

fn normalize_parent_id(parent_id: Option<String>) -> Option<String> {
    parent_id.and_then(|value| {
        let trimmed = value.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    })
}
