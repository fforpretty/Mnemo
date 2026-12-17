//! Persisted WRITE undo ledger (ADR-030 apply-then-undo).

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::proposal::{sha256_hex, Proposal};
use super::write_execute::{execute_mutating_tool, MutationExecution};
use crate::ai::tool::types::{ToolCall, ToolDeclaration, ToolError};
use crate::error::AppError;
use crate::models::{
    CreateChapterEntryRelationshipInput, CreateEntryRelationshipInput, RenameTagInput,
    UpdateChapterInput,
    SaveChapterContentInput, UpdateKnowledgeEntryInput, ENTITY_TYPE_CHAPTER,
    ENTITY_TYPE_KNOWLEDGE_ENTRY,
};
use crate::services::{
    chapter_service, knowledge_entry_service, knowledge_type_service, project_service,
    relationship_service, tag_service,
};
use crate::time_util::utc_now_iso;

pub const UNDO_TTL_DAYS: u64 = 7;
pub const UNDO_HARD_CAP: usize = 200;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum UndoStatus {
    Applied,
    Undone,
    Expired,
    Conflict,
    /// User dismissed the review strip (“Keep”); content stays, strip must not return.
    Kept,
}

impl UndoStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Applied => "applied",
            Self::Undone => "undone",
            Self::Expired => "expired",
            Self::Conflict => "conflict",
            Self::Kept => "kept",
        }
    }

    fn parse(raw: &str) -> Self {
        match raw {
            "undone" => Self::Undone,
            "expired" => Self::Expired,
            "conflict" => Self::Conflict,
            "kept" => Self::Kept,
            _ => Self::Applied,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum UndoInverse {
    DeleteCreated {
        entity_kind: String,
        entity_id: String,
    },
    DeleteCreatedMany {
        entity_kind: String,
        entity_ids: Vec<String>,
    },
    RestoreKnowledgeEntry {
        entry_id: String,
        name: String,
        summary: String,
        content: String,
        custom_fields: String,
        /// Fingerprint expected on the entry before undo (post-apply state).
        expected_content_hash: String,
    },
    RestoreChapterContent {
        chapter_id: String,
        before: String,
        /// Hash of content after the WRITE apply.
        expected_after_hash: String,
    },
    RestoreTagName {
        tag_id: String,
        previous_name: String,
    },
    RestoreChapterTitle {
        chapter_id: String,
        previous_title: String,
        parent_id: Option<String>,
        /// Title after the WRITE apply (conflict check).
        expected_title: String,
    },
    DetachTag {
        entry_id: String,
        tag_id: String,
    },
    AttachTag {
        entry_id: String,
        tag_id: String,
    },
    RestoreRelationship {
        source_type: String,
        source_id: String,
        target_type: String,
        target_id: String,
        relationship_type: String,
        description: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UndoEntry {
    pub id: String,
    pub task_id: String,
    pub session_id: String,
    pub project_id: Option<String>,
    pub tool_id: String,
    pub summary: String,
    pub inverse: UndoInverse,
    pub status: UndoStatus,
    pub created_at: String,
    pub expires_at: String,
}

/// Frontend-facing applied change summary.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppliedChangeView {
    pub id: String,
    pub task_id: String,
    pub session_id: String,
    pub project_id: Option<String>,
    pub tool_id: String,
    pub summary: String,
    pub status: UndoStatus,
    pub created_at: String,
    pub expires_at: String,
}

impl From<&UndoEntry> for AppliedChangeView {
    fn from(entry: &UndoEntry) -> Self {
        Self {
            id: entry.id.clone(),
            task_id: entry.task_id.clone(),
            session_id: entry.session_id.clone(),
            project_id: entry.project_id.clone(),
            tool_id: entry.tool_id.clone(),
            summary: entry.summary.clone(),
            status: entry.status,
            created_at: entry.created_at.clone(),
            expires_at: entry.expires_at.clone(),
        }
    }
}

fn utc_plus_days_iso(days: u64) -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
        .saturating_add(days.saturating_mul(86_400));
    // Mirror time_util formatting without exporting private helper.
    const SECS_PER_DAY: u64 = 86_400;
    const DAYS_FROM_CIVIL_EPOCH_TO_UNIX: i64 = 719_468;
    let days_i = (secs / SECS_PER_DAY) as i64 + DAYS_FROM_CIVIL_EPOCH_TO_UNIX;
    let time_of_day = secs % SECS_PER_DAY;
    let hour = time_of_day / 3_600;
    let minute = (time_of_day % 3_600) / 60;
    let second = time_of_day % 60;
    let era = if days_i >= 0 {
        days_i
    } else {
        days_i - 146_096
    } / 146_097;
    let day_of_era = (days_i - era * 146_097) as u64;
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let year = (year_of_era as i64) + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let mp = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { year + 1 } else { year };
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z")
}

fn entry_fingerprint_parts(name: &str, summary: &str, content: &str, custom_fields: &str) -> String {
    let mut buf = String::new();
    buf.push_str(name);
    buf.push('\u{0}');
    buf.push_str(summary);
    buf.push('\u{0}');
    buf.push_str(content);
    buf.push('\u{0}');
    buf.push_str(custom_fields);
    sha256_hex(&buf)
}

/// Build an undo inverse from a prepared proposal + successful execution payload.
pub fn build_inverse(proposal: &Proposal, execution: &MutationExecution) -> Option<UndoInverse> {
    if execution.status != super::proposal::ProposalStatus::Executed {
        return None;
    }
    let payload = &execution.payload;
    match proposal.tool_id.as_str() {
        "create_knowledge_entry" => {
            let id = payload.get("entry_id")?.as_str()?.to_string();
            Some(UndoInverse::DeleteCreated {
                entity_kind: "knowledge_entry".into(),
                entity_id: id,
            })
        }
        "create_knowledge_type" => {
            let id = payload.get("type_id")?.as_str()?.to_string();
            Some(UndoInverse::DeleteCreated {
                entity_kind: "knowledge_type".into(),
                entity_id: id,
            })
        }
        "create_tag" => {
            let id = payload
                .get("tag")
                .and_then(|t| t.get("id"))
                .and_then(|v| v.as_str())?
                .to_string();
            Some(UndoInverse::DeleteCreated {
                entity_kind: "tag".into(),
                entity_id: id,
            })
        }
        "create_chapter" => {
            let id = payload.get("chapter_id")?.as_str()?.to_string();
            Some(UndoInverse::DeleteCreated {
                entity_kind: "chapter".into(),
                entity_id: id,
            })
        }
        "create_project" => {
            let id = payload
                .get("project")
                .and_then(|p| p.get("id"))
                .or_else(|| payload.get("project_id"))
                .and_then(|v| v.as_str())?
                .to_string();
            Some(UndoInverse::DeleteCreated {
                entity_kind: "project".into(),
                entity_id: id,
            })
        }
        "apply_staged_import" => {
            let ids = payload
                .get("chapter_ids")?
                .as_array()?
                .iter()
                .filter_map(|v| v.as_str().map(str::to_string))
                .collect::<Vec<_>>();
            if ids.is_empty() {
                return None;
            }
            Some(UndoInverse::DeleteCreatedMany {
                entity_kind: "chapter".into(),
                entity_ids: ids,
            })
        }
        "update_knowledge_entry" => {
            let preview = proposal.preview.as_ref()?;
            let before = preview.get("before")?;
            let entry_id = preview
                .get("entry_id")
                .and_then(|v| v.as_str())
                .or_else(|| proposal.arguments.get("entry_id").and_then(|v| v.as_str()))?
                .to_string();
            let name = before.get("name")?.as_str()?.to_string();
            let summary = before.get("summary")?.as_str()?.to_string();
            let content = before.get("content")?.as_str()?.to_string();
            let custom_fields = before
                .get("custom_fields")
                .and_then(|v| v.as_str())
                .unwrap_or("{}")
                .to_string();
            // Post-apply fingerprint: use execution payload fields if present, else recompute later.
            let expected_content_hash = payload
                .get("content_hash")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or_else(|| {
                    // Fallback: hash after-state is unknown here; undo will re-read and compare updated_at only via stored hash from prepare after.
                    String::new()
                });
            Some(UndoInverse::RestoreKnowledgeEntry {
                entry_id,
                name,
                summary,
                content,
                custom_fields,
                expected_content_hash,
            })
        }
        "edit_chapter_content" => {
            let preview = proposal.preview.as_ref()?;
            let before = preview.get("before")?.as_str()?.to_string();
            let after = proposal
                .arguments
                .get("after")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let chapter_id = preview
                .get("chapter_id")
                .and_then(|v| v.as_str())
                .or_else(|| proposal.arguments.get("chapter_id").and_then(|v| v.as_str()))?
                .to_string();
            Some(UndoInverse::RestoreChapterContent {
                chapter_id,
                before,
                expected_after_hash: sha256_hex(after),
            })
        }
        "rename_tag" => {
            let preview = proposal.preview.as_ref()?;
            let previous = preview
                .get("from")
                .or_else(|| preview.pointer("/name/before"))
                .and_then(|v| v.as_str())?
                .to_string();
            let tag_id = proposal
                .arguments
                .get("tag_id")
                .and_then(|v| v.as_str())?
                .to_string();
            Some(UndoInverse::RestoreTagName {
                tag_id,
                previous_name: previous,
            })
        }
        "rename_chapter" => {
            let preview = proposal.preview.as_ref()?;
            let previous = preview.get("from")?.as_str()?.to_string();
            let chapter_id = preview
                .get("chapter_id")
                .and_then(|v| v.as_str())
                .or_else(|| proposal.arguments.get("chapter_id").and_then(|v| v.as_str()))?
                .to_string();
            let parent_id = preview.get("parent_id").and_then(|v| {
                if v.is_null() {
                    None
                } else {
                    v.as_str().map(str::to_string)
                }
            });
            let expected_title = preview
                .get("to")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            Some(UndoInverse::RestoreChapterTitle {
                chapter_id,
                previous_title: previous,
                parent_id,
                expected_title,
            })
        }
        "attach_tag_to_entry" => Some(UndoInverse::DetachTag {
            entry_id: proposal.arguments.get("entry_id")?.as_str()?.into(),
            tag_id: proposal.arguments.get("tag_id")?.as_str()?.into(),
        }),
        "detach_tag_from_entry" => Some(UndoInverse::AttachTag {
            entry_id: proposal.arguments.get("entry_id")?.as_str()?.into(),
            tag_id: proposal.arguments.get("tag_id")?.as_str()?.into(),
        }),
        "create_relationship" => {
            let id = payload.get("relationship_id")?.as_str()?.to_string();
            Some(UndoInverse::DeleteCreated {
                entity_kind: "relationship".into(),
                entity_id: id,
            })
        }
        "delete_relationship" => {
            let preview = proposal.preview.as_ref()?;
            Some(UndoInverse::RestoreRelationship {
                source_type: preview.get("source_type")?.as_str()?.into(),
                source_id: preview.get("source_id")?.as_str()?.into(),
                target_type: preview.get("target_type")?.as_str()?.into(),
                target_id: preview.get("target_id")?.as_str()?.into(),
                relationship_type: preview.get("relationship_type")?.as_str()?.into(),
                description: preview
                    .get("description")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .into(),
            })
        }
        _ => None,
    }
}

pub fn insert_entry(connection: &Connection, entry: &UndoEntry) -> Result<(), AppError> {
    let inverse_json = serde_json::to_string(&entry.inverse)
        .map_err(|e| AppError::Internal(format!("undo inverse serialize: {e}")))?;
    connection.execute(
        "INSERT INTO agent_undo_entries (
            id, task_id, session_id, project_id, tool_id, summary, inverse_json, status, created_at, expires_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            entry.id,
            entry.task_id,
            entry.session_id,
            entry.project_id,
            entry.tool_id,
            entry.summary,
            inverse_json,
            entry.status.as_str(),
            entry.created_at,
            entry.expires_at,
        ],
    )?;
    prune_overflow(connection)?;
    Ok(())
}

fn map_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<UndoEntry> {
    let inverse_json: String = row.get(6)?;
    let inverse: UndoInverse = serde_json::from_str(&inverse_json).unwrap_or(UndoInverse::DeleteCreated {
        entity_kind: "unknown".into(),
        entity_id: String::new(),
    });
    let status_raw: String = row.get(7)?;
    Ok(UndoEntry {
        id: row.get(0)?,
        task_id: row.get(1)?,
        session_id: row.get(2)?,
        project_id: row.get(3)?,
        tool_id: row.get(4)?,
        summary: row.get(5)?,
        inverse,
        status: UndoStatus::parse(&status_raw),
        created_at: row.get(8)?,
        expires_at: row.get(9)?,
    })
}

fn prune_overflow(connection: &Connection) -> Result<(), AppError> {
    let now = utc_now_iso();
    connection.execute(
        "UPDATE agent_undo_entries SET status = 'expired'
         WHERE status = 'applied' AND expires_at < ?1",
        params![now],
    )?;
    let count: i64 = connection.query_row(
        "SELECT COUNT(*) FROM agent_undo_entries WHERE status = 'applied'",
        [],
        |r| r.get(0),
    )?;
    if count as usize <= UNDO_HARD_CAP {
        return Ok(());
    }
    let excess = count as usize - UNDO_HARD_CAP;
    connection.execute(
        "UPDATE agent_undo_entries SET status = 'expired'
         WHERE id IN (
            SELECT id FROM agent_undo_entries
            WHERE status = 'applied'
            ORDER BY created_at ASC
            LIMIT ?1
         )",
        params![excess as i64],
    )?;
    Ok(())
}

pub fn get_by_id(connection: &Connection, id: &str) -> Result<Option<UndoEntry>, AppError> {
    connection
        .query_row(
            "SELECT id, task_id, session_id, project_id, tool_id, summary, inverse_json, status, created_at, expires_at
             FROM agent_undo_entries WHERE id = ?1",
            [id],
            map_row,
        )
        .optional()
        .map_err(AppError::from)
}

pub fn list_applied_for_task(
    connection: &Connection,
    task_id: &str,
) -> Result<Vec<UndoEntry>, AppError> {
    let now = utc_now_iso();
    let mut stmt = connection.prepare(
        "SELECT id, task_id, session_id, project_id, tool_id, summary, inverse_json, status, created_at, expires_at
         FROM agent_undo_entries
         WHERE task_id = ?1 AND status = 'applied' AND expires_at >= ?2
         ORDER BY created_at DESC",
    )?;
    let rows = stmt.query_map(params![task_id, now], map_row)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn list_undoable(
    connection: &Connection,
    session_id: Option<&str>,
) -> Result<Vec<UndoEntry>, AppError> {
    let now = utc_now_iso();
    prune_overflow(connection)?;
    if let Some(sid) = session_id {
        let mut stmt = connection.prepare(
            "SELECT id, task_id, session_id, project_id, tool_id, summary, inverse_json, status, created_at, expires_at
             FROM agent_undo_entries
             WHERE session_id = ?1 AND status = 'applied' AND expires_at >= ?2
             ORDER BY created_at DESC
             LIMIT 50",
        )?;
        let rows = stmt.query_map(params![sid, now], map_row)?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
        }
        return Ok(out);
    }
    let mut stmt = connection.prepare(
        "SELECT id, task_id, session_id, project_id, tool_id, summary, inverse_json, status, created_at, expires_at
         FROM agent_undo_entries
         WHERE status = 'applied' AND expires_at >= ?1
         ORDER BY created_at DESC
         LIMIT 50",
    )?;
    let rows = stmt.query_map(params![now], map_row)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

fn set_status(connection: &Connection, id: &str, status: UndoStatus) -> Result<(), AppError> {
    connection.execute(
        "UPDATE agent_undo_entries SET status = ?2 WHERE id = ?1",
        params![id, status.as_str()],
    )?;
    Ok(())
}

/// Apply one undo. Returns updated view.
pub fn undo_one(connection: &Connection, change_id: &str) -> Result<AppliedChangeView, AppError> {
    undo_one_with_statuses(connection, change_id, &[UndoStatus::Applied], false)
}

/// Chat rewind must reverse WRITEs even after the user dismissed the review
/// strip (“Keep”). Keep only hides the strip; it is not a permanent commit.
/// `force` skips content/title conflict checks so rewind restores the pre-Agent
/// snapshot even if the user edited afterward.
fn undo_one_with_statuses(
    connection: &Connection,
    change_id: &str,
    allowed: &[UndoStatus],
    force: bool,
) -> Result<AppliedChangeView, AppError> {
    let mut entry = get_by_id(connection, change_id)?
        .ok_or_else(|| AppError::NotFound(format!("undo entry not found: {change_id}")))?;
    let now = utc_now_iso();
    if !allowed.contains(&entry.status) {
        return Ok((&entry).into());
    }
    if entry.expires_at < now {
        set_status(connection, &entry.id, UndoStatus::Expired)?;
        entry.status = UndoStatus::Expired;
        return Ok((&entry).into());
    }
    match apply_inverse(connection, &entry.inverse, force) {
        Ok(()) => {
            set_status(connection, &entry.id, UndoStatus::Undone)?;
            entry.status = UndoStatus::Undone;
            Ok((&entry).into())
        }
        Err(AppError::Validation(msg)) if msg.starts_with("UNDO_CONFLICT:") => {
            set_status(connection, &entry.id, UndoStatus::Conflict)?;
            entry.status = UndoStatus::Conflict;
            Ok((&entry).into())
        }
        Err(err) => Err(err),
    }
}

/// Mark still-applied ledger rows as kept (review dismissed). Does not reverse content.
pub fn keep_changes(
    connection: &Connection,
    change_ids: &[String],
) -> Result<Vec<AppliedChangeView>, AppError> {
    let mut views = Vec::new();
    for raw_id in change_ids {
        let id = raw_id.trim();
        if id.is_empty() {
            continue;
        }
        let mut entry = match get_by_id(connection, id)? {
            Some(e) => e,
            None => continue,
        };
        if entry.status == UndoStatus::Applied {
            set_status(connection, &entry.id, UndoStatus::Kept)?;
            entry.status = UndoStatus::Kept;
        }
        views.push((&entry).into());
    }
    Ok(views)
}

/// Undo all applied WRITE changes for a task, newest first.
pub fn undo_task(connection: &Connection, task_id: &str) -> Result<Vec<AppliedChangeView>, AppError> {
    let mut entries = list_applied_for_task(connection, task_id)?;
    // list is DESC; already newest first for reverse undo of sequential applies.
    let mut views = Vec::new();
    for entry in entries.drain(..) {
        views.push(undo_one(connection, &entry.id)?);
    }
    Ok(views)
}

fn list_rewindable_for_task(
    connection: &Connection,
    task_id: &str,
) -> Result<Vec<UndoEntry>, AppError> {
    let now = utc_now_iso();
    let mut stmt = connection.prepare(
        "SELECT id, task_id, session_id, project_id, tool_id, summary, inverse_json, status, created_at, expires_at
         FROM agent_undo_entries
         WHERE task_id = ?1
           AND status IN ('applied', 'kept', 'conflict')
           AND expires_at >= ?2
         ORDER BY created_at DESC",
    )?;
    let rows = stmt.query_map(params![task_id, now], map_row)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

/// Undo WRITE changes for a chat rewind (includes review-dismissed “kept” rows
/// and prior careful-undo conflicts). Forces restore to the pre-Agent snapshot
/// even if the user edited afterward.
pub fn undo_task_for_rewind(
    connection: &Connection,
    task_id: &str,
) -> Result<Vec<AppliedChangeView>, AppError> {
    let mut entries = list_rewindable_for_task(connection, task_id)?;
    let mut views = Vec::new();
    for entry in entries.drain(..) {
        views.push(undo_one_with_statuses(
            connection,
            &entry.id,
            &[UndoStatus::Applied, UndoStatus::Kept, UndoStatus::Conflict],
            true,
        )?);
    }
    Ok(views)
}

fn conflict(msg: impl Into<String>) -> AppError {
    AppError::Validation(format!("UNDO_CONFLICT:{}", msg.into()))
}

fn apply_inverse(
    connection: &Connection,
    inverse: &UndoInverse,
    force: bool,
) -> Result<(), AppError> {
    match inverse {
        UndoInverse::DeleteCreated {
            entity_kind,
            entity_id,
        } => match entity_kind.as_str() {
            "knowledge_entry" => knowledge_entry_service::delete_knowledge_entry(connection, entity_id),
            "knowledge_type" => {
                knowledge_type_service::delete_custom_knowledge_type(connection, entity_id)
            }
            "tag" => tag_service::delete_tag(connection, entity_id),
            "chapter" => chapter_service::delete_chapter(connection, entity_id),
            "project" => project_service::delete_project(connection, entity_id),
            "relationship" => relationship_service::delete_relationship(connection, entity_id),
            other => Err(AppError::Validation(format!(
                "unsupported undo entity_kind: {other}"
            ))),
        },
        UndoInverse::DeleteCreatedMany {
            entity_kind,
            entity_ids,
        } => {
            if entity_kind != "chapter" {
                return Err(AppError::Validation(format!(
                    "unsupported undo many entity_kind: {entity_kind}"
                )));
            }
            for id in entity_ids.iter().rev() {
                chapter_service::delete_chapter(connection, id)?;
            }
            Ok(())
        }
        UndoInverse::RestoreKnowledgeEntry {
            entry_id,
            name,
            summary,
            content,
            custom_fields,
            expected_content_hash,
        } => {
            let current = knowledge_entry_service::get_knowledge_entry(connection, entry_id)?;
            if !force && !expected_content_hash.is_empty() {
                let current_hash = entry_fingerprint_parts(
                    &current.name,
                    &current.summary,
                    &current.content,
                    &current.custom_fields,
                );
                if current_hash != *expected_content_hash {
                    return Err(conflict(
                        "knowledge entry changed since the Agent write; not restoring",
                    ));
                }
            }
            knowledge_entry_service::update_knowledge_entry(
                connection,
                UpdateKnowledgeEntryInput {
                    id: entry_id.clone(),
                    name: name.clone(),
                    summary: summary.clone(),
                    content: content.clone(),
                    custom_fields: custom_fields.clone(),
                },
            )?;
            Ok(())
        }
        UndoInverse::RestoreChapterContent {
            chapter_id,
            before,
            expected_after_hash,
        } => {
            if !force {
                let current = chapter_service::get_chapter(connection, chapter_id)?;
                let current_hash = sha256_hex(&current.content);
                if current_hash != *expected_after_hash {
                    return Err(conflict(
                        "chapter body changed since the Agent write; not restoring",
                    ));
                }
            }
            chapter_service::save_chapter_content(
                connection,
                SaveChapterContentInput {
                    id: chapter_id.clone(),
                    content: before.clone(),
                },
            )?;
            Ok(())
        }
        UndoInverse::RestoreTagName {
            tag_id,
            previous_name,
        } => {
            tag_service::rename_tag(
                connection,
                RenameTagInput {
                    id: tag_id.clone(),
                    name: previous_name.clone(),
                },
            )?;
            Ok(())
        }
        UndoInverse::RestoreChapterTitle {
            chapter_id,
            previous_title,
            parent_id,
            expected_title,
        } => {
            if !force {
                let current = chapter_service::get_chapter(connection, chapter_id)?;
                if current.title != *expected_title {
                    return Err(conflict(
                        "chapter title changed since the Agent write; not restoring",
                    ));
                }
            }
            chapter_service::update_chapter(
                connection,
                UpdateChapterInput {
                    id: chapter_id.clone(),
                    title: previous_title.clone(),
                    parent_id: parent_id.clone(),
                },
            )?;
            Ok(())
        }
        UndoInverse::DetachTag { entry_id, tag_id } => {
            tag_service::detach_tag_from_entry(connection, entry_id, tag_id)
        }
        UndoInverse::AttachTag { entry_id, tag_id } => {
            tag_service::attach_tag_to_entry(connection, entry_id, tag_id)
        }
        UndoInverse::RestoreRelationship {
            source_type,
            source_id,
            target_type,
            target_id,
            relationship_type,
            description,
        } => {
            let desc = if description.is_empty() {
                None
            } else {
                Some(description.clone())
            };
            if source_type == ENTITY_TYPE_KNOWLEDGE_ENTRY
                && target_type == ENTITY_TYPE_KNOWLEDGE_ENTRY
            {
                relationship_service::create_entry_relationship(
                    connection,
                    CreateEntryRelationshipInput {
                        source_entry_id: source_id.clone(),
                        target_entry_id: target_id.clone(),
                        relationship_type: relationship_type.clone(),
                        description: desc,
                    },
                )
                .map(|_| ())
            } else if (source_type == ENTITY_TYPE_CHAPTER
                && target_type == ENTITY_TYPE_KNOWLEDGE_ENTRY)
                || (source_type == ENTITY_TYPE_KNOWLEDGE_ENTRY
                    && target_type == ENTITY_TYPE_CHAPTER)
            {
                let (chapter_id, entry_id, chapter_is_source) =
                    if source_type == ENTITY_TYPE_CHAPTER {
                        (source_id.clone(), target_id.clone(), true)
                    } else {
                        (target_id.clone(), source_id.clone(), false)
                    };
                relationship_service::create_chapter_entry_relationship(
                    connection,
                    CreateChapterEntryRelationshipInput {
                        chapter_id,
                        entry_id,
                        chapter_is_source,
                        relationship_type: relationship_type.clone(),
                        description: desc,
                    },
                )
                .map(|_| ())
            } else {
                Err(AppError::Validation(
                    "unsupported relationship endpoints for undo restore".into(),
                ))
            }
        }
    }
}

/// Prepare + execute a WRITE tool immediately; return proposal, execution, optional undo entry.
pub fn auto_apply_write(
    connection: &Connection,
    decl: &ToolDeclaration,
    call: &ToolCall,
    task_id: &str,
    session_id: &str,
    user_message: Option<&str>,
) -> Result<(Proposal, MutationExecution, Option<UndoEntry>), ToolError> {
    use super::write_execute::{maybe_complete_create_project_from_user_message, prepare_proposal};
    let mut proposal = prepare_proposal(connection, decl, call, task_id)?;
    let mut execution = execute_mutating_tool(connection, &proposal);
    if proposal.tool_id == "create_project" {
        if let Some(msg) = user_message {
            if let Some(completed) =
                maybe_complete_create_project_from_user_message(connection, &execution.payload, msg)
            {
                if completed.status == super::proposal::ProposalStatus::Executed {
                    proposal.human_summary = completed.message.clone();
                    execution = completed;
                }
            }
        }
    }
    let undo = if execution.status == super::proposal::ProposalStatus::Executed {
        // Enrich knowledge update inverse with post-apply fingerprint.
        let mut inverse = build_inverse(&proposal, &execution);
        if let Some(UndoInverse::RestoreKnowledgeEntry {
            entry_id,
            expected_content_hash,
            ..
        }) = inverse.as_mut()
        {
            if expected_content_hash.is_empty() {
                if let Ok(entry) = knowledge_entry_service::get_knowledge_entry(connection, entry_id)
                {
                    *expected_content_hash = entry_fingerprint_parts(
                        &entry.name,
                        &entry.summary,
                        &entry.content,
                        &entry.custom_fields,
                    );
                }
            }
        }
        inverse.map(|inv| UndoEntry {
            id: Uuid::new_v4().to_string(),
            task_id: task_id.to_string(),
            session_id: session_id.to_string(),
            project_id: proposal.project_id.clone(),
            tool_id: proposal.tool_id.clone(),
            summary: proposal.human_summary.clone(),
            inverse: inv,
            status: UndoStatus::Applied,
            created_at: utc_now_iso(),
            expires_at: utc_plus_days_iso(UNDO_TTL_DAYS),
        })
    } else {
        None
    };
    if let Some(ref entry) = undo {
        insert_entry(connection, entry).map_err(|e| {
            ToolError::new(
                &call.call_id,
                "UNDO_LEDGER_FAILED",
                e.to_string(),
            )
        })?;
    }
    Ok((proposal, execution, undo))
}

#[cfg(test)]
mod tests {
    use super::*;
    use super::super::proposal::ProposalStatus;
    use crate::ai::tool::build_default_agent_registry;
    use crate::ai::tool::types::{RiskTier, ToolCall, ToolDeclaration, ToolId};
    use crate::db::open_memory_migrated;
    use crate::models::{
        CreateChapterInput, CreateProjectInput, CreateVolumeInput,
        ProjectStatus, SaveChapterContentInput,
    };
    use crate::services::{
        chapter_service, knowledge_entry_service, knowledge_type_service, project_service,
        volume_service,
    };
    use serde_json::json;

    fn decl(tool: &str) -> ToolDeclaration {
        build_default_agent_registry().get_str(tool).unwrap().clone()
    }

    fn call(tool: &str, args: serde_json::Value) -> ToolCall {
        ToolCall {
            call_id: format!("c-{tool}"),
            tool_id: ToolId::new(tool),
            arguments: args,
        }
    }

    fn setup() -> (rusqlite::Connection, String, String, String) {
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
        let _ = chapter_service::save_chapter_content(
            &conn,
            SaveChapterContentInput {
                id: chapter.id.clone(),
                content: "original body".into(),
            },
        );
        let type_id = knowledge_type_service::list_knowledge_types(&conn, &project.id).unwrap()[0]
            .id
            .clone();
        (conn, project.id, chapter.id, type_id)
    }

    #[test]
    fn two_writes_auto_apply_without_pause_and_undo_reverses() {
        let (conn, project_id, _, type_id) = setup();
        let task_id = "task-multi-write";
        let session_id = "session-1";

        let (_, exec1, undo1) = auto_apply_write(
            &conn,
            &decl("create_knowledge_entry"),
            &call(
                "create_knowledge_entry",
                json!({
                    "project_id": project_id,
                    "type_id": type_id,
                    "name": "Alice",
                }),
            ),
            task_id,
            session_id,
            None,
        )
        .unwrap();
        assert_eq!(exec1.status, ProposalStatus::Executed);
        assert!(undo1.is_some());

        let (_, exec2, undo2) = auto_apply_write(
            &conn,
            &decl("create_knowledge_entry"),
            &call(
                "create_knowledge_entry",
                json!({
                    "project_id": project_id,
                    "type_id": type_id,
                    "name": "Bob",
                }),
            ),
            task_id,
            session_id,
            None,
        )
        .unwrap();
        assert_eq!(exec2.status, ProposalStatus::Executed);
        assert!(undo2.is_some());

        let applied = list_applied_for_task(&conn, task_id).unwrap();
        assert_eq!(applied.len(), 2);

        let id1 = exec1.payload.get("entry_id").and_then(|v| v.as_str()).unwrap();
        let id2 = exec2.payload.get("entry_id").and_then(|v| v.as_str()).unwrap();
        assert!(knowledge_entry_service::get_knowledge_entry(&conn, id1).is_ok());
        assert!(knowledge_entry_service::get_knowledge_entry(&conn, id2).is_ok());

        let views = undo_task(&conn, task_id).unwrap();
        assert_eq!(views.len(), 2);
        assert!(views.iter().all(|v| v.status == UndoStatus::Undone));
        assert!(knowledge_entry_service::get_knowledge_entry(&conn, id1).is_err());
        assert!(knowledge_entry_service::get_knowledge_entry(&conn, id2).is_err());
        assert!(list_applied_for_task(&conn, task_id).unwrap().is_empty());
    }

    #[test]
    fn create_knowledge_type_undo_deletes_custom_type() {
        let conn = open_memory_migrated().unwrap();
        let project = project_service::create_project(
            &conn,
            CreateProjectInput {
                name: "Types".into(),
                description: None,
                status: Some(ProjectStatus::Active),
            },
        )
        .unwrap();
        let task_id = "task-type";
        let session_id = "session-type";

        let (_, exec, undo) = auto_apply_write(
            &conn,
            &decl("create_knowledge_type"),
            &call(
                "create_knowledge_type",
                json!({
                    "project_id": project.id,
                    "name": "Magic System",
                    "description": "Rules of magic",
                }),
            ),
            task_id,
            session_id,
            None,
        )
        .unwrap();
        assert_eq!(exec.status, ProposalStatus::Executed);
        let type_id = exec.payload.get("type_id").and_then(|v| v.as_str()).unwrap();
        let change_id = undo.expect("undo row").id;
        assert!(knowledge_type_service::list_knowledge_types(&conn, &project.id)
            .unwrap()
            .iter()
            .any(|t| t.id == type_id && !t.is_builtin));

        let view = undo_one(&conn, &change_id).unwrap();
        assert_eq!(view.status, UndoStatus::Undone);
        assert!(!knowledge_type_service::list_knowledge_types(&conn, &project.id)
            .unwrap()
            .iter()
            .any(|t| t.id == type_id));
    }

    #[test]
    fn keep_changes_hides_from_undoable_without_deleting_content() {
        let conn = open_memory_migrated().unwrap();
        let project = project_service::create_project(
            &conn,
            CreateProjectInput {
                name: "Keep".into(),
                description: None,
                status: Some(ProjectStatus::Active),
            },
        )
        .unwrap();
        let types = knowledge_type_service::list_knowledge_types(&conn, &project.id).unwrap();
        let type_id = types[0].id.clone();
        let task_id = "task-keep";
        let session_id = "session-keep";

        let (_, exec, undo) = auto_apply_write(
            &conn,
            &decl("create_knowledge_entry"),
            &call(
                "create_knowledge_entry",
                json!({
                    "project_id": project.id,
                    "type_id": type_id,
                    "name": "Kept",
                }),
            ),
            task_id,
            session_id,
            None,
        )
        .unwrap();
        assert_eq!(exec.status, ProposalStatus::Executed);
        let change_id = undo.expect("undo row").id;
        let entry_id = exec.payload.get("entry_id").and_then(|v| v.as_str()).unwrap();

        let views = keep_changes(&conn, &[change_id.clone()]).unwrap();
        assert_eq!(views.len(), 1);
        assert_eq!(views[0].status, UndoStatus::Kept);
        assert!(list_undoable(&conn, Some(session_id)).unwrap().is_empty());
        assert!(knowledge_entry_service::get_knowledge_entry(&conn, entry_id).is_ok());

        // Chat rewind must still reverse “kept” WRITEs.
        let rewind_views = undo_task_for_rewind(&conn, task_id).unwrap();
        assert_eq!(rewind_views.len(), 1);
        assert_eq!(rewind_views[0].status, UndoStatus::Undone);
        assert!(knowledge_entry_service::get_knowledge_entry(&conn, entry_id).is_err());
    }

    #[test]
    fn edit_chapter_undo_restores_and_conflict_when_hash_mismatch() {
        let (conn, project_id, chapter_id, _) = setup();
        let task_id = "task-edit";
        let session_id = "session-edit";

        let (_, exec, undo) = auto_apply_write(
            &conn,
            &decl("edit_chapter_content"),
            &call(
                "edit_chapter_content",
                json!({
                    "project_id": project_id,
                    "chapter_id": chapter_id,
                    "after": "agent rewrite",
                }),
            ),
            task_id,
            session_id,
            None,
        )
        .unwrap();
        assert_eq!(exec.status, ProposalStatus::Executed);
        let entry = undo.expect("undo entry");

        let chapter = chapter_service::get_chapter(&conn, &chapter_id).unwrap();
        assert_eq!(chapter.content, "agent rewrite");

        let view = undo_one(&conn, &entry.id).unwrap();
        assert_eq!(view.status, UndoStatus::Undone);
        let restored = chapter_service::get_chapter(&conn, &chapter_id).unwrap();
        assert_eq!(restored.content, "original body");

        // Re-apply then mutate under the agent; undo must conflict.
        let (_, exec2, undo2) = auto_apply_write(
            &conn,
            &decl("edit_chapter_content"),
            &call(
                "edit_chapter_content",
                json!({
                    "project_id": project_id,
                    "chapter_id": chapter_id,
                    "after": "agent again",
                }),
            ),
            "task-edit-2",
            session_id,
            None,
        )
        .unwrap();
        assert_eq!(exec2.status, ProposalStatus::Executed);
        let entry2 = undo2.expect("undo entry");

        chapter_service::save_chapter_content(
            &conn,
            SaveChapterContentInput {
                id: chapter_id.clone(),
                content: "human edit after agent".into(),
            },
        )
        .unwrap();

        let conflicted = undo_one(&conn, &entry2.id).unwrap();
        assert_eq!(conflicted.status, UndoStatus::Conflict);
        let still = chapter_service::get_chapter(&conn, &chapter_id).unwrap();
        assert_eq!(still.content, "human edit after agent");

        // Chat rewind forces the pre-Agent body even after a later human edit.
        let forced = undo_task_for_rewind(&conn, "task-edit-2").unwrap();
        assert_eq!(forced.len(), 1);
        assert_eq!(forced[0].status, UndoStatus::Undone);
        let restored = chapter_service::get_chapter(&conn, &chapter_id).unwrap();
        assert_eq!(restored.content, "original body");
    }

    #[test]
    fn danger_tools_remain_proposal_only_not_auto_apply() {
        let delete_chapter = decl("delete_chapter");
        let delete_project = decl("delete_project");
        assert_eq!(delete_chapter.risk_tier, RiskTier::Danger);
        assert_eq!(delete_project.risk_tier, RiskTier::Danger);
        assert_eq!(decl("create_knowledge_entry").risk_tier, RiskTier::Write);
        assert_eq!(decl("edit_chapter_content").risk_tier, RiskTier::Write);
    }

    #[test]
    fn prepare_danger_proposal_stays_pending() {
        use super::super::write_execute::prepare_proposal;
        let (conn, project_id, chapter_id, _) = setup();
        let proposal = prepare_proposal(
            &conn,
            &decl("delete_chapter"),
            &call(
                "delete_chapter",
                json!({
                    "project_id": project_id,
                    "chapter_id": chapter_id,
                }),
            ),
            "task-danger",
        )
        .unwrap();
        assert_eq!(proposal.risk_tier, RiskTier::Danger);
        assert_eq!(proposal.status, ProposalStatus::Pending);
        // Chapter still exists — prepare must not mutate.
        assert!(chapter_service::get_chapter(&conn, &chapter_id).is_ok());
    }
}
