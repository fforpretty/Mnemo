use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppError;
use crate::models::KnowledgeType;

pub fn list_for_project(
    connection: &Connection,
    project_id: &str,
) -> Result<Vec<KnowledgeType>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, project_id, name, description, is_builtin, schema, created_at
         FROM knowledge_types
         WHERE is_builtin = 1 OR project_id = ?1
         ORDER BY is_builtin DESC, name ASC",
    )?;
    let rows = statement.query_map([project_id], map_knowledge_type)?;
    let mut types = Vec::new();
    for row in rows {
        types.push(row?);
    }
    Ok(types)
}

pub fn get_by_id(connection: &Connection, id: &str) -> Result<Option<KnowledgeType>, AppError> {
    connection
        .query_row(
            "SELECT id, project_id, name, description, is_builtin, schema, created_at
             FROM knowledge_types
             WHERE id = ?1",
            [id],
            map_knowledge_type,
        )
        .optional()
        .map_err(AppError::from)
}

pub fn insert(connection: &Connection, knowledge_type: &KnowledgeType) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO knowledge_types (
            id, project_id, name, description, is_builtin, schema, created_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            knowledge_type.id,
            knowledge_type.project_id,
            knowledge_type.name,
            knowledge_type.description,
            bool_to_sql(knowledge_type.is_builtin),
            knowledge_type.schema,
            knowledge_type.created_at
        ],
    )?;
    Ok(())
}

pub fn update(connection: &Connection, knowledge_type: &KnowledgeType) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE knowledge_types
         SET name = ?2, description = ?3, schema = ?4
         WHERE id = ?1 AND is_builtin = 0",
        params![
            knowledge_type.id,
            knowledge_type.name,
            knowledge_type.description,
            knowledge_type.schema
        ],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!(
            "knowledge type not found: {}",
            knowledge_type.id
        )));
    }
    Ok(())
}

pub fn delete(connection: &Connection, id: &str) -> Result<(), AppError> {
    let changed = connection.execute(
        "DELETE FROM knowledge_types WHERE id = ?1 AND is_builtin = 0",
        [id],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!(
            "knowledge type not found: {id}"
        )));
    }
    Ok(())
}

pub fn count_entries_for_type(connection: &Connection, type_id: &str) -> Result<i64, AppError> {
    let count: i64 = connection.query_row(
        "SELECT COUNT(*) FROM knowledge_entries WHERE type_id = ?1",
        [type_id],
        |row| row.get(0),
    )?;
    Ok(count)
}

pub fn count_builtins(connection: &Connection) -> Result<i64, AppError> {
    let count: i64 = connection.query_row(
        "SELECT COUNT(*) FROM knowledge_types WHERE is_builtin = 1",
        [],
        |row| row.get(0),
    )?;
    Ok(count)
}

fn bool_to_sql(value: bool) -> i64 {
    if value {
        1
    } else {
        0
    }
}

fn map_knowledge_type(row: &rusqlite::Row<'_>) -> Result<KnowledgeType, rusqlite::Error> {
    let is_builtin_flag: i64 = row.get(4)?;
    Ok(KnowledgeType {
        id: row.get(0)?,
        project_id: row.get(1)?,
        name: row.get(2)?,
        description: row.get(3)?,
        is_builtin: is_builtin_flag != 0,
        schema: row.get(5)?,
        created_at: row.get(6)?,
    })
}
