use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppError;
use crate::models::{
    EntryRelationshipView, KnowledgeEntrySummary, Relationship, ENTITY_TYPE_KNOWLEDGE_ENTRY,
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

pub fn delete_for_knowledge_entry(connection: &Connection, entry_id: &str) -> Result<i64, AppError> {
    let deleted = connection.execute(
        "DELETE FROM relationships
         WHERE (source_type = ?2 AND source_id = ?1)
            OR (target_type = ?2 AND target_id = ?1)",
        params![entry_id, ENTITY_TYPE_KNOWLEDGE_ENTRY],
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
