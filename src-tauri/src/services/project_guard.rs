use rusqlite::Connection;

use crate::error::AppError;
use crate::models::ProjectStatus;
use crate::repositories::project_repository;

pub fn require_writable_project(connection: &Connection, project_id: &str) -> Result<(), AppError> {
    let project = project_repository::get_by_id(connection, project_id)?
        .ok_or_else(|| AppError::NotFound(format!("project not found: {project_id}")))?;
    if matches!(project.status, ProjectStatus::Archived) {
        return Err(AppError::Validation(
            "archived projects cannot be modified".to_string(),
        ));
    }
    Ok(())
}

pub fn require_existing_project(connection: &Connection, project_id: &str) -> Result<(), AppError> {
    project_repository::get_by_id(connection, project_id)?
        .ok_or_else(|| AppError::NotFound(format!("project not found: {project_id}")))?;
    Ok(())
}
