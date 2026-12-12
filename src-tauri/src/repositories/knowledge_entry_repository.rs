use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppError;
use crate::models::{KnowledgeEntry, KnowledgeEntrySummary};

pub fn list_by_project(
    connection: &Connection,
    project_id: &str,
    type_id: Option<&str>,
    tag_id: Option<&str>,
) -> Result<Vec<KnowledgeEntrySummary>, AppError> {
    match (type_id, tag_id) {
        (None, None) => {
            let mut statement = connection.prepare(
                "SELECT id, project_id, type_id, name, summary, custom_fields, created_at, updated_at
                 FROM knowledge_entries
                 WHERE project_id = ?1
                 ORDER BY name ASC, created_at ASC",
            )?;
            let rows = statement.query_map([project_id], map_summary)?;
            collect_summaries(rows)
        }
        (Some(type_id), None) => {
            let mut statement = connection.prepare(
                "SELECT id, project_id, type_id, name, summary, custom_fields, created_at, updated_at
                 FROM knowledge_entries
                 WHERE project_id = ?1 AND type_id = ?2
                 ORDER BY name ASC, created_at ASC",
            )?;
            let rows = statement.query_map(params![project_id, type_id], map_summary)?;
            collect_summaries(rows)
        }
        (None, Some(tag_id)) => {
            let mut statement = connection.prepare(
                "SELECT e.id, e.project_id, e.type_id, e.name, e.summary, e.custom_fields,
                        e.created_at, e.updated_at
                 FROM knowledge_entries e
                 WHERE e.project_id = ?1
                   AND EXISTS (
                        SELECT 1 FROM knowledge_entry_tags ket
                        WHERE ket.entry_id = e.id AND ket.tag_id = ?2
                   )
                 ORDER BY e.name ASC, e.created_at ASC",
            )?;
            let rows = statement.query_map(params![project_id, tag_id], map_summary)?;
            collect_summaries(rows)
        }
        (Some(type_id), Some(tag_id)) => {
            let mut statement = connection.prepare(
                "SELECT e.id, e.project_id, e.type_id, e.name, e.summary, e.custom_fields,
                        e.created_at, e.updated_at
                 FROM knowledge_entries e
                 WHERE e.project_id = ?1
                   AND e.type_id = ?2
                   AND EXISTS (
                        SELECT 1 FROM knowledge_entry_tags ket
                        WHERE ket.entry_id = e.id AND ket.tag_id = ?3
                   )
                 ORDER BY e.name ASC, e.created_at ASC",
            )?;
            let rows = statement.query_map(params![project_id, type_id, tag_id], map_summary)?;
            collect_summaries(rows)
        }
    }
}

pub fn get_by_id(connection: &Connection, id: &str) -> Result<Option<KnowledgeEntry>, AppError> {
    connection
        .query_row(
            "SELECT id, project_id, type_id, name, summary, content, custom_fields,
                    created_at, updated_at
             FROM knowledge_entries
             WHERE id = ?1",
            [id],
            map_entry,
        )
        .optional()
        .map_err(AppError::from)
}

pub fn insert(connection: &Connection, entry: &KnowledgeEntry) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO knowledge_entries (
            id, project_id, type_id, name, summary, content, custom_fields, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            entry.id,
            entry.project_id,
            entry.type_id,
            entry.name,
            entry.summary,
            entry.content,
            entry.custom_fields,
            entry.created_at,
            entry.updated_at
        ],
    )?;
    Ok(())
}

pub fn update(connection: &Connection, entry: &KnowledgeEntry) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE knowledge_entries
         SET name = ?2, summary = ?3, content = ?4, custom_fields = ?5, updated_at = ?6
         WHERE id = ?1",
        params![
            entry.id,
            entry.name,
            entry.summary,
            entry.content,
            entry.custom_fields,
            entry.updated_at
        ],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!(
            "knowledge entry not found: {}",
            entry.id
        )));
    }
    Ok(())
}

pub fn delete(connection: &Connection, id: &str) -> Result<(), AppError> {
    let changed = connection.execute("DELETE FROM knowledge_entries WHERE id = ?1", [id])?;
    if changed == 0 {
        return Err(AppError::NotFound(format!(
            "knowledge entry not found: {id}"
        )));
    }
    Ok(())
}

fn collect_summaries(
    rows: rusqlite::MappedRows<
        '_,
        impl FnMut(&rusqlite::Row<'_>) -> rusqlite::Result<KnowledgeEntrySummary>,
    >,
) -> Result<Vec<KnowledgeEntrySummary>, AppError> {
    let mut entries = Vec::new();
    for row in rows {
        entries.push(row?);
    }
    Ok(entries)
}

fn map_summary(row: &rusqlite::Row<'_>) -> rusqlite::Result<KnowledgeEntrySummary> {
    Ok(KnowledgeEntrySummary {
        id: row.get(0)?,
        project_id: row.get(1)?,
        type_id: row.get(2)?,
        name: row.get(3)?,
        summary: row.get(4)?,
        custom_fields: row.get(5)?,
        created_at: row.get(6)?,
        updated_at: row.get(7)?,
    })
}

fn map_entry(row: &rusqlite::Row<'_>) -> rusqlite::Result<KnowledgeEntry> {
    Ok(KnowledgeEntry {
        id: row.get(0)?,
        project_id: row.get(1)?,
        type_id: row.get(2)?,
        name: row.get(3)?,
        summary: row.get(4)?,
        content: row.get(5)?,
        custom_fields: row.get(6)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}
