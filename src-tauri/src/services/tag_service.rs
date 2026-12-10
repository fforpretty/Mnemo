use rusqlite::Connection;
use uuid::Uuid;

use crate::error::AppError;
use crate::models::{CreateTagInput, KnowledgeEntry, RenameTagInput, Tag, TagDeletePreview};
use crate::repositories::{knowledge_entry_repository, knowledge_entry_tag_repository, tag_repository};
use crate::services::project_guard;
use crate::time_util::utc_now_iso;

pub fn list_tags(connection: &Connection, project_id: &str) -> Result<Vec<Tag>, AppError> {
    project_guard::require_existing_project(connection, project_id)?;
    tag_repository::list_by_project(connection, project_id)
}

pub fn create_tag(connection: &Connection, input: CreateTagInput) -> Result<Tag, AppError> {
    project_guard::require_writable_project(connection, &input.project_id)?;
    let name = normalize_name(&input.name)?;

    let tag = Tag {
        id: Uuid::new_v4().to_string(),
        project_id: input.project_id,
        name,
        created_at: utc_now_iso(),
    };

    let tx = connection.unchecked_transaction()?;
    tag_repository::insert(&tx, &tag).map_err(map_unique_name_error)?;
    tx.commit()?;
    Ok(tag)
}

pub fn rename_tag(connection: &Connection, input: RenameTagInput) -> Result<Tag, AppError> {
    let existing = tag_repository::get_by_id(connection, &input.id)?
        .ok_or_else(|| AppError::NotFound(format!("tag not found: {}", input.id)))?;
    project_guard::require_writable_project(connection, &existing.project_id)?;

    let name = normalize_name(&input.name)?;
    let tag = Tag {
        name,
        // project_id and identity stay immutable.
        ..existing
    };

    let tx = connection.unchecked_transaction()?;
    tag_repository::update_name(&tx, &tag.id, &tag.name).map_err(map_unique_name_error)?;
    tx.commit()?;
    Ok(tag)
}

pub fn preview_delete_tag(
    connection: &Connection,
    id: &str,
) -> Result<TagDeletePreview, AppError> {
    let existing = tag_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("tag not found: {id}")))?;
    project_guard::require_existing_project(connection, &existing.project_id)?;
    Ok(TagDeletePreview {
        name: existing.name,
        entry_count: tag_repository::count_entries_for_tag(connection, id)?,
    })
}

pub fn delete_tag(connection: &Connection, id: &str) -> Result<(), AppError> {
    let existing = tag_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("tag not found: {id}")))?;
    project_guard::require_writable_project(connection, &existing.project_id)?;

    let tx = connection.unchecked_transaction()?;
    let still_there = tag_repository::get_by_id(&tx, id)?
        .ok_or_else(|| AppError::NotFound(format!("tag not found: {id}")))?;
    project_guard::require_writable_project(&tx, &still_there.project_id)?;
    tag_repository::delete(&tx, id)?;
    tx.commit()?;
    Ok(())
}

pub fn list_entry_tags(connection: &Connection, entry_id: &str) -> Result<Vec<Tag>, AppError> {
    let entry = require_entry(connection, entry_id)?;
    project_guard::require_existing_project(connection, &entry.project_id)?;
    knowledge_entry_tag_repository::list_tags_for_entry(connection, entry_id)
}

pub fn attach_tag_to_entry(
    connection: &Connection,
    entry_id: &str,
    tag_id: &str,
) -> Result<(), AppError> {
    let (entry, _tag) = require_same_project_pair(connection, entry_id, tag_id)?;
    project_guard::require_writable_project(connection, &entry.project_id)?;

    let tx = connection.unchecked_transaction()?;
    let (entry, tag) = require_same_project_pair(&tx, entry_id, tag_id)?;
    project_guard::require_writable_project(&tx, &entry.project_id)?;

    if !knowledge_entry_tag_repository::link_exists(&tx, &entry.id, &tag.id)? {
        knowledge_entry_tag_repository::insert_link(
            &tx,
            &entry.id,
            &tag.id,
            &entry.project_id,
            &utc_now_iso(),
        )?;
    }
    tx.commit()?;
    Ok(())
}

pub fn detach_tag_from_entry(
    connection: &Connection,
    entry_id: &str,
    tag_id: &str,
) -> Result<(), AppError> {
    let (entry, _tag) = require_same_project_pair(connection, entry_id, tag_id)?;
    project_guard::require_writable_project(connection, &entry.project_id)?;

    let tx = connection.unchecked_transaction()?;
    let (entry, tag) = require_same_project_pair(&tx, entry_id, tag_id)?;
    project_guard::require_writable_project(&tx, &entry.project_id)?;
    knowledge_entry_tag_repository::delete_link(&tx, &entry.id, &tag.id)?;
    tx.commit()?;
    Ok(())
}

fn require_entry(connection: &Connection, entry_id: &str) -> Result<KnowledgeEntry, AppError> {
    knowledge_entry_repository::get_by_id(connection, entry_id)?
        .ok_or_else(|| AppError::NotFound(format!("knowledge entry not found: {entry_id}")))
}

fn require_tag(connection: &Connection, tag_id: &str) -> Result<Tag, AppError> {
    tag_repository::get_by_id(connection, tag_id)?
        .ok_or_else(|| AppError::NotFound(format!("tag not found: {tag_id}")))
}

fn require_same_project_pair(
    connection: &Connection,
    entry_id: &str,
    tag_id: &str,
) -> Result<(KnowledgeEntry, Tag), AppError> {
    let entry = require_entry(connection, entry_id)?;
    let tag = require_tag(connection, tag_id)?;
    if entry.project_id != tag.project_id {
        return Err(AppError::Validation(
            "tag and knowledge entry must belong to the same project".to_string(),
        ));
    }
    Ok((entry, tag))
}

fn normalize_name(name: &str) -> Result<String, AppError> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("tag name is required".to_string()));
    }
    Ok(trimmed.to_string())
}

fn map_unique_name_error(error: AppError) -> AppError {
    match error {
        AppError::Database(message)
            if message.contains("idx_tags_project_name")
                || message.contains("UNIQUE constraint failed") =>
        {
            AppError::Validation("a tag with this name already exists in the project".to_string())
        }
        other => other,
    }
}
