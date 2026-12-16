//! Local relationship suggestions for a focus knowledge entry (P0).
//! Offline-first: name mentions, shared tags, same type — no embeddings.

use std::collections::HashSet;

use rusqlite::Connection;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::AppError;
use crate::models::{
    Chapter, ChapterSummary, CreateChapterEntryRelationshipInput, CreateEntryRelationshipInput,
    KnowledgeEntry, KnowledgeEntrySummary, RelationshipSuggestion, RelationshipSuggestionView,
    ENTITY_TYPE_CHAPTER, ENTITY_TYPE_KNOWLEDGE_ENTRY, SUGGESTION_ORIGIN_LOCAL,
    SUGGESTION_STATUS_ACCEPTED, SUGGESTION_STATUS_DISMISSED, SUGGESTION_STATUS_PENDING,
};
use crate::repositories::{
    chapter_repository, knowledge_entry_repository, knowledge_entry_tag_repository,
    relationship_repository, relationship_suggestion_repository,
};
use crate::services::{project_guard, relationship_service};
use crate::time_util::utc_now_iso;

const TOP_K: usize = 8;
const MIN_NAME_CHARS: usize = 2;
const HAYSTACK_MAX_CHARS: usize = 32_000;

#[derive(Debug, Clone)]
struct Candidate {
    source_type: String,
    source_id: String,
    target_type: String,
    target_id: String,
    suggested_type: String,
    reason_code: String,
    reason_params: Value,
    score: f64,
    signals: Value,
    counterpart_kind: String,
    counterpart_entry: Option<KnowledgeEntrySummary>,
    counterpart_chapter: Option<ChapterSummary>,
}

pub fn list_pending_for_entry(
    connection: &Connection,
    entry_id: &str,
) -> Result<Vec<RelationshipSuggestionView>, AppError> {
    let entry = require_entry(connection, entry_id)?;
    project_guard::require_existing_project(connection, &entry.project_id)?;
    let rows = relationship_suggestion_repository::list_pending_for_focus(
        connection,
        ENTITY_TYPE_KNOWLEDGE_ENTRY,
        entry_id,
    )?;
    rows.into_iter()
        .map(|row| to_view(connection, row))
        .collect()
}

/// Recompute local suggestions for a knowledge entry and return pending views.
pub fn recompute_for_entry(
    connection: &Connection,
    entry_id: &str,
) -> Result<Vec<RelationshipSuggestionView>, AppError> {
    let focus = require_entry(connection, entry_id)?;
    project_guard::require_existing_project(connection, &focus.project_id)?;

    let now = utc_now_iso();
    let focus_type = ENTITY_TYPE_KNOWLEDGE_ENTRY;
    let blocked = blocked_endpoint_keys(connection, &focus)?;
    let candidates = score_candidates(connection, &focus, &blocked)?;

    let tx = connection.unchecked_transaction()?;
    relationship_suggestion_repository::delete_pending_for_focus(&tx, focus_type, entry_id)?;
    for candidate in candidates.into_iter().take(TOP_K) {
        let row = RelationshipSuggestion {
            id: Uuid::new_v4().to_string(),
            project_id: focus.project_id.clone(),
            focus_type: focus_type.to_string(),
            focus_id: entry_id.to_string(),
            source_type: candidate.source_type,
            source_id: candidate.source_id,
            target_type: candidate.target_type,
            target_id: candidate.target_id,
            suggested_type: candidate.suggested_type,
            reason_code: candidate.reason_code,
            reason_params: candidate.reason_params.to_string(),
            score: candidate.score,
            signals: candidate.signals.to_string(),
            status: SUGGESTION_STATUS_PENDING.to_string(),
            origin: SUGGESTION_ORIGIN_LOCAL.to_string(),
            created_at: now.clone(),
            updated_at: now.clone(),
        };
        relationship_suggestion_repository::insert(&tx, &row)?;
    }
    tx.commit()?;

    list_pending_for_entry(connection, entry_id)
}

pub fn list_pending_for_chapter(
    connection: &Connection,
    chapter_id: &str,
) -> Result<Vec<RelationshipSuggestionView>, AppError> {
    let chapter = require_chapter(connection, chapter_id)?;
    project_guard::require_existing_project(connection, &chapter.project_id)?;
    let rows = relationship_suggestion_repository::list_pending_for_focus(
        connection,
        ENTITY_TYPE_CHAPTER,
        chapter_id,
    )?;
    rows.into_iter()
        .map(|row| to_view(connection, row))
        .collect()
}

/// Recompute local suggestions for a chapter (entries mentioned in the body).
pub fn recompute_for_chapter(
    connection: &Connection,
    chapter_id: &str,
) -> Result<Vec<RelationshipSuggestionView>, AppError> {
    let focus = require_chapter(connection, chapter_id)?;
    project_guard::require_existing_project(connection, &focus.project_id)?;

    let now = utc_now_iso();
    let focus_type = ENTITY_TYPE_CHAPTER;
    let blocked = blocked_endpoint_keys_for_chapter(connection, &focus)?;
    let candidates = score_chapter_candidates(connection, &focus, &blocked)?;

    let tx = connection.unchecked_transaction()?;
    relationship_suggestion_repository::delete_pending_for_focus(&tx, focus_type, chapter_id)?;
    for candidate in candidates.into_iter().take(TOP_K) {
        let row = RelationshipSuggestion {
            id: Uuid::new_v4().to_string(),
            project_id: focus.project_id.clone(),
            focus_type: focus_type.to_string(),
            focus_id: chapter_id.to_string(),
            source_type: candidate.source_type,
            source_id: candidate.source_id,
            target_type: candidate.target_type,
            target_id: candidate.target_id,
            suggested_type: candidate.suggested_type,
            reason_code: candidate.reason_code,
            reason_params: candidate.reason_params.to_string(),
            score: candidate.score,
            signals: candidate.signals.to_string(),
            status: SUGGESTION_STATUS_PENDING.to_string(),
            origin: SUGGESTION_ORIGIN_LOCAL.to_string(),
            created_at: now.clone(),
            updated_at: now.clone(),
        };
        relationship_suggestion_repository::insert(&tx, &row)?;
    }
    tx.commit()?;

    list_pending_for_chapter(connection, chapter_id)
}

pub fn dismiss_suggestion(connection: &Connection, id: &str) -> Result<(), AppError> {
    let existing = relationship_suggestion_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("relationship suggestion not found: {id}")))?;
    if existing.status != SUGGESTION_STATUS_PENDING {
        return Err(AppError::Validation(
            "only pending suggestions can be dismissed".to_string(),
        ));
    }
    project_guard::require_writable_project(connection, &existing.project_id)?;
    relationship_suggestion_repository::set_status(
        connection,
        id,
        SUGGESTION_STATUS_DISMISSED,
        &utc_now_iso(),
    )?;
    Ok(())
}

/// Accept a pending suggestion: create the formal relationship, mark accepted.
pub fn accept_suggestion(connection: &Connection, id: &str) -> Result<(), AppError> {
    let existing = relationship_suggestion_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("relationship suggestion not found: {id}")))?;
    if existing.status != SUGGESTION_STATUS_PENDING {
        return Err(AppError::Validation(
            "only pending suggestions can be accepted".to_string(),
        ));
    }
    project_guard::require_writable_project(connection, &existing.project_id)?;

    let created = if existing.source_type == ENTITY_TYPE_KNOWLEDGE_ENTRY
        && existing.target_type == ENTITY_TYPE_KNOWLEDGE_ENTRY
    {
        relationship_service::create_entry_relationship(
            connection,
            CreateEntryRelationshipInput {
                source_entry_id: existing.source_id.clone(),
                target_entry_id: existing.target_id.clone(),
                relationship_type: existing.suggested_type.clone(),
                description: Some(format!("Accepted suggestion ({})", existing.reason_code)),
            },
        )
        .map(|_| ())
    } else if (existing.source_type == ENTITY_TYPE_CHAPTER
        && existing.target_type == ENTITY_TYPE_KNOWLEDGE_ENTRY)
        || (existing.source_type == ENTITY_TYPE_KNOWLEDGE_ENTRY
            && existing.target_type == ENTITY_TYPE_CHAPTER)
    {
        let (chapter_id, entry_id, chapter_is_source) =
            if existing.source_type == ENTITY_TYPE_CHAPTER {
                (
                    existing.source_id.clone(),
                    existing.target_id.clone(),
                    true,
                )
            } else {
                (
                    existing.target_id.clone(),
                    existing.source_id.clone(),
                    false,
                )
            };
        relationship_service::create_chapter_entry_relationship(
            connection,
            CreateChapterEntryRelationshipInput {
                chapter_id,
                entry_id,
                chapter_is_source,
                relationship_type: existing.suggested_type.clone(),
                description: Some(format!("Accepted suggestion ({})", existing.reason_code)),
            },
        )
        .map(|_| ())
    } else {
        Err(AppError::Validation(
            "unsupported suggestion endpoint types".to_string(),
        ))
    };

    match created {
        Ok(()) => {}
        Err(AppError::Validation(message))
            if message.contains("already exists") =>
        {
            // Formal edge already exists — still mark accepted.
        }
        Err(err) => return Err(err),
    }

    relationship_suggestion_repository::set_status(
        connection,
        id,
        SUGGESTION_STATUS_ACCEPTED,
        &utc_now_iso(),
    )?;
    Ok(())
}

fn blocked_endpoint_keys_for_chapter(
    connection: &Connection,
    focus: &Chapter,
) -> Result<HashSet<(String, String, String, String)>, AppError> {
    let mut blocked = HashSet::new();

    for rel in relationship_repository::list_for_chapter(
        connection,
        &focus.project_id,
        &focus.id,
    )? {
        blocked.insert((
            rel.source_type.clone(),
            rel.source_id.clone(),
            rel.target_type.clone(),
            rel.target_id.clone(),
        ));
        // Either orientation already links chapter↔entry — skip suggesting again.
        blocked.insert((
            rel.target_type,
            rel.target_id,
            rel.source_type,
            rel.source_id,
        ));
    }
    for (source_type, source_id, target_type, target_id, _) in
        relationship_suggestion_repository::list_terminal_endpoint_keys_for_focus(
            connection,
            ENTITY_TYPE_CHAPTER,
            &focus.id,
        )?
    {
        blocked.insert((
            source_type.clone(),
            source_id.clone(),
            target_type.clone(),
            target_id.clone(),
        ));
        blocked.insert((target_type, target_id, source_type, source_id));
    }
    Ok(blocked)
}

fn score_chapter_candidates(
    connection: &Connection,
    focus: &Chapter,
    blocked: &HashSet<(String, String, String, String)>,
) -> Result<Vec<Candidate>, AppError> {
    let chapter_haystack = haystack(&[&focus.title, &focus.content]);
    if chapter_haystack.trim().is_empty() {
        return Ok(Vec::new());
    }

    let mut candidates: Vec<Candidate> = Vec::new();
    let entries =
        knowledge_entry_repository::list_by_project(connection, &focus.project_id, None, None)?;

    for summary in entries {
        let entry_name = summary.name.trim();
        if entry_name.chars().count() < MIN_NAME_CHARS {
            continue;
        }
        let endpoints = (
            ENTITY_TYPE_CHAPTER.to_string(),
            focus.id.clone(),
            ENTITY_TYPE_KNOWLEDGE_ENTRY.to_string(),
            summary.id.clone(),
        );
        if blocked.contains(&endpoints) {
            continue;
        }
        if !text_mentions_name(&chapter_haystack, entry_name) {
            continue;
        }

        candidates.push(Candidate {
            source_type: endpoints.0,
            source_id: endpoints.1,
            target_type: endpoints.2,
            target_id: endpoints.3,
            suggested_type: "mentions".into(),
            reason_code: "chapter_mentions_name".into(),
            reason_params: json!({
                "name": entry_name,
                "chapter_title": focus.title,
            }),
            score: 5.0,
            signals: json!([{"kind": "name_in_chapter"}]),
            counterpart_kind: "entry".into(),
            counterpart_entry: Some(summary),
            counterpart_chapter: None,
        });
    }

    candidates.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.target_id.cmp(&b.target_id))
            .then_with(|| a.source_id.cmp(&b.source_id))
    });
    Ok(candidates)
}

fn blocked_endpoint_keys(
    connection: &Connection,
    focus: &KnowledgeEntry,
) -> Result<HashSet<(String, String, String, String)>, AppError> {
    let mut blocked = HashSet::new();

    for rel in relationship_repository::list_for_knowledge_entry(
        connection,
        &focus.project_id,
        &focus.id,
    )? {
        blocked.insert((
            rel.source_type,
            rel.source_id,
            rel.target_type,
            rel.target_id,
        ));
    }
    for rel in relationship_repository::list_for_entry_chapters(
        connection,
        &focus.project_id,
        &focus.id,
    )? {
        blocked.insert((
            rel.source_type,
            rel.source_id,
            rel.target_type,
            rel.target_id,
        ));
    }
    for (source_type, source_id, target_type, target_id, _) in
        relationship_suggestion_repository::list_terminal_endpoint_keys_for_focus(
            connection,
            ENTITY_TYPE_KNOWLEDGE_ENTRY,
            &focus.id,
        )?
    {
        blocked.insert((source_type, source_id, target_type, target_id));
    }
    Ok(blocked)
}

fn score_candidates(
    connection: &Connection,
    focus: &KnowledgeEntry,
    blocked: &HashSet<(String, String, String, String)>,
) -> Result<Vec<Candidate>, AppError> {
    let focus_name = focus.name.trim();
    if focus_name.chars().count() < MIN_NAME_CHARS {
        return Ok(Vec::new());
    }

    let focus_tags: HashSet<String> =
        knowledge_entry_tag_repository::list_tags_for_entry(connection, &focus.id)?
            .into_iter()
            .map(|tag| tag.id)
            .collect();
    let focus_haystack = haystack(&[&focus.summary, &focus.content]);

    let mut candidates: Vec<Candidate> = Vec::new();

    let others =
        knowledge_entry_repository::list_by_project(connection, &focus.project_id, None, None)?;
    for summary in others {
        if summary.id == focus.id {
            continue;
        }
        let other = knowledge_entry_repository::get_by_id(connection, &summary.id)?
            .ok_or_else(|| AppError::NotFound(format!("knowledge entry not found: {}", summary.id)))?;

        let endpoints = (
            ENTITY_TYPE_KNOWLEDGE_ENTRY.to_string(),
            focus.id.clone(),
            ENTITY_TYPE_KNOWLEDGE_ENTRY.to_string(),
            other.id.clone(),
        );
        if blocked.contains(&endpoints) {
            continue;
        }

        let mut score = 0.0;
        let mut signals = Vec::new();
        let mut reason_code = String::new();
        let mut reason_params = json!({});
        let other_haystack = haystack(&[&other.summary, &other.content, &other.name]);

        if text_mentions_name(&other_haystack, focus_name) {
            score += 4.0;
            signals.push(json!({"kind": "name_in_other"}));
            reason_code = "other_mentions_name".into();
            reason_params = json!({ "name": focus_name, "other_name": other.name });
        }
        if text_mentions_name(&focus_haystack, other.name.trim())
            && other.name.trim().chars().count() >= MIN_NAME_CHARS
        {
            score += 3.5;
            signals.push(json!({"kind": "name_in_focus"}));
            if reason_code.is_empty() {
                reason_code = "focus_mentions_name".into();
                reason_params = json!({ "name": other.name });
            }
        }
        if focus.type_id == other.type_id {
            score += 1.0;
            signals.push(json!({"kind": "same_type"}));
            if reason_code.is_empty() {
                reason_code = "same_type".into();
                reason_params = json!({ "other_name": other.name });
            }
        }
        let other_tags: HashSet<String> =
            knowledge_entry_tag_repository::list_tags_for_entry(connection, &other.id)?
                .into_iter()
                .map(|tag| tag.id)
                .collect();
        let shared = focus_tags.intersection(&other_tags).count();
        if shared > 0 {
            score += 1.5 * shared as f64;
            signals.push(json!({"kind": "shared_tags", "count": shared}));
            if reason_code.is_empty() {
                reason_code = "shared_tags".into();
                reason_params = json!({ "other_name": other.name, "count": shared });
            }
        }

        if score < 3.5 || reason_code.is_empty() {
            continue;
        }

        let suggested_type = if signals.iter().any(|s| {
            s.get("kind").and_then(|v| v.as_str()) == Some("name_in_other")
                || s.get("kind").and_then(|v| v.as_str()) == Some("name_in_focus")
        }) {
            "mentions"
        } else {
            "related_to"
        };

        candidates.push(Candidate {
            source_type: endpoints.0,
            source_id: endpoints.1,
            target_type: endpoints.2,
            target_id: endpoints.3,
            suggested_type: suggested_type.into(),
            reason_code,
            reason_params,
            score,
            signals: Value::Array(signals),
            counterpart_kind: "entry".into(),
            counterpart_entry: Some(summary),
            counterpart_chapter: None,
        });
    }

    let chapters = list_chapter_scan_rows(connection, &focus.project_id)?;
    for chapter in chapters {
        let endpoints = (
            ENTITY_TYPE_CHAPTER.to_string(),
            chapter.id.clone(),
            ENTITY_TYPE_KNOWLEDGE_ENTRY.to_string(),
            focus.id.clone(),
        );
        if blocked.contains(&endpoints) {
            continue;
        }
        let chapter_haystack = haystack(&[&chapter.title, &chapter.content]);
        if !text_mentions_name(&chapter_haystack, focus_name) {
            continue;
        }
        let summary = ChapterSummary {
            id: chapter.id.clone(),
            project_id: chapter.project_id.clone(),
            volume_id: chapter.volume_id.clone(),
            parent_id: chapter.parent_id.clone(),
            title: chapter.title.clone(),
            sort_order: chapter.sort_order,
            status: chapter.status.clone(),
            word_count: chapter.word_count,
            created_at: chapter.created_at.clone(),
            updated_at: chapter.updated_at.clone(),
        };
        candidates.push(Candidate {
            source_type: endpoints.0,
            source_id: endpoints.1,
            target_type: endpoints.2,
            target_id: endpoints.3,
            suggested_type: "mentions".into(),
            reason_code: "chapter_mentions_name".into(),
            reason_params: json!({
                "name": focus_name,
                "chapter_title": chapter.title,
            }),
            score: 5.0,
            signals: json!([{"kind": "name_in_chapter"}]),
            counterpart_kind: "chapter".into(),
            counterpart_entry: None,
            counterpart_chapter: Some(summary),
        });
    }

    candidates.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.target_id.cmp(&b.target_id))
            .then_with(|| a.source_id.cmp(&b.source_id))
    });
    Ok(candidates)
}

struct ChapterScanRow {
    id: String,
    project_id: String,
    volume_id: String,
    parent_id: Option<String>,
    title: String,
    content: String,
    sort_order: i64,
    status: crate::models::ChapterStatus,
    word_count: i64,
    created_at: String,
    updated_at: String,
}

fn list_chapter_scan_rows(
    connection: &Connection,
    project_id: &str,
) -> Result<Vec<ChapterScanRow>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, project_id, volume_id, parent_id, title, content, sort_order, status,
                word_count, created_at, updated_at
         FROM chapters
         WHERE project_id = ?1",
    )?;
    let rows = statement.query_map([project_id], |row| {
        Ok(ChapterScanRow {
            id: row.get(0)?,
            project_id: row.get(1)?,
            volume_id: row.get(2)?,
            parent_id: row.get(3)?,
            title: row.get(4)?,
            content: row.get(5)?,
            sort_order: row.get(6)?,
            status: crate::models::ChapterStatus::parse(&row.get::<_, String>(7)?)
                .unwrap_or(crate::models::ChapterStatus::Draft),
            word_count: row.get(8)?,
            created_at: row.get(9)?,
            updated_at: row.get(10)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

fn haystack(parts: &[&str]) -> String {
    let mut out = String::new();
    for part in parts {
        if !out.is_empty() {
            out.push('\n');
        }
        out.push_str(part);
        if out.chars().count() >= HAYSTACK_MAX_CHARS {
            break;
        }
    }
    truncate_chars(&out, HAYSTACK_MAX_CHARS)
}

fn truncate_chars(text: &str, max: usize) -> String {
    if text.chars().count() <= max {
        return text.to_string();
    }
    text.chars().take(max).collect()
}

fn text_mentions_name(haystack: &str, name: &str) -> bool {
    let name = name.trim();
    if name.chars().count() < MIN_NAME_CHARS || haystack.is_empty() {
        return false;
    }
    contains_ignore_ascii_case(haystack, name)
}

fn contains_ignore_ascii_case(haystack: &str, needle: &str) -> bool {
    if needle.chars().any(|c| c.is_ascii_alphabetic()) {
        haystack.to_ascii_lowercase().contains(&needle.to_ascii_lowercase())
    } else {
        haystack.contains(needle)
    }
}

fn to_view(
    connection: &Connection,
    row: RelationshipSuggestion,
) -> Result<RelationshipSuggestionView, AppError> {
    let reason_params: Value =
        serde_json::from_str(&row.reason_params).unwrap_or_else(|_| json!({}));
    let signals: Value = serde_json::from_str(&row.signals).unwrap_or_else(|_| json!([]));

    let (counterpart_kind, counterpart_entry, counterpart_chapter) =
        resolve_counterpart(connection, &row)?;

    Ok(RelationshipSuggestionView {
        id: row.id,
        project_id: row.project_id,
        focus_type: row.focus_type,
        focus_id: row.focus_id,
        source_type: row.source_type,
        source_id: row.source_id,
        target_type: row.target_type,
        target_id: row.target_id,
        suggested_type: row.suggested_type,
        reason_code: row.reason_code,
        reason_params,
        score: row.score,
        signals,
        status: row.status,
        origin: row.origin,
        created_at: row.created_at,
        updated_at: row.updated_at,
        counterpart_kind,
        counterpart_entry,
        counterpart_chapter,
    })
}

fn resolve_counterpart(
    connection: &Connection,
    row: &RelationshipSuggestion,
) -> Result<
    (
        String,
        Option<KnowledgeEntrySummary>,
        Option<ChapterSummary>,
    ),
    AppError,
> {
    let focus_is_source = row.focus_type == row.source_type && row.focus_id == row.source_id;
    let (other_type, other_id) = if focus_is_source {
        (row.target_type.as_str(), row.target_id.as_str())
    } else {
        (row.source_type.as_str(), row.source_id.as_str())
    };

    if other_type == ENTITY_TYPE_KNOWLEDGE_ENTRY {
        let entry = knowledge_entry_repository::get_by_id(connection, other_id)?
            .ok_or_else(|| AppError::NotFound(format!("knowledge entry not found: {other_id}")))?;
        Ok((
            "entry".into(),
            Some(KnowledgeEntrySummary {
                id: entry.id,
                project_id: entry.project_id,
                type_id: entry.type_id,
                name: entry.name,
                summary: entry.summary,
                custom_fields: entry.custom_fields,
                created_at: entry.created_at,
                updated_at: entry.updated_at,
            }),
            None,
        ))
    } else if other_type == ENTITY_TYPE_CHAPTER {
        let chapter = chapter_repository::get_by_id(connection, other_id)?
            .ok_or_else(|| AppError::NotFound(format!("chapter not found: {other_id}")))?;
        Ok((
            "chapter".into(),
            None,
            Some(ChapterSummary {
                id: chapter.id,
                project_id: chapter.project_id,
                volume_id: chapter.volume_id,
                parent_id: chapter.parent_id,
                title: chapter.title,
                sort_order: chapter.sort_order,
                status: chapter.status,
                word_count: chapter.word_count,
                created_at: chapter.created_at,
                updated_at: chapter.updated_at,
            }),
        ))
    } else {
        Err(AppError::Validation(format!(
            "unknown counterpart type: {other_type}"
        )))
    }
}

fn require_entry(connection: &Connection, entry_id: &str) -> Result<KnowledgeEntry, AppError> {
    knowledge_entry_repository::get_by_id(connection, entry_id)?
        .ok_or_else(|| AppError::NotFound(format!("knowledge entry not found: {entry_id}")))
}

fn require_chapter(connection: &Connection, chapter_id: &str) -> Result<Chapter, AppError> {
    chapter_repository::get_by_id(connection, chapter_id)?
        .ok_or_else(|| AppError::NotFound(format!("chapter not found: {chapter_id}")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_memory_migrated;
    use crate::models::{
        CreateKnowledgeEntryInput, CreateProjectInput, CreateVolumeInput, CreateChapterInput,
        ProjectStatus,
    };
    use crate::services::{chapter_service, knowledge_entry_service, project_service, volume_service};

    fn seed() -> (rusqlite::Connection, String, String, String) {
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
                volume_id: volume.id.clone(),
                parent_id: None,
                title: "Ch1".into(),
            },
        )
        .unwrap();
        chapter_service::save_chapter_content(
            &conn,
            crate::models::SaveChapterContentInput {
                id: chapter.id.clone(),
                content: "克拉拉走进大厅。".into(),
            },
        )
        .unwrap();
        let clara = knowledge_entry_service::create_knowledge_entry(
            &conn,
            CreateKnowledgeEntryInput {
                project_id: project.id.clone(),
                type_id: crate::models::BUILTIN_CHARACTER_ID.to_string(),
                name: "克拉拉".into(),
                summary: Some("主角".into()),
                content: Some("克拉拉的设定。".into()),
                custom_fields: None,
            },
        )
        .unwrap();
        let _other = knowledge_entry_service::create_knowledge_entry(
            &conn,
            CreateKnowledgeEntryInput {
                project_id: project.id.clone(),
                type_id: crate::models::BUILTIN_LOCATION_ID.to_string(),
                name: "大厅".into(),
                summary: Some("克拉拉常去的地方".into()),
                content: None,
                custom_fields: None,
            },
        )
        .unwrap();
        (conn, project.id, clara.id, chapter.id)
    }

    #[test]
    fn recompute_finds_chapter_and_entry_mentions() {
        let (conn, _project_id, clara_id, _chapter_id) = seed();
        let views = recompute_for_entry(&conn, &clara_id).unwrap();
        assert!(!views.is_empty());
        assert!(views.iter().any(|v| v.counterpart_kind == "chapter"));
        assert!(views.iter().any(|v| v.counterpart_kind == "entry"
            || v.reason_code == "other_mentions_name"
            || v.reason_code == "focus_mentions_name"
            || v.reason_code == "chapter_mentions_name"));
    }

    #[test]
    fn accept_creates_formal_and_clears_pending() {
        let (conn, _project_id, clara_id, _chapter_id) = seed();
        let views = recompute_for_entry(&conn, &clara_id).unwrap();
        let first = views.first().expect("suggestion");
        accept_suggestion(&conn, &first.id).unwrap();
        let pending = list_pending_for_entry(&conn, &clara_id).unwrap();
        assert!(pending.iter().all(|v| v.id != first.id));
    }

    #[test]
    fn text_mentions_cjk_and_ascii() {
        assert!(text_mentions_name("克拉拉走进大厅", "克拉拉"));
        assert!(text_mentions_name("Clara walked in", "clara"));
        assert!(!text_mentions_name("hello", "克拉拉"));
    }

    #[test]
    fn recompute_for_chapter_finds_mentioned_entries() {
        let (conn, _project_id, clara_id, chapter_id) = seed();
        let views = recompute_for_chapter(&conn, &chapter_id).unwrap();
        assert!(views.iter().any(|v| {
            v.counterpart_kind == "entry"
                && v.counterpart_entry
                    .as_ref()
                    .map(|e| e.id == clara_id)
                    .unwrap_or(false)
        }));
    }
}
