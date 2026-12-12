use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppError;
use crate::models::{Project, ProjectStatus};

pub fn list_active(connection: &Connection) -> Result<Vec<Project>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, name, description, status, created_at, updated_at
         FROM projects
         WHERE status != 'archived'
         ORDER BY updated_at DESC, name ASC",
    )?;

    let rows = statement.query_map([], map_project)?;
    let mut projects = Vec::new();
    for row in rows {
        projects.push(row?);
    }
    Ok(projects)
}

pub fn list_all(connection: &Connection) -> Result<Vec<Project>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, name, description, status, created_at, updated_at
         FROM projects
         ORDER BY
           CASE status WHEN 'archived' THEN 1 ELSE 0 END ASC,
           updated_at DESC,
           name ASC",
    )?;

    let rows = statement.query_map([], map_project)?;
    let mut projects = Vec::new();
    for row in rows {
        projects.push(row?);
    }
    Ok(projects)
}

pub fn get_by_id(connection: &Connection, id: &str) -> Result<Option<Project>, AppError> {
    connection
        .query_row(
            "SELECT id, name, description, status, created_at, updated_at
             FROM projects
             WHERE id = ?1",
            [id],
            map_project,
        )
        .optional()
        .map_err(AppError::from)
}

pub fn insert(connection: &Connection, project: &Project) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO projects (id, name, description, status, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            project.id,
            project.name,
            project.description,
            project.status.as_str(),
            project.created_at,
            project.updated_at
        ],
    )?;
    Ok(())
}

pub fn update(connection: &Connection, project: &Project) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE projects
         SET name = ?2, description = ?3, status = ?4, updated_at = ?5
         WHERE id = ?1",
        params![
            project.id,
            project.name,
            project.description,
            project.status.as_str(),
            project.updated_at
        ],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!(
            "project not found: {}",
            project.id
        )));
    }
    Ok(())
}

pub fn archive(connection: &Connection, id: &str, updated_at: &str) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE projects
         SET status = 'archived', updated_at = ?2
         WHERE id = ?1",
        params![id, updated_at],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("project not found: {id}")));
    }
    Ok(())
}

pub fn delete(connection: &Connection, id: &str) -> Result<(), AppError> {
    let changed = connection.execute("DELETE FROM projects WHERE id = ?1", params![id])?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("project not found: {id}")));
    }
    Ok(())
}

fn map_project(row: &rusqlite::Row<'_>) -> rusqlite::Result<Project> {
    let status_raw: String = row.get(3)?;
    let status = ProjectStatus::parse(&status_raw).ok_or_else(|| {
        rusqlite::Error::FromSqlConversionFailure(
            3,
            rusqlite::types::Type::Text,
            Box::new(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                format!("invalid project status: {status_raw}"),
            )),
        )
    })?;

    Ok(Project {
        id: row.get(0)?,
        name: row.get(1)?,
        description: row.get(2)?,
        status,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
    })
}
