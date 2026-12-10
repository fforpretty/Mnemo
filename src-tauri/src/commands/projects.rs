use std::sync::MutexGuard;

use rusqlite::Connection;
use tauri::State;

use crate::db::Db;
use crate::error::CommandError;
use crate::models::{CreateProjectInput, Project, ProjectStatus, UpdateProjectInput};
use crate::services::project_service;

fn lock_db<'a>(db: &'a State<'_, Db>) -> Result<MutexGuard<'a, Connection>, CommandError> {
    db.connection.lock().map_err(|error| CommandError {
        code: "DATABASE".to_string(),
        message: format!("database lock poisoned: {error}"),
    })
}

#[tauri::command]
pub fn list_projects(
    db: State<'_, Db>,
    include_archived: Option<bool>,
) -> Result<Vec<Project>, CommandError> {
    let connection = lock_db(&db)?;
    Ok(project_service::list_projects(
        &connection,
        include_archived.unwrap_or(false),
    )?)
}

#[tauri::command]
pub fn get_project(db: State<'_, Db>, id: String) -> Result<Project, CommandError> {
    let connection = lock_db(&db)?;
    Ok(project_service::get_project(&connection, &id)?)
}

#[tauri::command]
pub fn create_project(
    db: State<'_, Db>,
    name: String,
    description: Option<String>,
    status: Option<ProjectStatus>,
) -> Result<Project, CommandError> {
    let connection = lock_db(&db)?;
    Ok(project_service::create_project(
        &connection,
        CreateProjectInput {
            name,
            description,
            status,
        },
    )?)
}

#[tauri::command]
pub fn update_project(
    db: State<'_, Db>,
    id: String,
    name: String,
    description: String,
    status: ProjectStatus,
) -> Result<Project, CommandError> {
    let connection = lock_db(&db)?;
    Ok(project_service::update_project(
        &connection,
        UpdateProjectInput {
            id,
            name,
            description,
            status,
        },
    )?)
}

#[tauri::command]
pub fn archive_project(db: State<'_, Db>, id: String) -> Result<Project, CommandError> {
    let connection = lock_db(&db)?;
    Ok(project_service::archive_project(&connection, &id)?)
}
