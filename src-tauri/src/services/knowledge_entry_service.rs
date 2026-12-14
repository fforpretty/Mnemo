use rusqlite::Connection;
use uuid::Uuid;

use crate::error::AppError;
use crate::models::{
    CreateKnowledgeEntryInput, KnowledgeEntry, KnowledgeEntryDeletePreview, KnowledgeEntrySummary,
    KnowledgeType, Tag, UpdateKnowledgeEntryInput,
};
use crate::repositories::{
    knowledge_entry_repository, knowledge_type_repository, relationship_repository, tag_repository,
};
use crate::services::knowledge_field_json;
use crate::services::project_guard;
use crate::time_util::utc_now_iso;

pub fn list_knowledge_entries(
    connection: &Connection,
    project_id: &str,
    type_id: Option<&str>,
    tag_id: Option<&str>,
) -> Result<Vec<KnowledgeEntrySummary>, AppError> {
    project_guard::require_existing_project(connection, project_id)?;
    if let Some(type_id) = type_id {
        resolve_usable_type(connection, project_id, type_id)?;
    }
    if let Some(tag_id) = tag_id {
        resolve_project_tag(connection, project_id, tag_id)?;
    }
    knowledge_entry_repository::list_by_project(connection, project_id, type_id, tag_id)
}

pub fn get_knowledge_entry(connection: &Connection, id: &str) -> Result<KnowledgeEntry, AppError> {
    let entry = knowledge_entry_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("knowledge entry not found: {id}")))?;
    project_guard::require_existing_project(connection, &entry.project_id)?;
    Ok(entry)
}

pub fn create_knowledge_entry(
    connection: &Connection,
    input: CreateKnowledgeEntryInput,
) -> Result<KnowledgeEntry, AppError> {
    project_guard::require_writable_project(connection, &input.project_id)?;
    resolve_usable_type(connection, &input.project_id, &input.type_id)?;

    let name = normalize_name(&input.name)?;
    let summary = input.summary.unwrap_or_default().trim().to_string();
    let content = input.content.unwrap_or_default();
    let custom_fields =
        knowledge_field_json::normalize_custom_fields(input.custom_fields.as_deref())?;
    let now = utc_now_iso();

    let entry = KnowledgeEntry {
        id: Uuid::new_v4().to_string(),
        project_id: input.project_id,
        type_id: input.type_id,
        name,
        summary,
        content,
        custom_fields,
        created_at: now.clone(),
        updated_at: now,
    };

    let tx = connection.unchecked_transaction()?;
    // Re-check type usability inside the transaction.
    resolve_usable_type(&tx, &entry.project_id, &entry.type_id)?;
    knowledge_entry_repository::insert(&tx, &entry)?;
    tx.commit()?;
    Ok(entry)
}

pub fn update_knowledge_entry(
    connection: &Connection,
    input: UpdateKnowledgeEntryInput,
) -> Result<KnowledgeEntry, AppError> {
    let existing = knowledge_entry_repository::get_by_id(connection, &input.id)?
        .ok_or_else(|| AppError::NotFound(format!("knowledge entry not found: {}", input.id)))?;
    project_guard::require_writable_project(connection, &existing.project_id)?;

    let entry = KnowledgeEntry {
        name: normalize_name(&input.name)?,
        summary: input.summary.trim().to_string(),
        content: input.content,
        custom_fields: knowledge_field_json::normalize_custom_fields(Some(&input.custom_fields))?,
        updated_at: utc_now_iso(),
        // project_id and type_id stay immutable.
        ..existing
    };

    let tx = connection.unchecked_transaction()?;
    knowledge_entry_repository::update(&tx, &entry)?;
    tx.commit()?;
    Ok(entry)
}

pub fn preview_delete_knowledge_entry(
    connection: &Connection,
    id: &str,
) -> Result<KnowledgeEntryDeletePreview, AppError> {
    let entry = knowledge_entry_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("knowledge entry not found: {id}")))?;
    project_guard::require_existing_project(connection, &entry.project_id)?;
    Ok(KnowledgeEntryDeletePreview {
        name: entry.name,
        relationship_count: relationship_repository::count_for_knowledge_entry(connection, id)?,
    })
}

pub fn delete_knowledge_entry(connection: &Connection, id: &str) -> Result<(), AppError> {
    let existing = knowledge_entry_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("knowledge entry not found: {id}")))?;
    project_guard::require_writable_project(connection, &existing.project_id)?;

    let tx = connection.unchecked_transaction()?;
    let still_there = knowledge_entry_repository::get_by_id(&tx, id)?
        .ok_or_else(|| AppError::NotFound(format!("knowledge entry not found: {id}")))?;
    project_guard::require_writable_project(&tx, &still_there.project_id)?;
    // Polymorphic relationship endpoints have no FK CASCADE; clean them in-tx.
    let _ = relationship_repository::count_for_knowledge_entry(&tx, id)?;
    relationship_repository::delete_for_knowledge_entry(&tx, id)?;
    knowledge_entry_repository::delete(&tx, id)?;
    tx.commit()?;
    Ok(())
}

pub(crate) fn resolve_usable_type(
    connection: &Connection,
    project_id: &str,
    type_id: &str,
) -> Result<KnowledgeType, AppError> {
    let knowledge_type = knowledge_type_repository::get_by_id(connection, type_id)?.ok_or_else(
        || {
            let hint = match knowledge_type_repository::list_for_project(connection, project_id) {
                Ok(types) if !types.is_empty() => {
                    let pairs: Vec<String> = types
                        .iter()
                        .take(12)
                        .map(|t| format!("{}={}", t.name, t.id))
                        .collect();
                    format!(
                        "; call list_knowledge_types — available: {}",
                        pairs.join(", ")
                    )
                }
                _ => "; call list_knowledge_types for valid type UUIDs".to_string(),
            };
            AppError::NotFound(format!("knowledge type not found: {type_id}{hint}"))
        },
    )?;

    if knowledge_type.is_builtin {
        return Ok(knowledge_type);
    }

    match knowledge_type.project_id.as_deref() {
        Some(owner) if owner == project_id => Ok(knowledge_type),
        _ => Err(AppError::Validation(
            "knowledge type does not belong to this project".to_string(),
        )),
    }
}

pub(crate) fn resolve_project_tag(
    connection: &Connection,
    project_id: &str,
    tag_id: &str,
) -> Result<Tag, AppError> {
    let tag = tag_repository::get_by_id(connection, tag_id)?
        .ok_or_else(|| AppError::NotFound(format!("tag not found: {tag_id}")))?;
    if tag.project_id != project_id {
        return Err(AppError::Validation(
            "tag does not belong to this project".to_string(),
        ));
    }
    Ok(tag)
}

fn normalize_name(name: &str) -> Result<String, AppError> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(
            "knowledge entry name is required".to_string(),
        ));
    }
    Ok(trimmed.to_string())
}
