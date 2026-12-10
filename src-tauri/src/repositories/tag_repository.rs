use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppError;
use crate::models::Tag;

pub fn list_by_project(connection: &Connection, project_id: &str) -> Result<Vec<Tag>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, project_id, name, created_at
         FROM tags
         WHERE project_id = ?1
         ORDER BY name ASC, created_at ASC",
    )?;
    let rows = statement.query_map([project_id], map_tag)?;
    let mut tags = Vec::new();
    for row in rows {
        tags.push(row?);
    }
    Ok(tags)
}

pub fn get_by_id(connection: &Connection, id: &str) -> Result<Option<Tag>, AppError> {
    connection
        .query_row(
            "SELECT id, project_id, name, created_at
             FROM tags
             WHERE id = ?1",
            [id],
            map_tag,
        )
        .optional()
        .map_err(AppError::from)
}

pub fn insert(connection: &Connection, tag: &Tag) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO tags (id, project_id, name, created_at)
         VALUES (?1, ?2, ?3, ?4)",
        params![tag.id, tag.project_id, tag.name, tag.created_at],
    )?;
    Ok(())
}

pub fn update_name(connection: &Connection, id: &str, name: &str) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE tags SET name = ?2 WHERE id = ?1",
        params![id, name],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("tag not found: {id}")));
    }
    Ok(())
}

pub fn delete(connection: &Connection, id: &str) -> Result<(), AppError> {
    let changed = connection.execute("DELETE FROM tags WHERE id = ?1", [id])?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("tag not found: {id}")));
    }
    Ok(())
}

pub fn count_entries_for_tag(connection: &Connection, tag_id: &str) -> Result<i64, AppError> {
    let count: i64 = connection.query_row(
        "SELECT COUNT(*) FROM knowledge_entry_tags WHERE tag_id = ?1",
        [tag_id],
        |row| row.get(0),
    )?;
    Ok(count)
}

fn map_tag(row: &rusqlite::Row<'_>) -> Result<Tag, rusqlite::Error> {
    Ok(Tag {
        id: row.get(0)?,
        project_id: row.get(1)?,
        name: row.get(2)?,
        created_at: row.get(3)?,
    })
}
