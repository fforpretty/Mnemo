use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppError;
use crate::models::RelationshipSuggestion;

pub fn get_by_id(
    connection: &Connection,
    id: &str,
) -> Result<Option<RelationshipSuggestion>, AppError> {
    connection
        .query_row(
            "SELECT id, project_id, focus_type, focus_id, source_type, source_id,
                    target_type, target_id, suggested_type, reason_code, reason_params,
                    score, signals, status, origin, created_at, updated_at
             FROM relationship_suggestions
             WHERE id = ?1",
            [id],
            map_suggestion,
        )
        .optional()
        .map_err(AppError::from)
}

pub fn list_pending_for_project(
    connection: &Connection,
    project_id: &str,
) -> Result<Vec<RelationshipSuggestion>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, project_id, focus_type, focus_id, source_type, source_id,
                target_type, target_id, suggested_type, reason_code, reason_params,
                score, signals, status, origin, created_at, updated_at
         FROM relationship_suggestions
         WHERE project_id = ?1 AND status = 'pending'
         ORDER BY score DESC, updated_at DESC, id ASC",
    )?;
    let rows = statement.query_map(params![project_id], map_suggestion)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn list_pending_for_focus(
    connection: &Connection,
    focus_type: &str,
    focus_id: &str,
) -> Result<Vec<RelationshipSuggestion>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, project_id, focus_type, focus_id, source_type, source_id,
                target_type, target_id, suggested_type, reason_code, reason_params,
                score, signals, status, origin, created_at, updated_at
         FROM relationship_suggestions
         WHERE focus_type = ?1 AND focus_id = ?2 AND status = 'pending'
         ORDER BY score DESC, updated_at DESC, id ASC",
    )?;
    let rows = statement.query_map(params![focus_type, focus_id], map_suggestion)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn list_terminal_endpoint_keys_for_focus(
    connection: &Connection,
    focus_type: &str,
    focus_id: &str,
) -> Result<Vec<(String, String, String, String, String)>, AppError> {
    let mut statement = connection.prepare(
        "SELECT source_type, source_id, target_type, target_id, status
         FROM relationship_suggestions
         WHERE focus_type = ?1 AND focus_id = ?2
           AND status IN ('accepted', 'dismissed')",
    )?;
    let rows = statement.query_map(params![focus_type, focus_id], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
            row.get::<_, String>(3)?,
            row.get::<_, String>(4)?,
        ))
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn delete_pending_for_focus(
    connection: &Connection,
    focus_type: &str,
    focus_id: &str,
) -> Result<usize, AppError> {
    let changed = connection.execute(
        "DELETE FROM relationship_suggestions
         WHERE focus_type = ?1 AND focus_id = ?2 AND status = 'pending'",
        params![focus_type, focus_id],
    )?;
    Ok(changed)
}

/// Removes every suggestion for a project (any status). Needed before project hard-delete:
/// `relationship_suggestions.project_id` has no `ON DELETE CASCADE`.
pub fn delete_for_project(connection: &Connection, project_id: &str) -> Result<i64, AppError> {
    let changed = connection.execute(
        "DELETE FROM relationship_suggestions WHERE project_id = ?1",
        [project_id],
    )?;
    Ok(changed as i64)
}

pub fn insert(connection: &Connection, row: &RelationshipSuggestion) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO relationship_suggestions (
            id, project_id, focus_type, focus_id, source_type, source_id,
            target_type, target_id, suggested_type, reason_code, reason_params,
            score, signals, status, origin, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
        params![
            row.id,
            row.project_id,
            row.focus_type,
            row.focus_id,
            row.source_type,
            row.source_id,
            row.target_type,
            row.target_id,
            row.suggested_type,
            row.reason_code,
            row.reason_params,
            row.score,
            row.signals,
            row.status,
            row.origin,
            row.created_at,
            row.updated_at
        ],
    )?;
    Ok(())
}

pub fn set_status(
    connection: &Connection,
    id: &str,
    status: &str,
    updated_at: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE relationship_suggestions
         SET status = ?2, updated_at = ?3
         WHERE id = ?1",
        params![id, status, updated_at],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!(
            "relationship suggestion not found: {id}"
        )));
    }
    Ok(())
}

fn map_suggestion(row: &rusqlite::Row<'_>) -> rusqlite::Result<RelationshipSuggestion> {
    Ok(RelationshipSuggestion {
        id: row.get(0)?,
        project_id: row.get(1)?,
        focus_type: row.get(2)?,
        focus_id: row.get(3)?,
        source_type: row.get(4)?,
        source_id: row.get(5)?,
        target_type: row.get(6)?,
        target_id: row.get(7)?,
        suggested_type: row.get(8)?,
        reason_code: row.get(9)?,
        reason_params: row.get(10)?,
        score: row.get(11)?,
        signals: row.get(12)?,
        status: row.get(13)?,
        origin: row.get(14)?,
        created_at: row.get(15)?,
        updated_at: row.get(16)?,
    })
}
