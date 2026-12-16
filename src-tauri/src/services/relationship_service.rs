use rusqlite::Connection;
use uuid::Uuid;

use crate::error::AppError;
use std::collections::{HashMap, HashSet};

use crate::models::{
    Chapter, ChapterEntryRelationshipView, ChapterSummary, CreateChapterEntryRelationshipInput,
    CreateEntryRelationshipInput, EntryRelationshipView, KnowledgeEntry, Relationship,
    RelationshipGraphEdge, RelationshipGraphNode, RelationshipGraphView, UpdateRelationshipInput,
    ENTITY_TYPE_CHAPTER, ENTITY_TYPE_KNOWLEDGE_ENTRY,
};
use crate::repositories::{
    chapter_repository, knowledge_entry_repository, relationship_repository,
    relationship_suggestion_repository,
};
use crate::services::project_guard;
use crate::time_util::utc_now_iso;

/// Soft cap so the SVG graph stays interactive without clustering.
const GRAPH_MAX_EDGES: usize = 200;

/// Build a project relationship graph (formal edges + optional pending suggestions).
pub fn get_project_relationship_graph(
    connection: &Connection,
    project_id: &str,
    include_suggestions: bool,
) -> Result<RelationshipGraphView, AppError> {
    project_guard::require_existing_project(connection, project_id)?;

    let formal = relationship_repository::list_for_project(connection, project_id)?;
    let suggested = if include_suggestions {
        relationship_suggestion_repository::list_pending_for_project(connection, project_id)?
    } else {
        Vec::new()
    };

    let mut needed_entries: HashSet<String> = HashSet::new();
    let mut needed_chapters: HashSet<String> = HashSet::new();
    for rel in &formal {
        collect_endpoint(&mut needed_entries, &mut needed_chapters, &rel.source_type, &rel.source_id);
        collect_endpoint(&mut needed_entries, &mut needed_chapters, &rel.target_type, &rel.target_id);
    }
    for sug in &suggested {
        collect_endpoint(
            &mut needed_entries,
            &mut needed_chapters,
            &sug.source_type,
            &sug.source_id,
        );
        collect_endpoint(
            &mut needed_entries,
            &mut needed_chapters,
            &sug.target_type,
            &sug.target_id,
        );
    }

    let mut entry_labels: HashMap<String, (String, String)> = HashMap::new();
    for entry_id in &needed_entries {
        if let Some(entry) = knowledge_entry_repository::get_by_id(connection, entry_id)? {
            if entry.project_id == project_id {
                entry_labels.insert(entry.id.clone(), (entry.name, entry.type_id));
            }
        }
    }
    let mut chapter_labels: HashMap<String, String> = HashMap::new();
    for chapter_id in &needed_chapters {
        if let Some(chapter) = chapter_repository::get_by_id(connection, chapter_id)? {
            if chapter.project_id == project_id {
                chapter_labels.insert(chapter.id.clone(), chapter.title);
            }
        }
    }

    let mut edges: Vec<RelationshipGraphEdge> = Vec::new();
    for rel in formal {
        if !endpoint_resolvable(
            &rel.source_type,
            &rel.source_id,
            &entry_labels,
            &chapter_labels,
        ) || !endpoint_resolvable(
            &rel.target_type,
            &rel.target_id,
            &entry_labels,
            &chapter_labels,
        ) {
            continue;
        }
        edges.push(RelationshipGraphEdge {
            id: rel.id,
            source_id: node_key(&rel.source_type, &rel.source_id),
            target_id: node_key(&rel.target_type, &rel.target_id),
            relationship_type: rel.relationship_type,
            status: "formal".into(),
        });
        if edges.len() >= GRAPH_MAX_EDGES {
            break;
        }
    }

    if include_suggestions && edges.len() < GRAPH_MAX_EDGES {
        for sug in suggested {
            if !endpoint_resolvable(
                &sug.source_type,
                &sug.source_id,
                &entry_labels,
                &chapter_labels,
            ) || !endpoint_resolvable(
                &sug.target_type,
                &sug.target_id,
                &entry_labels,
                &chapter_labels,
            ) {
                continue;
            }
            edges.push(RelationshipGraphEdge {
                id: sug.id,
                source_id: node_key(&sug.source_type, &sug.source_id),
                target_id: node_key(&sug.target_type, &sug.target_id),
                relationship_type: sug.suggested_type,
                status: "suggested".into(),
            });
            if edges.len() >= GRAPH_MAX_EDGES {
                break;
            }
        }
    }

    let mut node_ids: HashSet<String> = HashSet::new();
    for edge in &edges {
        node_ids.insert(edge.source_id.clone());
        node_ids.insert(edge.target_id.clone());
    }

    let mut nodes: Vec<RelationshipGraphNode> = Vec::new();
    for (id, (name, type_id)) in &entry_labels {
        let key = node_key(ENTITY_TYPE_KNOWLEDGE_ENTRY, id);
        if node_ids.contains(&key) {
            nodes.push(RelationshipGraphNode {
                id: key,
                kind: ENTITY_TYPE_KNOWLEDGE_ENTRY.into(),
                label: name.clone(),
                type_id: Some(type_id.clone()),
            });
        }
    }
    for (id, title) in &chapter_labels {
        let key = node_key(ENTITY_TYPE_CHAPTER, id);
        if node_ids.contains(&key) {
            nodes.push(RelationshipGraphNode {
                id: key,
                kind: ENTITY_TYPE_CHAPTER.into(),
                label: title.clone(),
                type_id: None,
            });
        }
    }
    nodes.sort_by(|a, b| a.kind.cmp(&b.kind).then_with(|| a.label.cmp(&b.label)));

    Ok(RelationshipGraphView {
        project_id: project_id.to_string(),
        nodes,
        edges,
    })
}

fn collect_endpoint(
    entries: &mut HashSet<String>,
    chapters: &mut HashSet<String>,
    entity_type: &str,
    entity_id: &str,
) {
    if entity_type == ENTITY_TYPE_KNOWLEDGE_ENTRY {
        entries.insert(entity_id.to_string());
    } else if entity_type == ENTITY_TYPE_CHAPTER {
        chapters.insert(entity_id.to_string());
    }
}

fn node_key(entity_type: &str, entity_id: &str) -> String {
    format!("{entity_type}:{entity_id}")
}

fn endpoint_resolvable(
    entity_type: &str,
    entity_id: &str,
    entries: &HashMap<String, (String, String)>,
    chapters: &HashMap<String, String>,
) -> bool {
    if entity_type == ENTITY_TYPE_KNOWLEDGE_ENTRY {
        entries.contains_key(entity_id)
    } else if entity_type == ENTITY_TYPE_CHAPTER {
        chapters.contains_key(entity_id)
    } else {
        false
    }
}

pub fn list_entry_relationships(
    connection: &Connection,
    entry_id: &str,
) -> Result<Vec<EntryRelationshipView>, AppError> {
    let entry = require_entry(connection, entry_id)?;
    project_guard::require_existing_project(connection, &entry.project_id)?;
    relationship_repository::list_for_knowledge_entry(connection, &entry.project_id, entry_id)
}

pub fn create_entry_relationship(
    connection: &Connection,
    input: CreateEntryRelationshipInput,
) -> Result<EntryRelationshipView, AppError> {
    let relationship_type = normalize_relationship_type(&input.relationship_type)?;
    let description = input.description.unwrap_or_default().trim().to_string();

    if input.source_entry_id == input.target_entry_id {
        return Err(AppError::Validation(
            "a knowledge entry cannot relate to itself".to_string(),
        ));
    }

    let source = require_entry(connection, &input.source_entry_id)?;
    let target = require_entry(connection, &input.target_entry_id)?;
    if source.project_id != target.project_id {
        return Err(AppError::Validation(
            "relationship endpoints must belong to the same project".to_string(),
        ));
    }
    project_guard::require_writable_project(connection, &source.project_id)?;

    let relationship = Relationship {
        id: Uuid::new_v4().to_string(),
        project_id: source.project_id.clone(),
        source_type: ENTITY_TYPE_KNOWLEDGE_ENTRY.to_string(),
        source_id: source.id.clone(),
        target_type: ENTITY_TYPE_KNOWLEDGE_ENTRY.to_string(),
        target_id: target.id.clone(),
        relationship_type,
        description,
        created_at: utc_now_iso(),
    };

    let tx = connection.unchecked_transaction()?;
    let source = require_entry(&tx, &input.source_entry_id)?;
    let target = require_entry(&tx, &input.target_entry_id)?;
    if source.project_id != target.project_id {
        return Err(AppError::Validation(
            "relationship endpoints must belong to the same project".to_string(),
        ));
    }
    project_guard::require_writable_project(&tx, &source.project_id)?;
    if source.id == target.id {
        return Err(AppError::Validation(
            "a knowledge entry cannot relate to itself".to_string(),
        ));
    }

    relationship_repository::insert(&tx, &relationship).map_err(map_unique_relationship_error)?;
    tx.commit()?;

    Ok(to_outgoing_entry_view(relationship, &source, &target))
}

pub fn update_relationship(
    connection: &Connection,
    input: UpdateRelationshipInput,
) -> Result<EntryRelationshipView, AppError> {
    let existing = relationship_repository::get_by_id(connection, &input.id)?
        .ok_or_else(|| AppError::NotFound(format!("relationship not found: {}", input.id)))?;
    require_entry_entry_relationship(&existing)?;
    project_guard::require_writable_project(connection, &existing.project_id)?;

    let relationship_type = normalize_relationship_type(&input.relationship_type)?;
    let description = input.description.trim().to_string();

    let tx = connection.unchecked_transaction()?;
    let still_there = relationship_repository::get_by_id(&tx, &input.id)?
        .ok_or_else(|| AppError::NotFound(format!("relationship not found: {}", input.id)))?;
    require_entry_entry_relationship(&still_there)?;
    project_guard::require_writable_project(&tx, &still_there.project_id)?;

    relationship_repository::update_type_and_description(
        &tx,
        &still_there.id,
        &relationship_type,
        &description,
    )
    .map_err(map_unique_relationship_error)?;

    let updated = Relationship {
        relationship_type,
        description,
        ..still_there
    };
    let source = require_entry(&tx, &updated.source_id)?;
    let target = require_entry(&tx, &updated.target_id)?;
    tx.commit()?;

    Ok(to_outgoing_entry_view(updated, &source, &target))
}

pub fn list_chapter_relationships(
    connection: &Connection,
    chapter_id: &str,
) -> Result<Vec<ChapterEntryRelationshipView>, AppError> {
    let chapter = require_chapter(connection, chapter_id)?;
    project_guard::require_existing_project(connection, &chapter.project_id)?;
    relationship_repository::list_for_chapter(connection, &chapter.project_id, chapter_id)
}

/// Chapter↔Entry links for an entry. Direction is relative to the entry
/// (outgoing = Entry→Chapter, incoming = Chapter→Entry). Archived projects may read.
pub fn list_entry_chapter_relationships(
    connection: &Connection,
    entry_id: &str,
) -> Result<Vec<ChapterEntryRelationshipView>, AppError> {
    let entry = require_entry(connection, entry_id)?;
    project_guard::require_existing_project(connection, &entry.project_id)?;
    relationship_repository::list_for_entry_chapters(connection, &entry.project_id, entry_id)
}

pub fn create_chapter_entry_relationship(
    connection: &Connection,
    input: CreateChapterEntryRelationshipInput,
) -> Result<ChapterEntryRelationshipView, AppError> {
    let relationship_type = normalize_relationship_type(&input.relationship_type)?;
    let description = input.description.unwrap_or_default().trim().to_string();

    let chapter = require_chapter(connection, &input.chapter_id)?;
    let entry = require_entry(connection, &input.entry_id)?;
    if chapter.project_id != entry.project_id {
        return Err(AppError::Validation(
            "relationship endpoints must belong to the same project".to_string(),
        ));
    }
    project_guard::require_writable_project(connection, &chapter.project_id)?;

    let (source_type, source_id, target_type, target_id) = if input.chapter_is_source {
        (
            ENTITY_TYPE_CHAPTER.to_string(),
            chapter.id.clone(),
            ENTITY_TYPE_KNOWLEDGE_ENTRY.to_string(),
            entry.id.clone(),
        )
    } else {
        (
            ENTITY_TYPE_KNOWLEDGE_ENTRY.to_string(),
            entry.id.clone(),
            ENTITY_TYPE_CHAPTER.to_string(),
            chapter.id.clone(),
        )
    };

    let relationship = Relationship {
        id: Uuid::new_v4().to_string(),
        project_id: chapter.project_id.clone(),
        source_type,
        source_id,
        target_type,
        target_id,
        relationship_type,
        description,
        created_at: utc_now_iso(),
    };

    let tx = connection.unchecked_transaction()?;
    let chapter = require_chapter(&tx, &input.chapter_id)?;
    let entry = require_entry(&tx, &input.entry_id)?;
    if chapter.project_id != entry.project_id {
        return Err(AppError::Validation(
            "relationship endpoints must belong to the same project".to_string(),
        ));
    }
    project_guard::require_writable_project(&tx, &chapter.project_id)?;

    relationship_repository::insert(&tx, &relationship).map_err(map_unique_relationship_error)?;
    tx.commit()?;

    Ok(to_chapter_entry_view(
        relationship,
        &chapter,
        &entry,
        input.chapter_is_source,
    ))
}

pub fn update_chapter_entry_relationship(
    connection: &Connection,
    input: UpdateRelationshipInput,
) -> Result<ChapterEntryRelationshipView, AppError> {
    let existing = relationship_repository::get_by_id(connection, &input.id)?
        .ok_or_else(|| AppError::NotFound(format!("relationship not found: {}", input.id)))?;
    require_chapter_entry_relationship(&existing)?;
    project_guard::require_writable_project(connection, &existing.project_id)?;

    let relationship_type = normalize_relationship_type(&input.relationship_type)?;
    let description = input.description.trim().to_string();

    let tx = connection.unchecked_transaction()?;
    let still_there = relationship_repository::get_by_id(&tx, &input.id)?
        .ok_or_else(|| AppError::NotFound(format!("relationship not found: {}", input.id)))?;
    require_chapter_entry_relationship(&still_there)?;
    project_guard::require_writable_project(&tx, &still_there.project_id)?;

    relationship_repository::update_type_and_description(
        &tx,
        &still_there.id,
        &relationship_type,
        &description,
    )
    .map_err(map_unique_relationship_error)?;

    let updated = Relationship {
        relationship_type,
        description,
        ..still_there
    };
    let (chapter, entry, chapter_is_source) = resolve_chapter_entry_endpoints(&tx, &updated)?;
    tx.commit()?;

    Ok(to_chapter_entry_view(
        updated,
        &chapter,
        &entry,
        chapter_is_source,
    ))
}

pub fn get_relationship(connection: &Connection, id: &str) -> Result<Relationship, AppError> {
    let existing = relationship_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("relationship not found: {id}")))?;
    project_guard::require_existing_project(connection, &existing.project_id)?;
    Ok(existing)
}

pub fn delete_relationship(connection: &Connection, id: &str) -> Result<(), AppError> {
    let existing = relationship_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("relationship not found: {id}")))?;
    project_guard::require_writable_project(connection, &existing.project_id)?;

    let tx = connection.unchecked_transaction()?;
    let still_there = relationship_repository::get_by_id(&tx, id)?
        .ok_or_else(|| AppError::NotFound(format!("relationship not found: {id}")))?;
    project_guard::require_writable_project(&tx, &still_there.project_id)?;
    relationship_repository::delete(&tx, id)?;
    tx.commit()?;
    Ok(())
}

fn require_entry(connection: &Connection, entry_id: &str) -> Result<KnowledgeEntry, AppError> {
    knowledge_entry_repository::get_by_id(connection, entry_id)?
        .ok_or_else(|| AppError::NotFound(format!("knowledge entry not found: {entry_id}")))
}

fn require_chapter(connection: &Connection, chapter_id: &str) -> Result<Chapter, AppError> {
    chapter_repository::get_by_id(connection, chapter_id)?
        .ok_or_else(|| AppError::NotFound(format!("chapter not found: {chapter_id}")))
}

fn require_entry_entry_relationship(relationship: &Relationship) -> Result<(), AppError> {
    if relationship.source_type != ENTITY_TYPE_KNOWLEDGE_ENTRY
        || relationship.target_type != ENTITY_TYPE_KNOWLEDGE_ENTRY
    {
        return Err(AppError::Validation(
            "this relationship is not an entry-to-entry link".to_string(),
        ));
    }
    Ok(())
}

fn require_chapter_entry_relationship(relationship: &Relationship) -> Result<(), AppError> {
    let mixed = (relationship.source_type == ENTITY_TYPE_CHAPTER
        && relationship.target_type == ENTITY_TYPE_KNOWLEDGE_ENTRY)
        || (relationship.source_type == ENTITY_TYPE_KNOWLEDGE_ENTRY
            && relationship.target_type == ENTITY_TYPE_CHAPTER);
    if !mixed {
        return Err(AppError::Validation(
            "this relationship is not a chapter-to-entry link".to_string(),
        ));
    }
    Ok(())
}

fn resolve_chapter_entry_endpoints(
    connection: &Connection,
    relationship: &Relationship,
) -> Result<(Chapter, KnowledgeEntry, bool), AppError> {
    if relationship.source_type == ENTITY_TYPE_CHAPTER
        && relationship.target_type == ENTITY_TYPE_KNOWLEDGE_ENTRY
    {
        let chapter = require_chapter(connection, &relationship.source_id)?;
        let entry = require_entry(connection, &relationship.target_id)?;
        Ok((chapter, entry, true))
    } else if relationship.source_type == ENTITY_TYPE_KNOWLEDGE_ENTRY
        && relationship.target_type == ENTITY_TYPE_CHAPTER
    {
        let entry = require_entry(connection, &relationship.source_id)?;
        let chapter = require_chapter(connection, &relationship.target_id)?;
        Ok((chapter, entry, false))
    } else {
        Err(AppError::Validation(
            "this relationship is not a chapter-to-entry link".to_string(),
        ))
    }
}

fn normalize_relationship_type(value: &str) -> Result<String, AppError> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(
            "relationship type is required".to_string(),
        ));
    }
    Ok(trimmed.to_string())
}

fn map_unique_relationship_error(error: AppError) -> AppError {
    match error {
        AppError::Database(message)
            if message.contains("idx_relationships_endpoints_type")
                || message.contains("UNIQUE constraint failed") =>
        {
            AppError::Validation(
                "a relationship with the same endpoints and type already exists".to_string(),
            )
        }
        other => other,
    }
}

fn to_outgoing_entry_view(
    relationship: Relationship,
    source: &KnowledgeEntry,
    target: &KnowledgeEntry,
) -> EntryRelationshipView {
    EntryRelationshipView {
        id: relationship.id,
        project_id: relationship.project_id,
        source_type: relationship.source_type,
        source_id: relationship.source_id,
        target_type: relationship.target_type,
        target_id: relationship.target_id,
        relationship_type: relationship.relationship_type,
        description: relationship.description,
        created_at: relationship.created_at,
        direction: crate::models::RELATIONSHIP_DIRECTION_OUTGOING.to_string(),
        source_entry: source.into(),
        target_entry: target.into(),
    }
}

fn to_chapter_entry_view(
    relationship: Relationship,
    chapter: &Chapter,
    entry: &KnowledgeEntry,
    chapter_is_source: bool,
) -> ChapterEntryRelationshipView {
    let direction = if chapter_is_source {
        crate::models::RELATIONSHIP_DIRECTION_OUTGOING
    } else {
        crate::models::RELATIONSHIP_DIRECTION_INCOMING
    };
    ChapterEntryRelationshipView {
        id: relationship.id,
        project_id: relationship.project_id,
        source_type: relationship.source_type,
        source_id: relationship.source_id,
        target_type: relationship.target_type,
        target_id: relationship.target_id,
        relationship_type: relationship.relationship_type,
        description: relationship.description,
        created_at: relationship.created_at,
        direction: direction.to_string(),
        chapter: ChapterSummary::from(chapter.clone()),
        entry: entry.into(),
    }
}
