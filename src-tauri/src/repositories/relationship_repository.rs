use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppError;
use crate::models::{
    ChapterEntryRelationshipView, ChapterStatus, ChapterSummary, EntryRelationshipView,
    KnowledgeEntrySummary, Relationship, ENTITY_TYPE_CHAPTER, ENTITY_TYPE_KNOWLEDGE_ENTRY,
    RELATIONSHIP_DIRECTION_INCOMING, RELATIONSHIP_DIRECTION_OUTGOING,
};

pub fn get_by_id(connection: &Connection, id: &str) -> Result<Option<Relationship>, AppError> {
    connection
        .query_row(
            "SELECT id, project_id, source_type, source_id, target_type, target_id,
                    relationship_type, description, created_at
             FROM relationships
             WHERE id = ?1",
            [id],
            map_relationship,
        )
        .optional()
        .map_err(AppError::from)
}

pub fn insert(connection: &Connection, relationship: &Relationship) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO relationships (
            id, project_id, source_type, source_id, target_type, target_id,
            relationship_type, description, created_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            relationship.id,
            relationship.project_id,
            relationship.source_type,
            relationship.source_id,
            relationship.target_type,
            relationship.target_id,
            relationship.relationship_type,
            relationship.description,
            relationship.created_at
        ],
    )?;
    Ok(())
}

pub fn update_type_and_description(
    connection: &Connection,
    id: &str,
    relationship_type: &str,
    description: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE relationships
         SET relationship_type = ?2, description = ?3
         WHERE id = ?1",
        params![id, relationship_type, description],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("relationship not found: {id}")));
    }
    Ok(())
}

pub fn delete(connection: &Connection, id: &str) -> Result<(), AppError> {
    let changed = connection.execute("DELETE FROM relationships WHERE id = ?1", [id])?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("relationship not found: {id}")));
    }
    Ok(())
}

pub fn list_for_project(
    connection: &Connection,
    project_id: &str,
) -> Result<Vec<Relationship>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, project_id, source_type, source_id, target_type, target_id,
                relationship_type, description, created_at
         FROM relationships
         WHERE project_id = ?1
         ORDER BY created_at ASC, id ASC",
    )?;
    let rows = statement.query_map([project_id], map_relationship)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn list_for_knowledge_entry(
    connection: &Connection,
    project_id: &str,
    entry_id: &str,
) -> Result<Vec<EntryRelationshipView>, AppError> {
    let mut statement = connection.prepare(
        "SELECT
            r.id, r.project_id, r.source_type, r.source_id, r.target_type, r.target_id,
            r.relationship_type, r.description, r.created_at,
            s.id, s.project_id, s.type_id, s.name, s.summary, s.custom_fields,
            s.created_at, s.updated_at,
            t.id, t.project_id, t.type_id, t.name, t.summary, t.custom_fields,
            t.created_at, t.updated_at
         FROM relationships r
         INNER JOIN knowledge_entries s
            ON r.source_type = ?3 AND r.source_id = s.id
         INNER JOIN knowledge_entries t
            ON r.target_type = ?3 AND r.target_id = t.id
         WHERE r.project_id = ?1
           AND (
                (r.source_type = ?3 AND r.source_id = ?2)
                OR (r.target_type = ?3 AND r.target_id = ?2)
           )
         ORDER BY r.created_at ASC, r.id ASC",
    )?;
    let rows = statement.query_map(
        params![project_id, entry_id, ENTITY_TYPE_KNOWLEDGE_ENTRY],
        |row| map_entry_relationship_view(row, entry_id),
    )?;
    let mut views = Vec::new();
    for row in rows {
        views.push(row?);
    }
    Ok(views)
}

pub fn count_for_knowledge_entry(connection: &Connection, entry_id: &str) -> Result<i64, AppError> {
    let count: i64 = connection.query_row(
        "SELECT COUNT(*) FROM relationships
         WHERE (source_type = ?2 AND source_id = ?1)
            OR (target_type = ?2 AND target_id = ?1)",
        params![entry_id, ENTITY_TYPE_KNOWLEDGE_ENTRY],
        |row| row.get(0),
    )?;
    Ok(count)
}

pub fn delete_for_knowledge_entry(
    connection: &Connection,
    entry_id: &str,
) -> Result<i64, AppError> {
    let deleted = connection.execute(
        "DELETE FROM relationships
         WHERE (source_type = ?2 AND source_id = ?1)
            OR (target_type = ?2 AND target_id = ?1)",
        params![entry_id, ENTITY_TYPE_KNOWLEDGE_ENTRY],
    )?;
    Ok(deleted as i64)
}

/// Delete all relationships owned by a project (polymorphic endpoints have no FK CASCADE).
pub fn delete_for_project(connection: &Connection, project_id: &str) -> Result<i64, AppError> {
    let deleted = connection.execute(
        "DELETE FROM relationships WHERE project_id = ?1",
        params![project_id],
    )?;
    Ok(deleted as i64)
}

pub fn list_for_chapter(
    connection: &Connection,
    project_id: &str,
    chapter_id: &str,
) -> Result<Vec<ChapterEntryRelationshipView>, AppError> {
    let mut statement = connection.prepare(
        "SELECT
            r.id, r.project_id, r.source_type, r.source_id, r.target_type, r.target_id,
            r.relationship_type, r.description, r.created_at,
            c.id, c.project_id, c.volume_id, c.parent_id, c.title, c.sort_order, c.status,
            c.word_count, c.created_at, c.updated_at,
            e.id, e.project_id, e.type_id, e.name, e.summary, e.custom_fields,
            e.created_at, e.updated_at
         FROM relationships r
         INNER JOIN chapters c
            ON (
                (r.source_type = ?3 AND r.source_id = c.id AND r.target_type = ?4)
                OR (r.target_type = ?3 AND r.target_id = c.id AND r.source_type = ?4)
            )
         INNER JOIN knowledge_entries e
            ON (
                (r.source_type = ?4 AND r.source_id = e.id)
                OR (r.target_type = ?4 AND r.target_id = e.id)
            )
         WHERE r.project_id = ?1
           AND (
                (r.source_type = ?3 AND r.source_id = ?2)
                OR (r.target_type = ?3 AND r.target_id = ?2)
           )
         ORDER BY r.created_at ASC, r.id ASC",
    )?;
    let rows = statement.query_map(
        params![
            project_id,
            chapter_id,
            ENTITY_TYPE_CHAPTER,
            ENTITY_TYPE_KNOWLEDGE_ENTRY
        ],
        |row| map_chapter_entry_relationship_view(row, FocusEndpoint::Chapter(chapter_id)),
    )?;
    let mut views = Vec::new();
    for row in rows {
        views.push(row?);
    }
    Ok(views)
}

/// Chapter↔Entry relationships where the knowledge entry is either endpoint.
/// Direction is relative to `entry_id` (outgoing = Entry→Chapter).
pub fn list_for_entry_chapters(
    connection: &Connection,
    project_id: &str,
    entry_id: &str,
) -> Result<Vec<ChapterEntryRelationshipView>, AppError> {
    let mut statement = connection.prepare(
        "SELECT
            r.id, r.project_id, r.source_type, r.source_id, r.target_type, r.target_id,
            r.relationship_type, r.description, r.created_at,
            c.id, c.project_id, c.volume_id, c.parent_id, c.title, c.sort_order, c.status,
            c.word_count, c.created_at, c.updated_at,
            e.id, e.project_id, e.type_id, e.name, e.summary, e.custom_fields,
            e.created_at, e.updated_at
         FROM relationships r
         INNER JOIN chapters c
            ON (
                (r.source_type = ?3 AND r.source_id = c.id AND r.target_type = ?4)
                OR (r.target_type = ?3 AND r.target_id = c.id AND r.source_type = ?4)
            )
         INNER JOIN knowledge_entries e
            ON (
                (r.source_type = ?4 AND r.source_id = e.id)
                OR (r.target_type = ?4 AND r.target_id = e.id)
            )
         WHERE r.project_id = ?1
           AND (
                (r.source_type = ?4 AND r.source_id = ?2)
                OR (r.target_type = ?4 AND r.target_id = ?2)
           )
         ORDER BY r.created_at ASC, r.id ASC",
    )?;
    let rows = statement.query_map(
        params![
            project_id,
            entry_id,
            ENTITY_TYPE_CHAPTER,
            ENTITY_TYPE_KNOWLEDGE_ENTRY
        ],
        |row| map_chapter_entry_relationship_view(row, FocusEndpoint::Entry(entry_id)),
    )?;
    let mut views = Vec::new();
    for row in rows {
        views.push(row?);
    }
    Ok(views)
}

/// Count relationships touching any chapter in the subtree rooted at `chapter_id`,
/// scoped to `project_id`. Matches delete_for_chapter_subtree.
pub fn count_for_chapter_subtree(
    connection: &Connection,
    project_id: &str,
    chapter_id: &str,
) -> Result<i64, AppError> {
    let count: i64 = connection.query_row(
        "WITH RECURSIVE subtree(id) AS (
            SELECT id FROM chapters WHERE id = ?2 AND project_id = ?1
            UNION ALL
            SELECT c.id FROM chapters c
            INNER JOIN subtree s ON c.parent_id = s.id
            WHERE c.project_id = ?1
         )
         SELECT COUNT(*) FROM relationships r
         WHERE r.project_id = ?1
           AND (
                (r.source_type = ?3 AND r.source_id IN (SELECT id FROM subtree))
                OR (r.target_type = ?3 AND r.target_id IN (SELECT id FROM subtree))
           )",
        params![project_id, chapter_id, ENTITY_TYPE_CHAPTER],
        |row| row.get(0),
    )?;
    Ok(count)
}

/// Delete relationships touching any chapter in the subtree rooted at `chapter_id`,
/// scoped to `project_id`.
pub fn delete_for_chapter_subtree(
    connection: &Connection,
    project_id: &str,
    chapter_id: &str,
) -> Result<i64, AppError> {
    let deleted = connection.execute(
        "WITH RECURSIVE subtree(id) AS (
            SELECT id FROM chapters WHERE id = ?2 AND project_id = ?1
            UNION ALL
            SELECT c.id FROM chapters c
            INNER JOIN subtree s ON c.parent_id = s.id
            WHERE c.project_id = ?1
         )
         DELETE FROM relationships
         WHERE project_id = ?1
           AND (
                (source_type = ?3 AND source_id IN (SELECT id FROM subtree))
                OR (target_type = ?3 AND target_id IN (SELECT id FROM subtree))
           )",
        params![project_id, chapter_id, ENTITY_TYPE_CHAPTER],
    )?;
    Ok(deleted as i64)
}

/// Count relationships touching any chapter in the volume, scoped to `project_id`.
/// Matches delete_for_volume_chapters.
pub fn count_for_volume_chapters(
    connection: &Connection,
    project_id: &str,
    volume_id: &str,
) -> Result<i64, AppError> {
    let count: i64 = connection.query_row(
        "SELECT COUNT(*) FROM relationships r
         WHERE r.project_id = ?1
           AND (
                (r.source_type = ?3 AND r.source_id IN (
                    SELECT id FROM chapters WHERE volume_id = ?2 AND project_id = ?1
                ))
                OR (r.target_type = ?3 AND r.target_id IN (
                    SELECT id FROM chapters WHERE volume_id = ?2 AND project_id = ?1
                ))
           )",
        params![project_id, volume_id, ENTITY_TYPE_CHAPTER],
        |row| row.get(0),
    )?;
    Ok(count)
}

/// Delete relationships touching any chapter in the volume, scoped to `project_id`.
pub fn delete_for_volume_chapters(
    connection: &Connection,
    project_id: &str,
    volume_id: &str,
) -> Result<i64, AppError> {
    let deleted = connection.execute(
        "DELETE FROM relationships
         WHERE project_id = ?1
           AND (
                (source_type = ?3 AND source_id IN (
                    SELECT id FROM chapters WHERE volume_id = ?2 AND project_id = ?1
                ))
                OR (target_type = ?3 AND target_id IN (
                    SELECT id FROM chapters WHERE volume_id = ?2 AND project_id = ?1
                ))
           )",
        params![project_id, volume_id, ENTITY_TYPE_CHAPTER],
    )?;
    Ok(deleted as i64)
}

fn map_relationship(row: &rusqlite::Row<'_>) -> Result<Relationship, rusqlite::Error> {
    Ok(Relationship {
        id: row.get(0)?,
        project_id: row.get(1)?,
        source_type: row.get(2)?,
        source_id: row.get(3)?,
        target_type: row.get(4)?,
        target_id: row.get(5)?,
        relationship_type: row.get(6)?,
        description: row.get(7)?,
        created_at: row.get(8)?,
    })
}

fn map_entry_summary(
    row: &rusqlite::Row<'_>,
    offset: usize,
) -> Result<KnowledgeEntrySummary, rusqlite::Error> {
    Ok(KnowledgeEntrySummary {
        id: row.get(offset)?,
        project_id: row.get(offset + 1)?,
        type_id: row.get(offset + 2)?,
        name: row.get(offset + 3)?,
        summary: row.get(offset + 4)?,
        custom_fields: row.get(offset + 5)?,
        created_at: row.get(offset + 6)?,
        updated_at: row.get(offset + 7)?,
    })
}

fn map_chapter_summary(
    row: &rusqlite::Row<'_>,
    offset: usize,
) -> Result<ChapterSummary, rusqlite::Error> {
    let status_raw: String = row.get(offset + 6)?;
    let status = ChapterStatus::parse(&status_raw).ok_or_else(|| {
        rusqlite::Error::FromSqlConversionFailure(
            offset + 6,
            rusqlite::types::Type::Text,
            Box::new(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                format!("invalid chapter status: {status_raw}"),
            )),
        )
    })?;

    Ok(ChapterSummary {
        id: row.get(offset)?,
        project_id: row.get(offset + 1)?,
        volume_id: row.get(offset + 2)?,
        parent_id: row.get(offset + 3)?,
        title: row.get(offset + 4)?,
        sort_order: row.get(offset + 5)?,
        status,
        word_count: row.get(offset + 7)?,
        created_at: row.get(offset + 8)?,
        updated_at: row.get(offset + 9)?,
    })
}

fn map_entry_relationship_view(
    row: &rusqlite::Row<'_>,
    focus_entry_id: &str,
) -> Result<EntryRelationshipView, rusqlite::Error> {
    let source_id: String = row.get(3)?;
    let direction = if source_id == focus_entry_id {
        RELATIONSHIP_DIRECTION_OUTGOING
    } else {
        RELATIONSHIP_DIRECTION_INCOMING
    };
    Ok(EntryRelationshipView {
        id: row.get(0)?,
        project_id: row.get(1)?,
        source_type: row.get(2)?,
        source_id,
        target_type: row.get(4)?,
        target_id: row.get(5)?,
        relationship_type: row.get(6)?,
        description: row.get(7)?,
        created_at: row.get(8)?,
        direction: direction.to_string(),
        source_entry: map_entry_summary(row, 9)?,
        target_entry: map_entry_summary(row, 17)?,
    })
}

enum FocusEndpoint<'a> {
    Chapter(&'a str),
    Entry(&'a str),
}

fn map_chapter_entry_relationship_view(
    row: &rusqlite::Row<'_>,
    focus: FocusEndpoint<'_>,
) -> Result<ChapterEntryRelationshipView, rusqlite::Error> {
    let source_type: String = row.get(2)?;
    let source_id: String = row.get(3)?;
    let direction = match focus {
        FocusEndpoint::Chapter(chapter_id) => {
            if source_type == ENTITY_TYPE_CHAPTER && source_id == chapter_id {
                RELATIONSHIP_DIRECTION_OUTGOING
            } else {
                RELATIONSHIP_DIRECTION_INCOMING
            }
        }
        FocusEndpoint::Entry(entry_id) => {
            if source_type == ENTITY_TYPE_KNOWLEDGE_ENTRY && source_id == entry_id {
                RELATIONSHIP_DIRECTION_OUTGOING
            } else {
                RELATIONSHIP_DIRECTION_INCOMING
            }
        }
    };
    Ok(ChapterEntryRelationshipView {
        id: row.get(0)?,
        project_id: row.get(1)?,
        source_type,
        source_id,
        target_type: row.get(4)?,
        target_id: row.get(5)?,
        relationship_type: row.get(6)?,
        description: row.get(7)?,
        created_at: row.get(8)?,
        direction: direction.to_string(),
        chapter: map_chapter_summary(row, 9)?,
        entry: map_entry_summary(row, 19)?,
    })
}
