//! WRITE / DANGER / protected-content preparation + execution (ADR-030/031).
//!
//! Prepares a [`Proposal`] (preconditions + preview + human summary) without
//! mutating, and executes an accepted Proposal **through existing Services only**
//! after re-reading preconditions (TOCTOU guard) and read-back verification.

use rusqlite::Connection;
use serde_json::{json, Value};

use crate::ai::tool::types::{error_codes, ToolCall, ToolError, ToolDeclaration};
use crate::error::AppError;
use crate::models::{
    Chapter, CreateChapterEntryRelationshipInput, CreateChapterInput,
    CreateCustomKnowledgeTypeInput, CreateEntryRelationshipInput, CreateKnowledgeEntryInput,
    CreateProjectInput, CreateTagInput, CreateVolumeInput, KnowledgeEntry, ProjectStatus,
    RenameTagInput, SaveChapterContentInput, UpdateChapterInput, UpdateKnowledgeEntryInput,
    ENTITY_TYPE_CHAPTER, ENTITY_TYPE_KNOWLEDGE_ENTRY,
};
use crate::services::{
    chapter_service, import_service, import_staging, knowledge_entry_service,
    knowledge_type_service, project_service, relationship_service, tag_service, volume_service,
};
use super::proposal::{args_hash, now_ms, sha256_hex, Preconditions, Proposal, ProposalStatus};
use super::protected::diff_content;

/// Result of executing an accepted Proposal (never panics).
#[derive(Debug, Clone)]
pub struct MutationExecution {
    pub status: ProposalStatus,
    pub payload: Value,
    pub message: String,
}

impl MutationExecution {
    fn executed(payload: Value, message: impl Into<String>) -> Self {
        Self {
            status: ProposalStatus::Executed,
            payload,
            message: message.into(),
        }
    }

    fn conflict(message: impl Into<String>) -> Self {
        let message = message.into();
        Self {
            status: ProposalStatus::Conflict,
            payload: json!({ "ok": false, "code": "PROPOSAL_CONFLICT", "message": message }),
            message,
        }
    }

    fn failed(code: &str, message: impl Into<String>) -> Self {
        let message = message.into();
        Self {
            status: ProposalStatus::Failed,
            payload: json!({ "ok": false, "code": code, "message": message }),
            message,
        }
    }
}

fn map_app_err(err: AppError) -> (&'static str, String) {
    match &err {
        AppError::NotFound(msg) => ("NOT_FOUND", msg.clone()),
        AppError::Validation(msg) => (error_codes::INVALID_ARGUMENTS, msg.clone()),
        AppError::Unavailable(_) => ("DATABASE_UNAVAILABLE", err.to_string()),
        other => ("MUTATION_FAILED", other.to_string()),
    }
}

fn opt_str_arg<'a>(call: &'a ToolCall, key: &str) -> Option<&'a str> {
    call.arguments
        .get(key)
        .and_then(|v| v.as_str())
        .map(str::trim)
}

fn req_str_arg<'a>(call: &'a ToolCall, key: &str) -> Result<&'a str, ToolError> {
    opt_str_arg(call, key)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            ToolError::new(
                &call.call_id,
                error_codes::INVALID_ARGUMENTS,
                format!("{key} is required"),
            )
        })
}

fn project_id_arg(call: &ToolCall) -> Result<String, ToolError> {
    Ok(req_str_arg(call, "project_id")?.to_string())
}

/// Content fingerprint for a knowledge entry (detects same-second edits that
/// `updated_at` (second resolution) would miss).
fn entry_fingerprint(entry: &KnowledgeEntry) -> String {
    let mut buf = String::new();
    buf.push_str(&entry.name);
    buf.push('\u{0}');
    buf.push_str(&entry.summary);
    buf.push('\u{0}');
    buf.push_str(&entry.content);
    buf.push('\u{0}');
    buf.push_str(&entry.custom_fields);
    sha256_hex(&buf)
}

/// Content fingerprint for a chapter (title + body).
fn chapter_fingerprint(chapter: &Chapter) -> String {
    let mut buf = String::new();
    buf.push_str(&chapter.title);
    buf.push('\u{0}');
    buf.push_str(&chapter.content);
    sha256_hex(&buf)
}

/// Build a Proposal for a mutating tool call. Does not mutate anything.
pub fn prepare_proposal(
    connection: &Connection,
    decl: &ToolDeclaration,
    call: &ToolCall,
    task_id: &str,
) -> Result<Proposal, ToolError> {
    if decl.id.as_str() == "create_project" {
        return prepare_create_project_proposal(call, task_id);
    }

    let project_id = project_id_arg(call)?;

    let (human_summary, preview, preconditions) = match decl.id.as_str() {
        "create_tag" => {
            let name = req_str_arg(call, "name")?;
            (
                format!("Create tag \"{name}\""),
                Some(json!({ "action": "create_tag", "name": name })),
                Preconditions {
                    entity_kind: Some("tag".into()),
                    project_id: Some(project_id.clone()),
                    ..Default::default()
                },
            )
        }
        "rename_tag" => {
            let tag_id = req_str_arg(call, "tag_id")?;
            let name = req_str_arg(call, "name")?;
            let tag = find_tag(connection, &project_id, tag_id, &call.call_id)?;
            (
                format!("Rename tag \"{}\" → \"{name}\"", tag.name),
                Some(json!({ "action": "rename_tag", "tag_id": tag_id, "from": tag.name, "to": name })),
                Preconditions {
                    entity_kind: Some("tag".into()),
                    entity_id: Some(tag_id.to_string()),
                    project_id: Some(project_id.clone()),
                    ..Default::default()
                },
            )
        }
        "attach_tag_to_entry" | "detach_tag_from_entry" => {
            let entry_id = req_str_arg(call, "entry_id")?;
            let tag_id = req_str_arg(call, "tag_id")?;
            let entry = knowledge_entry_service::get_knowledge_entry(connection, entry_id)
                .map_err(|e| map_prepare_err(&call.call_id, e))?;
            if entry.project_id != project_id {
                return Err(entity_mismatch(&call.call_id, "knowledge entry"));
            }
            let tag = find_tag(connection, &project_id, tag_id, &call.call_id)?;
            let verb = if decl.id.as_str() == "attach_tag_to_entry" {
                "Attach"
            } else {
                "Detach"
            };
            (
                format!("{verb} tag \"{}\" on entry \"{}\"", tag.name, entry.name),
                Some(json!({
                    "action": decl.id.as_str(),
                    "entry_id": entry_id,
                    "entry_name": entry.name,
                    "tag_id": tag_id,
                    "tag_name": tag.name,
                })),
                Preconditions {
                    entity_kind: Some("knowledge_entry".into()),
                    entity_id: Some(entry_id.to_string()),
                    project_id: Some(project_id.clone()),
                    expected_updated_at: Some(entry.updated_at),
                    ..Default::default()
                },
            )
        }
        "update_knowledge_entry" => {
            let entry_id = req_str_arg(call, "entry_id")?;
            let entry = knowledge_entry_service::get_knowledge_entry(connection, entry_id)
                .map_err(|e| map_prepare_err(&call.call_id, e))?;
            if entry.project_id != project_id {
                return Err(entity_mismatch(&call.call_id, "knowledge entry"));
            }
            let new_name = opt_str_arg(call, "name").unwrap_or(&entry.name).to_string();
            let new_summary = opt_str_arg(call, "summary")
                .map(str::to_string)
                .unwrap_or_else(|| entry.summary.clone());
            let content_chars = entry.content.chars().count();
            let fingerprint = entry_fingerprint(&entry);
            (
                format!("Update knowledge entry \"{}\"", entry.name),
                Some(json!({
                    "action": "update_knowledge_entry",
                    "entry_id": entry_id,
                    "before": {
                        "name": entry.name.clone(),
                        "summary": entry.summary.clone(),
                        "content": entry.content.clone(),
                        "custom_fields": entry.custom_fields.clone(),
                    },
                    "name": { "before": entry.name.clone(), "after": new_name },
                    "summary": { "before": entry.summary.clone(), "after": new_summary },
                    "content_chars": { "before": content_chars },
                })),
                Preconditions {
                    entity_kind: Some("knowledge_entry".into()),
                    entity_id: Some(entry_id.to_string()),
                    project_id: Some(project_id.clone()),
                    expected_updated_at: Some(entry.updated_at.clone()),
                    expected_content_hash: Some(fingerprint),
                },
            )
        }
        "create_knowledge_type" => {
            let name = req_str_arg(call, "name")?;
            let description = opt_str_arg(call, "description").unwrap_or("");
            (
                format!("Create knowledge type \"{name}\""),
                Some(json!({
                    "action": "create_knowledge_type",
                    "name": name,
                    "description": description,
                })),
                Preconditions {
                    entity_kind: Some("knowledge_type".into()),
                    project_id: Some(project_id.clone()),
                    ..Default::default()
                },
            )
        }
        "create_knowledge_entry" => {
            let type_id = req_str_arg(call, "type_id")?;
            let name = req_str_arg(call, "name")?;
            knowledge_entry_service::resolve_usable_type(connection, &project_id, type_id)
                .map_err(|e| map_prepare_err(&call.call_id, e))?;
            (
                format!("Create knowledge entry \"{name}\""),
                Some(json!({ "action": "create_knowledge_entry", "type_id": type_id, "name": name })),
                Preconditions {
                    entity_kind: Some("knowledge_entry".into()),
                    project_id: Some(project_id.clone()),
                    ..Default::default()
                },
            )
        }
        "create_chapter" => {
            let volume_id = req_str_arg(call, "volume_id")?;
            let title = req_str_arg(call, "title")?;
            let content = opt_str_arg(call, "content").unwrap_or("");
            if content.chars().count() > crate::models::IMPORT_CREATE_CHAPTER_CONTENT_MAX {
                return Err(ToolError::new(
                    &call.call_id,
                    error_codes::INVALID_ARGUMENTS,
                    format!(
                        "content exceeds {} characters; stage a large draft and use apply_staged_import",
                        crate::models::IMPORT_CREATE_CHAPTER_CONTENT_MAX
                    ),
                ));
            }
            let volume = crate::repositories::volume_repository::get_by_id(connection, volume_id)
                .map_err(|e| map_prepare_err(&call.call_id, e))?
                .ok_or_else(|| {
                    ToolError::new(
                        &call.call_id,
                        "NOT_FOUND",
                        format!("volume not found: {volume_id}"),
                    )
                })?;
            if volume.project_id != project_id {
                return Err(entity_mismatch(&call.call_id, "volume"));
            }
            (
                format!(
                    "Create chapter \"{title}\" in volume \"{}\" ({} chars)",
                    volume.title,
                    content.chars().count()
                ),
                Some(json!({
                    "action": "create_chapter",
                    "volume_id": volume_id,
                    "volume_title": volume.title,
                    "title": title,
                    "content_chars": content.chars().count(),
                    "parent_id": opt_str_arg(call, "parent_id"),
                })),
                Preconditions {
                    entity_kind: Some("chapter".into()),
                    project_id: Some(project_id.clone()),
                    ..Default::default()
                },
            )
        }
        "apply_staged_import" => {
            let staged_import_id = req_str_arg(call, "staged_import_id")?;
            let volume_id = req_str_arg(call, "volume_id")?;
            let mode = match call
                .arguments
                .get("mode")
                .and_then(|v| v.as_str())
                .unwrap_or("single")
            {
                "split_md_headings" => crate::models::ImportSplitMode::SplitMdHeadings,
                _ => crate::models::ImportSplitMode::Single,
            };
            let volume = crate::repositories::volume_repository::get_by_id(connection, volume_id)
                .map_err(|e| map_prepare_err(&call.call_id, e))?
                .ok_or_else(|| {
                    ToolError::new(
                        &call.call_id,
                        "NOT_FOUND",
                        format!("volume not found: {volume_id}"),
                    )
                })?;
            if volume.project_id != project_id {
                return Err(entity_mismatch(&call.call_id, "volume"));
            }
            let summary = crate::services::import_service::summary_for_agent(
                crate::services::import_staging::global().as_ref(),
                staged_import_id,
                mode,
            )
            .map_err(|e| map_prepare_err(&call.call_id, e))?;
            let chapter_count = summary
                .get("chapter_count")
                .and_then(|v| v.as_u64())
                .unwrap_or(0);
            let label = summary
                .get("source_label")
                .and_then(|v| v.as_str())
                .unwrap_or("import");
            (
                format!(
                    "Import \"{label}\" into volume \"{}\" as {chapter_count} chapter(s)",
                    volume.title
                ),
                Some(json!({
                    "action": "apply_staged_import",
                    "staged_import_id": staged_import_id,
                    "volume_id": volume_id,
                    "volume_title": volume.title,
                    "mode": mode,
                    "summary": summary,
                    "title_overrides": call.arguments.get("title_overrides"),
                })),
                Preconditions {
                    entity_kind: Some("import".into()),
                    entity_id: Some(staged_import_id.to_string()),
                    project_id: Some(project_id.clone()),
                    ..Default::default()
                },
            )
        }
        "rename_chapter" => {
            let chapter_id = req_str_arg(call, "chapter_id")?;
            let title = req_str_arg(call, "title")?;
            let chapter = chapter_service::get_chapter(connection, chapter_id)
                .map_err(|e| map_prepare_err(&call.call_id, e))?;
            if chapter.project_id != project_id {
                return Err(entity_mismatch(&call.call_id, "chapter"));
            }
            (
                format!("Rename chapter \"{}\" → \"{title}\"", chapter.title),
                Some(json!({
                    "action": "rename_chapter",
                    "chapter_id": chapter_id,
                    "from": chapter.title,
                    "to": title,
                    "parent_id": chapter.parent_id,
                })),
                Preconditions {
                    entity_kind: Some("chapter".into()),
                    entity_id: Some(chapter_id.to_string()),
                    project_id: Some(project_id.clone()),
                    expected_updated_at: Some(chapter.updated_at),
                    ..Default::default()
                },
            )
        }
        "edit_chapter_content" => {
            let chapter_id = req_str_arg(call, "chapter_id")?;
            let after = call
                .arguments
                .get("after")
                .and_then(|v| v.as_str())
                .ok_or_else(|| {
                    ToolError::new(&call.call_id, error_codes::INVALID_ARGUMENTS, "after is required")
                })?;
            let chapter = chapter_service::get_chapter(connection, chapter_id)
                .map_err(|e| map_prepare_err(&call.call_id, e))?;
            if chapter.project_id != project_id {
                return Err(entity_mismatch(&call.call_id, "chapter"));
            }
            let before = chapter.content.clone();
            let content_hash = sha256_hex(&before);
            let diff = diff_content(&before, after);
            (
                format!(
                    "Edit chapter \"{}\" body ({} → {} chars)",
                    chapter.title,
                    before.chars().count(),
                    after.chars().count()
                ),
                Some(json!({
                    "action": "edit_chapter_content",
                    "chapter_id": chapter_id,
                    "title": chapter.title,
                    "before": before,
                    "after": after,
                    "content_hash": content_hash,
                    "updated_at": chapter.updated_at,
                    "diff": diff,
                    "unchanged": before == after,
                    "note": opt_str_arg(call, "note"),
                })),
                Preconditions {
                    entity_kind: Some("chapter".into()),
                    entity_id: Some(chapter_id.to_string()),
                    project_id: Some(project_id.clone()),
                    expected_updated_at: Some(chapter.updated_at),
                    expected_content_hash: Some(content_hash),
                },
            )
        }
        "delete_tag" => {
            let tag_id = req_str_arg(call, "tag_id")?;
            let tag = find_tag(connection, &project_id, tag_id, &call.call_id)?;
            let preview = tag_service::preview_delete_tag(connection, tag_id)
                .map_err(|e| map_prepare_err(&call.call_id, e))?;
            (
                format!(
                    "Delete tag \"{}\" (used by {} entries)",
                    tag.name, preview.entry_count
                ),
                Some(json!({
                    "action": "delete_tag",
                    "tag_id": tag_id,
                    "name": tag.name,
                    "entry_count": preview.entry_count,
                })),
                Preconditions {
                    entity_kind: Some("tag".into()),
                    entity_id: Some(tag_id.to_string()),
                    project_id: Some(project_id.clone()),
                    ..Default::default()
                },
            )
        }
        "delete_knowledge_entry" => {
            let entry_id = req_str_arg(call, "entry_id")?;
            let entry = knowledge_entry_service::get_knowledge_entry(connection, entry_id)
                .map_err(|e| map_prepare_err(&call.call_id, e))?;
            if entry.project_id != project_id {
                return Err(entity_mismatch(&call.call_id, "knowledge entry"));
            }
            let preview = knowledge_entry_service::preview_delete_knowledge_entry(connection, entry_id)
                .map_err(|e| map_prepare_err(&call.call_id, e))?;
            (
                format!(
                    "Permanently delete knowledge entry \"{}\" ({} relationships)",
                    entry.name, preview.relationship_count
                ),
                Some(json!({
                    "action": "delete_knowledge_entry",
                    "entry_id": entry_id,
                    "name": entry.name,
                    "relationship_count": preview.relationship_count,
                })),
                Preconditions {
                    entity_kind: Some("knowledge_entry".into()),
                    entity_id: Some(entry_id.to_string()),
                    project_id: Some(project_id.clone()),
                    expected_updated_at: Some(entry.updated_at.clone()),
                    expected_content_hash: Some(entry_fingerprint(&entry)),
                },
            )
        }
        "delete_chapter" => {
            let chapter_id = req_str_arg(call, "chapter_id")?;
            let chapter = chapter_service::get_chapter(connection, chapter_id)
                .map_err(|e| map_prepare_err(&call.call_id, e))?;
            if chapter.project_id != project_id {
                return Err(entity_mismatch(&call.call_id, "chapter"));
            }
            let preview = chapter_service::preview_delete_chapter(connection, chapter_id)
                .map_err(|e| map_prepare_err(&call.call_id, e))?;
            (
                format!(
                    "Permanently delete chapter \"{}\" ({} chapters, {} relationships)",
                    chapter.title, preview.chapter_count, preview.relationship_count
                ),
                Some(json!({
                    "action": "delete_chapter",
                    "chapter_id": chapter_id,
                    "title": chapter.title,
                    "chapter_count": preview.chapter_count,
                    "relationship_count": preview.relationship_count,
                })),
                Preconditions {
                    entity_kind: Some("chapter".into()),
                    entity_id: Some(chapter_id.to_string()),
                    project_id: Some(project_id.clone()),
                    expected_updated_at: Some(chapter.updated_at.clone()),
                    expected_content_hash: Some(chapter_fingerprint(&chapter)),
                },
            )
        }
        "delete_project" => {
            let project = project_service::get_project(connection, &project_id)
                .map_err(|e| map_prepare_err(&call.call_id, e))?;
            (
                format!(
                    "PERMANENTLY delete project \"{}\" and all its chapters and knowledge. This cannot be undone.",
                    project.name
                ),
                Some(json!({
                    "action": "delete_project",
                    "project_id": project_id,
                    "name": project.name,
                    "irreversible": true,
                })),
                Preconditions {
                    entity_kind: Some("project".into()),
                    entity_id: Some(project_id.clone()),
                    project_id: Some(project_id.clone()),
                    expected_updated_at: Some(project.updated_at),
                    ..Default::default()
                },
            )
        }
        "create_relationship" => {
            let source_type = req_str_arg(call, "source_type")?;
            let source_id = req_str_arg(call, "source_id")?;
            let target_type = req_str_arg(call, "target_type")?;
            let target_id = req_str_arg(call, "target_id")?;
            let relationship_type = req_str_arg(call, "relationship_type")?;
            let description = opt_str_arg(call, "description").unwrap_or("");
            validate_relationship_pair(source_type, target_type).map_err(|msg| {
                ToolError::new(&call.call_id, error_codes::INVALID_ARGUMENTS, msg)
            })?;
            ensure_endpoint_in_project(connection, &project_id, source_type, source_id, &call.call_id)?;
            ensure_endpoint_in_project(connection, &project_id, target_type, target_id, &call.call_id)?;
            (
                format!(
                    "Create relationship {source_type}:{source_id} —{relationship_type}→ {target_type}:{target_id}"
                ),
                Some(json!({
                    "action": "create_relationship",
                    "source_type": source_type,
                    "source_id": source_id,
                    "target_type": target_type,
                    "target_id": target_id,
                    "relationship_type": relationship_type,
                    "description": description,
                })),
                Preconditions {
                    entity_kind: Some("relationship".into()),
                    project_id: Some(project_id.clone()),
                    ..Default::default()
                },
            )
        }
        "delete_relationship" => {
            let relationship_id = req_str_arg(call, "relationship_id")?;
            let existing = relationship_service::get_relationship(connection, relationship_id)
                .map_err(|e| map_prepare_err(&call.call_id, e))?;
            if existing.project_id != project_id {
                return Err(entity_mismatch(&call.call_id, "relationship"));
            }
            (
                format!(
                    "Delete relationship {} ({} —{}→ {})",
                    existing.id,
                    existing.source_type,
                    existing.relationship_type,
                    existing.target_type
                ),
                Some(json!({
                    "action": "delete_relationship",
                    "relationship_id": relationship_id,
                    "source_type": existing.source_type,
                    "source_id": existing.source_id,
                    "target_type": existing.target_type,
                    "target_id": existing.target_id,
                    "relationship_type": existing.relationship_type,
                    "description": existing.description,
                })),
                Preconditions {
                    entity_kind: Some("relationship".into()),
                    entity_id: Some(relationship_id.to_string()),
                    project_id: Some(project_id.clone()),
                    ..Default::default()
                },
            )
        }
        other => {
            return Err(ToolError::new(
                &call.call_id,
                error_codes::UNKNOWN_TOOL,
                format!("no proposal builder for '{other}'"),
            ))
        }
    };

    Ok(Proposal {
        proposal_id: uuid::Uuid::new_v4().to_string(),
        task_id: task_id.to_string(),
        call_id: call.call_id.clone(),
        tool_id: decl.id.as_str().to_string(),
        risk_tier: decl.risk_tier,
        args_hash: args_hash(&call.arguments),
        arguments: call.arguments.clone(),
        project_id: Some(project_id),
        human_summary,
        preview,
        preconditions,
        status: ProposalStatus::Pending,
        created_at_ms: now_ms(),
        ticket: None,
    })
}

fn prepare_create_project_proposal(call: &ToolCall, task_id: &str) -> Result<Proposal, ToolError> {
    let name = req_str_arg(call, "name")?;
    let description = opt_str_arg(call, "description").unwrap_or("").to_string();
    let volume_title = opt_str_arg(call, "volume_title").map(str::to_string);
    let chapter_title = opt_str_arg(call, "chapter_title").map(str::to_string);
    let chapter_content = opt_str_arg(call, "chapter_content").map(str::to_string);
    let staged_import_id = opt_str_arg(call, "staged_import_id").map(str::to_string);
    let import_mode = opt_str_arg(call, "import_mode")
        .unwrap_or("single")
        .to_string();
    if import_mode != "single" && import_mode != "split_md_headings" {
        return Err(ToolError::new(
            &call.call_id,
            error_codes::INVALID_ARGUMENTS,
            "import_mode must be single or split_md_headings",
        ));
    }

    let mut staged_chars: Option<usize> = None;
    if let Some(ref staged_id) = staged_import_id {
        match import_service::summary_for_agent(
            import_staging::global().as_ref(),
            staged_id,
            if import_mode == "split_md_headings" {
                crate::models::ImportSplitMode::SplitMdHeadings
            } else {
                crate::models::ImportSplitMode::Single
            },
        ) {
            Ok(summary) => {
                staged_chars = summary
                    .get("char_count")
                    .and_then(|v| v.as_u64())
                    .map(|n| n as usize);
            }
            Err(err) => return Err(map_prepare_err(&call.call_id, err)),
        }
    }

    // Volume when any seed field is set; chapter only when title or body is set
    // (volume_title alone must not invent an empty "Chapter 1").
    let seed_import = staged_import_id.is_some();
    let seed_volume = volume_title.is_some()
        || chapter_title.is_some()
        || chapter_content.is_some()
        || seed_import;
    let seed_chapter = !seed_import && (chapter_title.is_some() || chapter_content.is_some());

    let resolved_volume = volume_title
        .clone()
        .unwrap_or_else(|| "Volume 1".to_string());
    let resolved_chapter = chapter_title
        .clone()
        .unwrap_or_else(|| "Chapter 1".to_string());
    let resolved_content = chapter_content.clone().unwrap_or_default();

    let human_summary = if seed_import {
        format!(
            "Create project \"{name}\" with volume \"{resolved_volume}\" and import (~{} chars)",
            staged_chars.unwrap_or(0)
        )
    } else if seed_chapter {
        format!(
            "Create project \"{name}\" with volume \"{resolved_volume}\" and chapter \"{resolved_chapter}\" ({} chars)",
            resolved_content.chars().count()
        )
    } else if seed_volume {
        format!("Create project \"{name}\" with volume \"{resolved_volume}\"")
    } else {
        format!("Create project \"{name}\"")
    };

    Ok(Proposal {
        proposal_id: uuid::Uuid::new_v4().to_string(),
        task_id: task_id.to_string(),
        call_id: call.call_id.clone(),
        tool_id: "create_project".to_string(),
        risk_tier: crate::ai::tool::types::RiskTier::Write,
        args_hash: args_hash(&call.arguments),
        arguments: call.arguments.clone(),
        project_id: None,
        human_summary,
        preview: Some(json!({
            "action": "create_project",
            "name": name,
            "description": description,
            "seed": seed_volume,
            "seed_chapter": seed_chapter,
            "seed_import": seed_import,
            "staged_import_id": staged_import_id,
            "import_mode": import_mode,
            "volume_title": if seed_volume { Value::String(resolved_volume) } else { Value::Null },
            "chapter_title": if seed_chapter || (seed_import && chapter_title.is_some()) {
                Value::String(resolved_chapter)
            } else {
                Value::Null
            },
            "chapter_content_chars": if seed_chapter {
                Value::from(resolved_content.chars().count() as u64)
            } else if let Some(n) = staged_chars {
                Value::from(n as u64)
            } else {
                Value::Null
            },
        })),
        preconditions: Preconditions {
            entity_kind: Some("project".into()),
            ..Default::default()
        },
        status: ProposalStatus::Pending,
        created_at_ms: now_ms(),
        ticket: None,
    })
}

fn map_prepare_err(call_id: &str, err: AppError) -> ToolError {
    let (code, message) = map_app_err(err);
    ToolError::new(call_id, code, message)
}

fn entity_mismatch(call_id: &str, kind: &str) -> ToolError {
    ToolError::new(
        call_id,
        "PROJECT_ENTITY_MISMATCH",
        format!("{kind} does not belong to the requested project"),
    )
}

fn find_tag(
    connection: &Connection,
    project_id: &str,
    tag_id: &str,
    call_id: &str,
) -> Result<crate::models::Tag, ToolError> {
    tag_service::list_tags(connection, project_id)
        .map_err(|e| map_prepare_err(call_id, e))?
        .into_iter()
        .find(|t| t.id == tag_id)
        .ok_or_else(|| {
            ToolError::new(call_id, "NOT_FOUND", format!("tag not found in project: {tag_id}"))
        })
}

/// Execute an accepted Proposal. Re-reads preconditions, mutates via Services,
/// then read-back verifies. Never panics.
pub fn execute_mutating_tool(connection: &Connection, proposal: &Proposal) -> MutationExecution {
    let project_id = proposal
        .arguments
        .get("project_id")
        .and_then(|v| v.as_str())
        .unwrap_or_default()
        .to_string();

    match proposal.tool_id.as_str() {
        "create_project" => execute_create_project(connection, proposal),
        "create_chapter" => execute_create_chapter(connection, proposal),
        "apply_staged_import" => execute_apply_staged_import(connection, proposal),
        "create_tag" => {
            let name = proposal.arguments.get("name").and_then(|v| v.as_str()).unwrap_or("");
            match tag_service::create_tag(
                connection,
                CreateTagInput { project_id, name: name.to_string() },
            ) {
                Ok(tag) => MutationExecution::executed(
                    json!({ "ok": true, "tag": { "id": tag.id, "name": tag.name } }),
                    format!("Created tag \"{}\"", tag.name),
                ),
                Err(err) => failed_from(err),
            }
        }
        "rename_tag" => {
            let id = str_arg(&proposal.arguments, "tag_id");
            let name = str_arg(&proposal.arguments, "name");
            match tag_service::rename_tag(
                connection,
                RenameTagInput { id, name },
            ) {
                Ok(tag) => MutationExecution::executed(
                    json!({ "ok": true, "tag": { "id": tag.id, "name": tag.name } }),
                    format!("Renamed tag to \"{}\"", tag.name),
                ),
                Err(err) => failed_from(err),
            }
        }
        "attach_tag_to_entry" => {
            let entry_id = str_arg(&proposal.arguments, "entry_id");
            let tag_id = str_arg(&proposal.arguments, "tag_id");
            match tag_service::attach_tag_to_entry(connection, &entry_id, &tag_id) {
                Ok(()) => MutationExecution::executed(
                    json!({ "ok": true, "entry_id": entry_id, "tag_id": tag_id }),
                    "Attached tag to entry",
                ),
                Err(err) => failed_from(err),
            }
        }
        "detach_tag_from_entry" => {
            let entry_id = str_arg(&proposal.arguments, "entry_id");
            let tag_id = str_arg(&proposal.arguments, "tag_id");
            match tag_service::detach_tag_from_entry(connection, &entry_id, &tag_id) {
                Ok(()) => MutationExecution::executed(
                    json!({ "ok": true, "entry_id": entry_id, "tag_id": tag_id }),
                    "Detached tag from entry",
                ),
                Err(err) => failed_from(err),
            }
        }
        "update_knowledge_entry" => {
            let entry_id = str_arg(&proposal.arguments, "entry_id");
            let existing = match knowledge_entry_service::get_knowledge_entry(connection, &entry_id)
            {
                Ok(entry) => entry,
                Err(err) => return failed_from(err),
            };
            if existing.project_id != project_id {
                return MutationExecution::failed("PROJECT_ENTITY_MISMATCH", "entry not in project");
            }
            if let Some(expected) = &proposal.preconditions.expected_updated_at {
                if &existing.updated_at != expected {
                    return MutationExecution::conflict(
                        "knowledge entry changed since the proposal was created",
                    );
                }
            }
            if let Some(expected_hash) = &proposal.preconditions.expected_content_hash {
                if &entry_fingerprint(&existing) != expected_hash {
                    return MutationExecution::conflict(
                        "knowledge entry changed since the proposal was created",
                    );
                }
            }
            let name = opt_str(&proposal.arguments, "name").unwrap_or_else(|| existing.name.clone());
            let summary =
                opt_str(&proposal.arguments, "summary").unwrap_or_else(|| existing.summary.clone());
            let content =
                opt_str(&proposal.arguments, "content").unwrap_or_else(|| existing.content.clone());
            let custom_fields = opt_str(&proposal.arguments, "custom_fields")
                .unwrap_or_else(|| existing.custom_fields.clone());
            match knowledge_entry_service::update_knowledge_entry(
                connection,
                UpdateKnowledgeEntryInput { id: entry_id.clone(), name, summary, content, custom_fields },
            ) {
                Ok(entry) => MutationExecution::executed(
                    json!({
                        "ok": true,
                        "project_id": project_id,
                        "entry_id": entry.id,
                        "name": entry.name,
                        "updated_at": entry.updated_at,
                    }),
                    format!("Updated knowledge entry \"{}\"", entry.name),
                ),
                Err(err) => failed_from(err),
            }
        }
        "create_knowledge_type" => {
            let name = str_arg(&proposal.arguments, "name");
            let description = opt_str(&proposal.arguments, "description");
            match knowledge_type_service::create_custom_knowledge_type(
                connection,
                CreateCustomKnowledgeTypeInput {
                    project_id,
                    name,
                    description,
                    schema: None,
                },
            ) {
                Ok(knowledge_type) => MutationExecution::executed(
                    json!({
                        "ok": true,
                        "type_id": knowledge_type.id,
                        "name": knowledge_type.name,
                        "description": knowledge_type.description,
                        "is_builtin": knowledge_type.is_builtin,
                    }),
                    format!("Created knowledge type \"{}\"", knowledge_type.name),
                ),
                Err(err) => failed_from(err),
            }
        }
        "create_knowledge_entry" => {
            let type_id = str_arg(&proposal.arguments, "type_id");
            let name = str_arg(&proposal.arguments, "name");
            let summary = opt_str(&proposal.arguments, "summary");
            let content = opt_str(&proposal.arguments, "content");
            match knowledge_entry_service::create_knowledge_entry(
                connection,
                CreateKnowledgeEntryInput {
                    project_id: project_id.clone(),
                    type_id,
                    name,
                    summary,
                    content,
                    custom_fields: None,
                },
            ) {
                Ok(entry) => MutationExecution::executed(
                    json!({
                        "ok": true,
                        "project_id": project_id,
                        "entry_id": entry.id,
                        "name": entry.name,
                    }),
                    format!("Created knowledge entry \"{}\"", entry.name),
                ),
                Err(err) => failed_from(err),
            }
        }
        "create_relationship" => execute_create_relationship(connection, proposal, &project_id),
        "delete_relationship" => {
            let relationship_id = str_arg(&proposal.arguments, "relationship_id");
            match relationship_service::get_relationship(connection, &relationship_id) {
                Ok(existing) if existing.project_id != project_id => {
                    return MutationExecution::failed(
                        "PROJECT_ENTITY_MISMATCH",
                        "relationship not in project",
                    );
                }
                Ok(_) => {}
                Err(err) => return failed_from(err),
            }
            match relationship_service::delete_relationship(connection, &relationship_id) {
                Ok(()) => MutationExecution::executed(
                    json!({ "ok": true, "relationship_id": relationship_id }),
                    "Relationship deleted",
                ),
                Err(err) => failed_from(err),
            }
        }
        "rename_chapter" => {
            let chapter_id = str_arg(&proposal.arguments, "chapter_id");
            let title = str_arg(&proposal.arguments, "title");
            let current = match chapter_service::get_chapter(connection, &chapter_id) {
                Ok(chapter) => chapter,
                Err(err) => return failed_from(err),
            };
            if current.project_id != project_id {
                return MutationExecution::failed("PROJECT_ENTITY_MISMATCH", "chapter not in project");
            }
            if let Some(expected) = &proposal.preconditions.expected_updated_at {
                if &current.updated_at != expected {
                    return MutationExecution::conflict(
                        "chapter changed since the proposal was created; not renaming",
                    );
                }
            }
            match chapter_service::update_chapter(
                connection,
                UpdateChapterInput {
                    id: chapter_id,
                    title,
                    parent_id: current.parent_id.clone(),
                },
            ) {
                Ok(updated) => MutationExecution::executed(
                    json!({
                        "ok": true,
                        "project_id": project_id,
                        "chapter_id": updated.id,
                        "title": updated.title,
                    }),
                    format!("Renamed chapter to \"{}\"", updated.title),
                ),
                Err(err) => failed_from(err),
            }
        }
        "edit_chapter_content" => {
            let chapter_id = str_arg(&proposal.arguments, "chapter_id");
            let after = proposal
                .arguments
                .get("after")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let current = match chapter_service::get_chapter(connection, &chapter_id) {
                Ok(chapter) => chapter,
                Err(err) => return failed_from(err),
            };
            if current.project_id != project_id {
                return MutationExecution::failed("PROJECT_ENTITY_MISMATCH", "chapter not in project");
            }
            let current_hash = sha256_hex(&current.content);
            if let Some(expected_hash) = &proposal.preconditions.expected_content_hash {
                if &current_hash != expected_hash {
                    return MutationExecution::conflict(
                        "chapter body changed since the proposal was created; not overwriting newer edits",
                    );
                }
            }
            if let Some(expected) = &proposal.preconditions.expected_updated_at {
                if &current.updated_at != expected {
                    return MutationExecution::conflict(
                        "chapter was modified since the proposal was created; not overwriting newer edits",
                    );
                }
            }
            match chapter_service::save_chapter_content(
                connection,
                SaveChapterContentInput { id: chapter_id.clone(), content: after.clone() },
            ) {
                Ok(saved) => {
                    // Read-back verify: stored content must match the proposed After.
                    if sha256_hex(&saved.content) != sha256_hex(&after) {
                        return MutationExecution::failed(
                            "READBACK_MISMATCH",
                            "chapter body read-back did not match the proposed content",
                        );
                    }
                    MutationExecution::executed(
                        json!({
                            "ok": true,
                            "project_id": project_id,
                            "chapter_id": saved.id,
                            "updated_at": saved.updated_at,
                            "content_chars": saved.content.chars().count(),
                        }),
                        "Chapter body updated",
                    )
                }
                Err(err) => failed_from(err),
            }
        }
        "delete_tag" => {
            let id = str_arg(&proposal.arguments, "tag_id");
            match tag_service::delete_tag(connection, &id) {
                Ok(()) => MutationExecution::executed(
                    json!({ "ok": true, "tag_id": id }),
                    "Tag deleted",
                ),
                Err(err) => failed_from(err),
            }
        }
        "delete_knowledge_entry" => {
            let id = str_arg(&proposal.arguments, "entry_id");
            if proposal.preconditions.expected_updated_at.is_some()
                || proposal.preconditions.expected_content_hash.is_some()
            {
                match knowledge_entry_service::get_knowledge_entry(connection, &id) {
                    Ok(entry) => {
                        if let Some(expected) = &proposal.preconditions.expected_updated_at {
                            if &entry.updated_at != expected {
                                return MutationExecution::conflict(
                                    "knowledge entry changed since the proposal was created",
                                );
                            }
                        }
                        if let Some(expected_hash) = &proposal.preconditions.expected_content_hash {
                            if &entry_fingerprint(&entry) != expected_hash {
                                return MutationExecution::conflict(
                                    "knowledge entry changed since the proposal was created",
                                );
                            }
                        }
                    }
                    Err(err) => return failed_from(err),
                }
            }
            match knowledge_entry_service::delete_knowledge_entry(connection, &id) {
                Ok(()) => MutationExecution::executed(
                    json!({ "ok": true, "entry_id": id }),
                    "Knowledge entry deleted",
                ),
                Err(err) => failed_from(err),
            }
        }
        "delete_chapter" => {
            let id = str_arg(&proposal.arguments, "chapter_id");
            if proposal.preconditions.expected_updated_at.is_some()
                || proposal.preconditions.expected_content_hash.is_some()
            {
                match chapter_service::get_chapter(connection, &id) {
                    Ok(chapter) => {
                        if let Some(expected) = &proposal.preconditions.expected_updated_at {
                            if &chapter.updated_at != expected {
                                return MutationExecution::conflict(
                                    "chapter changed since the proposal was created",
                                );
                            }
                        }
                        if let Some(expected_hash) = &proposal.preconditions.expected_content_hash {
                            if &chapter_fingerprint(&chapter) != expected_hash {
                                return MutationExecution::conflict(
                                    "chapter changed since the proposal was created",
                                );
                            }
                        }
                    }
                    Err(err) => return failed_from(err),
                }
            }
            match chapter_service::delete_chapter(connection, &id) {
                Ok(()) => MutationExecution::executed(
                    json!({ "ok": true, "project_id": project_id, "chapter_id": id }),
                    "Chapter deleted",
                ),
                Err(err) => failed_from(err),
            }
        }
        "delete_project" => {
            if let Some(expected) = &proposal.preconditions.expected_updated_at {
                match project_service::get_project(connection, &project_id) {
                    Ok(project) if &project.updated_at == expected => {}
                    Ok(_) => {
                        return MutationExecution::conflict(
                            "project changed since the proposal was created",
                        )
                    }
                    Err(err) => return failed_from(err),
                }
            }
            match project_service::delete_project(connection, &project_id) {
                Ok(()) => MutationExecution::executed(
                    json!({ "ok": true, "project_id": project_id }),
                    "Project deleted",
                ),
                Err(err) => failed_from(err),
            }
        }
        other => MutationExecution::failed(
            "UNKNOWN_TOOL",
            format!("no mutating executor for '{other}'"),
        ),
    }
}

fn execute_create_chapter(connection: &Connection, proposal: &Proposal) -> MutationExecution {
    let project_id = str_arg(&proposal.arguments, "project_id");
    let volume_id = str_arg(&proposal.arguments, "volume_id");
    let title = str_arg(&proposal.arguments, "title");
    let content = proposal
        .arguments
        .get("content")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let parent_id = proposal
        .arguments
        .get("parent_id")
        .and_then(|v| v.as_str())
        .map(str::to_string);
    let summary = match chapter_service::create_chapter(
        connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id,
            parent_id,
            title: title.clone(),
        },
    ) {
        Ok(s) => s,
        Err(err) => return failed_from(err),
    };
    if !content.is_empty() {
        if let Err(err) = chapter_service::save_chapter_content(
            connection,
            SaveChapterContentInput {
                id: summary.id.clone(),
                content,
            },
        ) {
            return failed_from(err);
        }
    }
    MutationExecution::executed(
        json!({
            "ok": true,
            "project_id": project_id,
            "chapter_id": summary.id,
            "title": summary.title,
            "volume_id": summary.volume_id,
        }),
        format!("Created chapter \"{}\"", summary.title),
    )
}

fn execute_apply_staged_import(
    connection: &Connection,
    proposal: &Proposal,
) -> MutationExecution {
    let project_id = str_arg(&proposal.arguments, "project_id");
    let volume_id = str_arg(&proposal.arguments, "volume_id");
    let staged_import_id = str_arg(&proposal.arguments, "staged_import_id");
    let mode = match proposal
        .arguments
        .get("mode")
        .and_then(|v| v.as_str())
        .unwrap_or("single")
    {
        "split_md_headings" => crate::models::ImportSplitMode::SplitMdHeadings,
        _ => crate::models::ImportSplitMode::Single,
    };
    let overrides: Option<Vec<String>> = proposal
        .arguments
        .get("title_overrides")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|x| x.as_str().map(str::to_string))
                .collect()
        });
    match crate::services::import_service::apply_import(
        connection,
        crate::services::import_staging::global().as_ref(),
        &staged_import_id,
        &project_id,
        &volume_id,
        mode,
        overrides.as_deref(),
    ) {
        Ok(result) => MutationExecution::executed(
            json!({
                "ok": true,
                "project_id": project_id,
                "chapter_ids": result.chapter_ids,
                "titles": result.titles,
            }),
            format!("Imported {} chapter(s)", result.chapter_ids.len()),
        ),
        Err(err) => failed_from(err),
    }
}

fn validate_relationship_pair(source_type: &str, target_type: &str) -> Result<(), String> {
    let ok = matches!(
        (source_type, target_type),
        (ENTITY_TYPE_KNOWLEDGE_ENTRY, ENTITY_TYPE_KNOWLEDGE_ENTRY)
            | (ENTITY_TYPE_CHAPTER, ENTITY_TYPE_KNOWLEDGE_ENTRY)
            | (ENTITY_TYPE_KNOWLEDGE_ENTRY, ENTITY_TYPE_CHAPTER)
    );
    if ok {
        Ok(())
    } else {
        Err(
            "relationship endpoints must be knowledge_entry↔knowledge_entry or chapter↔knowledge_entry"
                .into(),
        )
    }
}

fn ensure_endpoint_in_project(
    connection: &Connection,
    project_id: &str,
    entity_type: &str,
    entity_id: &str,
    call_id: &str,
) -> Result<(), ToolError> {
    match entity_type {
        ENTITY_TYPE_CHAPTER => {
            let chapter = chapter_service::get_chapter(connection, entity_id)
                .map_err(|e| map_prepare_err(call_id, e))?;
            if chapter.project_id != project_id {
                return Err(entity_mismatch(call_id, "chapter"));
            }
        }
        ENTITY_TYPE_KNOWLEDGE_ENTRY => {
            let entry = knowledge_entry_service::get_knowledge_entry(connection, entity_id)
                .map_err(|e| map_prepare_err(call_id, e))?;
            if entry.project_id != project_id {
                return Err(entity_mismatch(call_id, "knowledge entry"));
            }
        }
        other => {
            return Err(ToolError::new(
                call_id,
                error_codes::INVALID_ARGUMENTS,
                format!("unsupported relationship endpoint type: {other}"),
            ));
        }
    }
    Ok(())
}

fn execute_create_relationship(
    connection: &Connection,
    proposal: &Proposal,
    project_id: &str,
) -> MutationExecution {
    let source_type = str_arg(&proposal.arguments, "source_type");
    let source_id = str_arg(&proposal.arguments, "source_id");
    let target_type = str_arg(&proposal.arguments, "target_type");
    let target_id = str_arg(&proposal.arguments, "target_id");
    let relationship_type = str_arg(&proposal.arguments, "relationship_type");
    let description = opt_str(&proposal.arguments, "description");

    if let Err(msg) = validate_relationship_pair(&source_type, &target_type) {
        return MutationExecution::failed(error_codes::INVALID_ARGUMENTS, msg);
    }

    let result = if source_type == ENTITY_TYPE_KNOWLEDGE_ENTRY
        && target_type == ENTITY_TYPE_KNOWLEDGE_ENTRY
    {
        relationship_service::create_entry_relationship(
            connection,
            CreateEntryRelationshipInput {
                source_entry_id: source_id,
                target_entry_id: target_id,
                relationship_type: relationship_type.clone(),
                description,
            },
        )
        .map(|view| {
            (
                view.id,
                format!(
                    "Created relationship \"{}\" between knowledge entries",
                    view.relationship_type
                ),
            )
        })
    } else {
        let (chapter_id, entry_id, chapter_is_source) = if source_type == ENTITY_TYPE_CHAPTER {
            (source_id, target_id, true)
        } else {
            (target_id, source_id, false)
        };
        relationship_service::create_chapter_entry_relationship(
            connection,
            CreateChapterEntryRelationshipInput {
                chapter_id,
                entry_id,
                chapter_is_source,
                relationship_type: relationship_type.clone(),
                description,
            },
        )
        .map(|view| {
            (
                view.id,
                format!(
                    "Created relationship \"{}\" between chapter and knowledge entry",
                    view.relationship_type
                ),
            )
        })
    };

    match result {
        Ok((id, message)) => MutationExecution::executed(
            json!({
                "ok": true,
                "relationship_id": id,
                "project_id": project_id,
                "relationship_type": relationship_type,
            }),
            message,
        ),
        Err(err) => failed_from(err),
    }
}

fn execute_create_project(connection: &Connection, proposal: &Proposal) -> MutationExecution {
    let name = str_arg(&proposal.arguments, "name");
    let description = opt_str(&proposal.arguments, "description");
    let volume_title = opt_str(&proposal.arguments, "volume_title");
    let chapter_title = opt_str(&proposal.arguments, "chapter_title");
    let chapter_content = opt_str(&proposal.arguments, "chapter_content");
    let staged_import_id = opt_str(&proposal.arguments, "staged_import_id");
    let import_mode = proposal
        .arguments
        .get("import_mode")
        .and_then(|v| v.as_str())
        .unwrap_or("single");
    let seed_import = staged_import_id.is_some();
    let seed_volume = volume_title.is_some()
        || chapter_title.is_some()
        || chapter_content.is_some()
        || seed_import;
    let seed_chapter = !seed_import && (chapter_title.is_some() || chapter_content.is_some());

    let project = match project_service::create_project(
        connection,
        CreateProjectInput {
            name,
            description,
            status: Some(ProjectStatus::Active),
        },
    ) {
        Ok(project) => project,
        Err(err) => return failed_from(err),
    };

    if !seed_volume {
        return MutationExecution::executed(
            json!({
                "ok": true,
                "project": {
                    "id": project.id,
                    "name": project.name,
                    "description": project.description,
                },
                "seeded": false,
                "seed_chapter": false,
                "seed_import": false,
            }),
            format!("Created project \"{}\"", project.name),
        );
    }

    let volume_title = volume_title.unwrap_or_else(|| "Volume 1".to_string());

    let volume = match volume_service::create_volume(
        connection,
        CreateVolumeInput {
            project_id: project.id.clone(),
            title: volume_title,
            description: None,
        },
    ) {
        Ok(volume) => volume,
        Err(err) => {
            let _ = project_service::delete_project(connection, &project.id);
            return failed_from(err);
        }
    };

    if seed_import {
        let staged_import_id = staged_import_id.expect("seed_import");
        let mode = match import_mode {
            "split_md_headings" => crate::models::ImportSplitMode::SplitMdHeadings,
            _ => crate::models::ImportSplitMode::Single,
        };
        let overrides = chapter_title
            .as_ref()
            .filter(|_| mode == crate::models::ImportSplitMode::Single)
            .map(|title| vec![title.clone()]);
        return match import_service::apply_import(
            connection,
            import_staging::global().as_ref(),
            &staged_import_id,
            &project.id,
            &volume.id,
            mode,
            overrides.as_deref(),
        ) {
            Ok(result) => MutationExecution::executed(
                json!({
                    "ok": true,
                    "project": {
                        "id": project.id,
                        "name": project.name,
                        "description": project.description,
                    },
                    "seeded": true,
                    "seed_chapter": true,
                    "seed_import": true,
                    "volume": { "id": volume.id, "title": volume.title },
                    "chapter_ids": result.chapter_ids,
                    "titles": result.titles,
                }),
                format!(
                    "Created project \"{}\" with {} imported chapter(s)",
                    project.name,
                    result.chapter_ids.len()
                ),
            ),
            Err(err) => {
                let _ = project_service::delete_project(connection, &project.id);
                failed_from(err)
            }
        };
    }

    if !seed_chapter {
        return MutationExecution::executed(
            json!({
                "ok": true,
                "project": {
                    "id": project.id,
                    "name": project.name,
                    "description": project.description,
                },
                "seeded": true,
                "seed_chapter": false,
                "seed_import": false,
                "volume": {
                    "id": volume.id,
                    "title": volume.title,
                },
            }),
            format!(
                "Created project \"{}\" with volume \"{}\"",
                project.name, volume.title
            ),
        );
    }

    let chapter_title = chapter_title.unwrap_or_else(|| "Chapter 1".to_string());
    let chapter_content = chapter_content.unwrap_or_default();

    let chapter = match chapter_service::create_chapter(
        connection,
        CreateChapterInput {
            project_id: project.id.clone(),
            volume_id: volume.id.clone(),
            parent_id: None,
            title: chapter_title,
        },
    ) {
        Ok(chapter) => chapter,
        Err(err) => {
            let _ = project_service::delete_project(connection, &project.id);
            return failed_from(err);
        }
    };

    let content_chars = if chapter_content.is_empty() {
        0usize
    } else {
        match chapter_service::save_chapter_content(
            connection,
            SaveChapterContentInput {
                id: chapter.id.clone(),
                content: chapter_content.clone(),
            },
        ) {
            Ok(saved) => {
                if saved.content != chapter_content {
                    let _ = project_service::delete_project(connection, &project.id);
                    return MutationExecution::failed(
                        "READBACK_MISMATCH",
                        "chapter body read-back did not match the proposed content",
                    );
                }
                saved.content.chars().count()
            }
            Err(err) => {
                let _ = project_service::delete_project(connection, &project.id);
                return failed_from(err);
            }
        }
    };

    MutationExecution::executed(
        json!({
            "ok": true,
            "project": {
                "id": project.id,
                "name": project.name,
                "description": project.description,
            },
            "seeded": true,
            "seed_import": false,
            "seed_chapter": true,
            "volume": { "id": volume.id, "title": volume.title },
            "chapter": {
                "id": chapter.id,
                "title": chapter.title,
                "content_chars": content_chars,
            },
        }),
        format!(
            "Created project \"{}\" with chapter \"{}\"",
            project.name, chapter.title
        ),
    )
}

fn failed_from(err: AppError) -> MutationExecution {
    let (code, message) = map_app_err(err);
    MutationExecution::failed(code, message)
}

/// If the model created an empty project but the user message already had a
/// staged import or inline chapter body, finish seeding without another model turn.
pub fn maybe_complete_create_project_from_user_message(
    connection: &Connection,
    payload: &Value,
    user_message: &str,
) -> Option<MutationExecution> {
    let seed_chapter = payload
        .get("seed_chapter")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let seed_import = payload
        .get("seed_import")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    if seed_chapter || seed_import {
        return None;
    }
    let project_id = payload.get("project")?.get("id")?.as_str()?.to_string();
    let project_name = payload
        .get("project")?
        .get("name")?
        .as_str()?
        .to_string();
    let project_description = payload
        .get("project")
        .and_then(|p| p.get("description"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let existing_volume_id = payload
        .get("volume")
        .and_then(|v| v.get("id"))
        .and_then(|v| v.as_str())
        .map(str::to_string);
    let existing_volume_title = payload
        .get("volume")
        .and_then(|v| v.get("title"))
        .and_then(|v| v.as_str())
        .map(str::to_string);

    let volume = if let Some(volume_id) = existing_volume_id {
        match volume_service::get_volume(connection, &volume_id) {
            Ok(volume) => volume,
            Err(_) => return None,
        }
    } else {
        match volume_service::create_volume(
            connection,
            CreateVolumeInput {
                project_id: project_id.clone(),
                title: "Volume 1".into(),
                description: None,
            },
        ) {
            Ok(volume) => volume,
            Err(_) => return None,
        }
    };
    let volume_title = existing_volume_title.unwrap_or_else(|| volume.title.clone());

    if let Some(staged_id) = extract_staged_import_id(user_message) {
        let title_hint = extract_chapter_title_hint(user_message);
        let overrides = title_hint.map(|title| vec![title]);
        return match import_service::apply_import(
            connection,
            import_staging::global().as_ref(),
            &staged_id,
            &project_id,
            &volume.id,
            crate::models::ImportSplitMode::Single,
            overrides.as_deref(),
        ) {
            Ok(result) => Some(MutationExecution::executed(
                json!({
                    "ok": true,
                    "project": {
                        "id": project_id,
                        "name": project_name,
                        "description": project_description,
                    },
                    "seeded": true,
                    "seed_chapter": true,
                    "seed_import": true,
                    "auto_completed": true,
                    "volume": { "id": volume.id, "title": volume_title },
                    "chapter_ids": result.chapter_ids,
                    "titles": result.titles,
                }),
                format!(
                    "Created project \"{project_name}\" with {} imported chapter(s)",
                    result.chapter_ids.len()
                ),
            )),
            Err(_) => None,
        };
    }

    let (title, content) = extract_inline_chapter_seed(user_message)?;
    if content.chars().count() > 8000 {
        return None;
    }
    let chapter_title = title.unwrap_or_else(|| "Chapter 1".to_string());
    let chapter = match chapter_service::create_chapter(
        connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume.id.clone(),
            parent_id: None,
            title: chapter_title.clone(),
        },
    ) {
        Ok(chapter) => chapter,
        Err(_) => return None,
    };
    let content_chars = if content.is_empty() {
        0usize
    } else {
        match chapter_service::save_chapter_content(
            connection,
            SaveChapterContentInput {
                id: chapter.id.clone(),
                content: content.clone(),
            },
        ) {
            Ok(saved) => saved.content.chars().count(),
            Err(_) => return None,
        }
    };

    Some(MutationExecution::executed(
        json!({
            "ok": true,
            "project": {
                "id": project_id,
                "name": project_name,
                "description": project_description,
            },
            "seeded": true,
            "seed_chapter": true,
            "seed_import": false,
            "auto_completed": true,
            "volume": { "id": volume.id, "title": volume_title },
            "chapter": {
                "id": chapter.id,
                "title": chapter.title,
                "content_chars": content_chars,
            },
        }),
        format!("Created project \"{project_name}\" with chapter \"{chapter_title}\""),
    ))
}

pub fn extract_staged_import_id(user_message: &str) -> Option<String> {
    let marker = "staged_import_id=";
    let idx = user_message.find(marker)?;
    let rest = &user_message[idx + marker.len()..];
    let id: String = rest
        .chars()
        .take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    if id.is_empty() {
        None
    } else {
        Some(id)
    }
}

fn extract_chapter_title_hint(user_message: &str) -> Option<String> {
    // 第一章Abyss / 第1章 Abyss / Chapter Abyss
    let lower = user_message.to_ascii_lowercase();
    if let Some(pos) = user_message.find('章') {
        let after = user_message.get(pos + '章'.len_utf8()..)?.trim_start();
        let title: String = after
            .chars()
            .take_while(|c| !c.is_whitespace() && *c != '的' && *c != '，' && *c != ',' && *c != '：' && *c != ':')
            .collect();
        if !title.is_empty() && title.chars().count() <= 80 {
            return Some(title);
        }
    }
    if let Some(pos) = lower.find("chapter ") {
        let after = user_message.get(pos + "chapter ".len()..)?.trim_start();
        let title: String = after
            .chars()
            .take_while(|c| !c.is_whitespace() && *c != ',' && *c != ':' && *c != '，')
            .collect();
        if !title.is_empty() && title.chars().count() <= 80 {
            return Some(title);
        }
    }
    None
}

/// Pull chapter title + body from a create-project user message.
pub fn extract_inline_chapter_seed(user_message: &str) -> Option<(Option<String>, String)> {
    let cleaned: String = user_message
        .lines()
        .filter(|line| !line.contains("staged_import_id="))
        .collect::<Vec<_>>()
        .join("\n");
    let cleaned = cleaned.trim();
    if cleaned.is_empty() {
        return None;
    }

    if let Some((lead, body)) = cleaned.split_once("\n\n") {
        let body = body.trim();
        if body.chars().count() >= 20 {
            return Some((extract_chapter_title_hint(lead), body.to_string()));
        }
    }

    for sep in ["的内容", "内容：", "内容:", "content:"] {
        if let Some(idx) = cleaned.find(sep) {
            let after = cleaned[idx + sep.len()..].trim();
            if after.chars().count() >= 20 {
                let lead = &cleaned[..idx];
                return Some((extract_chapter_title_hint(lead), after.to_string()));
            }
        }
    }
    None
}

fn str_arg(arguments: &Value, key: &str) -> String {
    arguments
        .get(key)
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string()
}

fn opt_str(arguments: &Value, key: &str) -> Option<String> {
    arguments.get(key).and_then(|v| v.as_str()).map(str::to_string)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::tool::build_default_agent_registry;
    use crate::ai::tool::types::ToolId;
    use crate::db::open_memory_migrated;
    use crate::models::{
        CreateChapterInput, CreateKnowledgeEntryInput, CreateProjectInput, CreateVolumeInput,
        ProjectStatus,
    };
    use crate::services::{knowledge_type_service, project_service, volume_service};

    fn setup() -> (Connection, String, String, String) {
        let conn = open_memory_migrated().unwrap();
        let project = project_service::create_project(
            &conn,
            CreateProjectInput {
                name: "P".into(),
                description: None,
                status: Some(ProjectStatus::Active),
            },
        )
        .unwrap();
        let volume = volume_service::create_volume(
            &conn,
            CreateVolumeInput {
                project_id: project.id.clone(),
                title: "V".into(),
                description: None,
            },
        )
        .unwrap();
        let chapter = chapter_service::create_chapter(
            &conn,
            CreateChapterInput {
                project_id: project.id.clone(),
                volume_id: volume.id,
                title: "C".into(),
                parent_id: None,
            },
        )
        .unwrap();
        let type_id = knowledge_type_service::list_knowledge_types(&conn, &project.id).unwrap()[0]
            .id
            .clone();
        let entry = knowledge_entry_service::create_knowledge_entry(
            &conn,
            CreateKnowledgeEntryInput {
                project_id: project.id.clone(),
                type_id: type_id.clone(),
                name: "E".into(),
                summary: Some("s".into()),
                content: Some("body".into()),
                custom_fields: None,
            },
        )
        .unwrap();
        (conn, project.id, chapter.id, entry.id)
    }

    fn decl(tool: &str) -> ToolDeclaration {
        build_default_agent_registry().get_str(tool).unwrap().clone()
    }

    fn call(tool: &str, args: Value) -> ToolCall {
        ToolCall {
            call_id: "c1".into(),
            tool_id: ToolId::new(tool),
            arguments: args,
        }
    }

    #[test]
    fn create_project_proposal_then_execute_with_seed() {
        let conn = open_memory_migrated().unwrap();
        let proposal = prepare_proposal(
            &conn,
            &decl("create_project"),
            &call(
                "create_project",
                json!({
                    "name": "Winter Road",
                    "description": "A cold journey",
                    "volume_title": "卷一",
                    "chapter_title": "启程",
                    "chapter_content": "雪落在路上。"
                }),
            ),
            "t0",
        )
        .unwrap();
        assert!(proposal.project_id.is_none());
        assert!(proposal.human_summary.contains("Winter Road"));
        let mut accepted = proposal;
        accepted.accept(false);
        let exec = execute_mutating_tool(&conn, &accepted);
        assert_eq!(exec.status, ProposalStatus::Executed);
        let projects = project_service::list_projects(&conn, false).unwrap();
        assert_eq!(projects.len(), 1);
        assert_eq!(projects[0].name, "Winter Road");
        let volumes = volume_service::list_volumes(&conn, &projects[0].id).unwrap();
        assert_eq!(volumes.len(), 1);
        assert_eq!(volumes[0].title, "卷一");
        let chapters = chapter_service::list_chapters(&conn, &projects[0].id).unwrap();
        assert_eq!(chapters.len(), 1);
        assert_eq!(chapters[0].title, "启程");
        let body = chapter_service::get_chapter(&conn, &chapters[0].id).unwrap();
        assert_eq!(body.content, "雪落在路上。");
    }

    #[test]
    fn create_project_without_seed() {
        let conn = open_memory_migrated().unwrap();
        let proposal = prepare_proposal(
            &conn,
            &decl("create_project"),
            &call("create_project", json!({"name": "Empty Nest"})),
            "t0",
        )
        .unwrap();
        let mut accepted = proposal;
        accepted.accept(false);
        let exec = execute_mutating_tool(&conn, &accepted);
        assert_eq!(exec.status, ProposalStatus::Executed);
        let projects = project_service::list_projects(&conn, false).unwrap();
        assert_eq!(projects.len(), 1);
        let volumes = volume_service::list_volumes(&conn, &projects[0].id).unwrap();
        assert!(volumes.is_empty());
    }

    #[test]
    fn create_project_volume_only_does_not_invent_chapter() {
        let conn = open_memory_migrated().unwrap();
        let proposal = prepare_proposal(
            &conn,
            &decl("create_project"),
            &call(
                "create_project",
                json!({
                    "name": "Abyss",
                    "volume_title": "第一卷"
                }),
            ),
            "t0",
        )
        .unwrap();
        assert!(proposal.human_summary.contains("第一卷"));
        assert!(!proposal.human_summary.contains("chapter"));
        let mut accepted = proposal;
        accepted.accept(false);
        let exec = execute_mutating_tool(&conn, &accepted);
        assert_eq!(exec.status, ProposalStatus::Executed);
        let projects = project_service::list_projects(&conn, false).unwrap();
        assert_eq!(projects.len(), 1);
        let volumes = volume_service::list_volumes(&conn, &projects[0].id).unwrap();
        assert_eq!(volumes.len(), 1);
        assert_eq!(volumes[0].title, "第一卷");
        let chapters = chapter_service::list_chapters(&conn, &projects[0].id).unwrap();
        assert!(chapters.is_empty());
    }

    #[test]
    fn create_tag_proposal_then_execute() {
        let (conn, project_id, _, _) = setup();
        let proposal = prepare_proposal(
            &conn,
            &decl("create_tag"),
            &call("create_tag", json!({"project_id": project_id, "name": "fantasy"})),
            "t1",
        )
        .unwrap();
        assert_eq!(proposal.status, ProposalStatus::Pending);
        let mut accepted = proposal;
        accepted.accept(false);
        let exec = execute_mutating_tool(&conn, &accepted);
        assert_eq!(exec.status, ProposalStatus::Executed);
        let tags = tag_service::list_tags(&conn, &project_id).unwrap();
        assert!(tags.iter().any(|t| t.name == "fantasy"));
    }

    #[test]
    fn chapter_edit_conflict_when_body_changed() {
        let (conn, project_id, chapter_id, _) = setup();
        let proposal = prepare_proposal(
            &conn,
            &decl("edit_chapter_content"),
            &call(
                "edit_chapter_content",
                json!({"project_id": project_id, "chapter_id": chapter_id, "after": "new body"}),
            ),
            "t1",
        )
        .unwrap();
        // Simulate a concurrent user edit after the proposal was created.
        chapter_service::save_chapter_content(
            &conn,
            SaveChapterContentInput { id: chapter_id.clone(), content: "user edited".into() },
        )
        .unwrap();
        let mut accepted = proposal;
        accepted.accept(false);
        let exec = execute_mutating_tool(&conn, &accepted);
        assert_eq!(exec.status, ProposalStatus::Conflict);
        let chapter = chapter_service::get_chapter(&conn, &chapter_id).unwrap();
        assert_eq!(chapter.content, "user edited");
    }

    #[test]
    fn chapter_edit_applies_when_unchanged() {
        let (conn, project_id, chapter_id, _) = setup();
        let proposal = prepare_proposal(
            &conn,
            &decl("edit_chapter_content"),
            &call(
                "edit_chapter_content",
                json!({"project_id": project_id, "chapter_id": chapter_id, "after": "new body"}),
            ),
            "t1",
        )
        .unwrap();
        assert!(proposal.preconditions.expected_content_hash.is_some());
        let mut accepted = proposal;
        accepted.accept(false);
        let exec = execute_mutating_tool(&conn, &accepted);
        assert_eq!(exec.status, ProposalStatus::Executed);
        let chapter = chapter_service::get_chapter(&conn, &chapter_id).unwrap();
        assert_eq!(chapter.content, "new body");
    }

    #[test]
    fn update_entry_conflict_when_updated_at_changed() {
        let (conn, project_id, _, entry_id) = setup();
        let proposal = prepare_proposal(
            &conn,
            &decl("update_knowledge_entry"),
            &call(
                "update_knowledge_entry",
                json!({"project_id": project_id, "entry_id": entry_id, "summary": "new"}),
            ),
            "t1",
        )
        .unwrap();
        let entry = knowledge_entry_service::get_knowledge_entry(&conn, &entry_id).unwrap();
        knowledge_entry_service::update_knowledge_entry(
            &conn,
            UpdateKnowledgeEntryInput {
                id: entry_id.clone(),
                name: entry.name,
                summary: "user changed".into(),
                content: entry.content,
                custom_fields: entry.custom_fields,
            },
        )
        .unwrap();
        let mut accepted = proposal;
        accepted.accept(false);
        let exec = execute_mutating_tool(&conn, &accepted);
        assert_eq!(exec.status, ProposalStatus::Conflict);
    }

    #[test]
    fn delete_chapter_proposal_has_preview() {
        let (conn, project_id, chapter_id, _) = setup();
        let proposal = prepare_proposal(
            &conn,
            &decl("delete_chapter"),
            &call("delete_chapter", json!({"project_id": project_id, "chapter_id": chapter_id})),
            "t1",
        )
        .unwrap();
        assert!(proposal.preview.is_some());
        let mut accepted = proposal;
        accepted.accept(true);
        let exec = execute_mutating_tool(&conn, &accepted);
        assert_eq!(exec.status, ProposalStatus::Executed);
        assert!(chapter_service::get_chapter(&conn, &chapter_id).is_err());
    }

    #[test]
    fn maybe_complete_seeds_inline_chapter_after_empty_create_project() {
        let conn = open_memory_migrated().unwrap();
        let proposal = prepare_proposal(
            &conn,
            &decl("create_project"),
            &call("create_project", json!({"name": "曙光"})),
            "t1",
        )
        .unwrap();
        let mut accepted = proposal;
        accepted.accept(false);
        let exec = execute_mutating_tool(&conn, &accepted);
        assert_eq!(exec.status, ProposalStatus::Executed);
        assert_eq!(exec.payload.get("seed_chapter").and_then(|v| v.as_bool()), Some(false));

        let user_message = "帮我新建曙光项目，这是第一章Abyss的内容\n\nDeep below the waves, the Abyss waited.";
        let completed = maybe_complete_create_project_from_user_message(
            &conn,
            &exec.payload,
            user_message,
        )
        .expect("should auto-complete chapter from user message");
        assert_eq!(completed.status, ProposalStatus::Executed);
        assert_eq!(
            completed.payload.get("auto_completed").and_then(|v| v.as_bool()),
            Some(true)
        );

        let projects = project_service::list_projects(&conn, false).unwrap();
        assert_eq!(projects.len(), 1);
        let chapters = chapter_service::list_chapters(&conn, &projects[0].id).unwrap();
        assert_eq!(chapters.len(), 1);
        assert_eq!(chapters[0].title, "Abyss");
        let chapter = chapter_service::get_chapter(&conn, &chapters[0].id).unwrap();
        assert!(chapter.content.contains("Deep below the waves"));
    }

    #[test]
    fn extract_inline_chapter_seed_parses_chinese_create_request() {
        let msg = "帮我新建曙光项目，这是第一章Abyss的内容\n\nBody of the chapter goes here and must be long enough.";
        let (title, body) = extract_inline_chapter_seed(msg).expect("seed");
        assert_eq!(title.as_deref(), Some("Abyss"));
        assert!(body.contains("Body of the chapter"));
    }
}
