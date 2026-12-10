use rusqlite::{params, Connection};

use crate::error::AppError;
use crate::models::Tag;

pub fn list_tags_for_entry(
    connection: &Connection,
    entry_id: &str,
) -> Result<Vec<Tag>, AppError> {
    let mut statement = connection.prepare(
        "SELECT t.id, t.project_id, t.name, t.created_at
         FROM tags t
         INNER JOIN knowledge_entry_tags ket ON ket.tag_id = t.id
         WHERE ket.entry_id = ?1
         ORDER BY t.name ASC, t.created_at ASC",
    )?;
    let rows = statement.query_map([entry_id], |row| {
        Ok(Tag {
            id: row.get(0)?,
            project_id: row.get(1)?,
            name: row.get(2)?,
            created_at: row.get(3)?,
        })
    })?;
    let mut tags = Vec::new();
    for row in rows {
        tags.push(row?);
    }
    Ok(tags)
}

pub fn link_exists(
    connection: &Connection,
    entry_id: &str,
    tag_id: &str,
) -> Result<bool, AppError> {
    let exists: i64 = connection.query_row(
        "SELECT EXISTS(
            SELECT 1 FROM knowledge_entry_tags
            WHERE entry_id = ?1 AND tag_id = ?2
         )",
        params![entry_id, tag_id],
        |row| row.get(0),
    )?;
    Ok(exists != 0)
}

pub fn insert_link(
    connection: &Connection,
    entry_id: &str,
    tag_id: &str,
    project_id: &str,
    created_at: &str,
) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO knowledge_entry_tags (entry_id, tag_id, project_id, created_at)
         VALUES (?1, ?2, ?3, ?4)",
        params![entry_id, tag_id, project_id, created_at],
    )?;
    Ok(())
}

pub fn delete_link(
    connection: &Connection,
    entry_id: &str,
    tag_id: &str,
) -> Result<(), AppError> {
    connection.execute(
        "DELETE FROM knowledge_entry_tags WHERE entry_id = ?1 AND tag_id = ?2",
        params![entry_id, tag_id],
    )?;
    Ok(())
}
