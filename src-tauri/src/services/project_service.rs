use rusqlite::Connection;
use uuid::Uuid;

use crate::error::AppError;
use crate::models::{CreateProjectInput, Project, ProjectStatus, UpdateProjectInput};
use crate::repositories::{
    project_repository, relationship_repository, relationship_suggestion_repository,
};
use crate::time_util::utc_now_iso;

pub fn list_projects(
    connection: &Connection,
    include_archived: bool,
) -> Result<Vec<Project>, AppError> {
    if include_archived {
        project_repository::list_all(connection)
    } else {
        project_repository::list_active(connection)
    }
}

pub fn get_project(connection: &Connection, id: &str) -> Result<Project, AppError> {
    project_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("project not found: {id}")))
}

pub fn create_project(
    connection: &Connection,
    input: CreateProjectInput,
) -> Result<Project, AppError> {
    let name = normalize_name(&input.name)?;
    let description = normalize_description(input.description.unwrap_or_default());
    let status = match input.status.unwrap_or(ProjectStatus::Active) {
        ProjectStatus::Archived => {
            return Err(AppError::Validation(
                "cannot create a project as archived".to_string(),
            ));
        }
        other => other,
    };

    let now = utc_now_iso();
    let project = Project {
        id: Uuid::new_v4().to_string(),
        name,
        description,
        status,
        created_at: now.clone(),
        updated_at: now,
    };

    let tx = connection.unchecked_transaction()?;
    project_repository::insert(&tx, &project)?;
    tx.commit()?;
    Ok(project)
}

pub fn update_project(
    connection: &Connection,
    input: UpdateProjectInput,
) -> Result<Project, AppError> {
    let existing = get_project(connection, &input.id)?;
    if !existing.status.is_editable() {
        return Err(AppError::Validation(
            "archived projects cannot be edited".to_string(),
        ));
    }
    if matches!(input.status, ProjectStatus::Archived) {
        return Err(AppError::Validation(
            "use archive_project to archive a project".to_string(),
        ));
    }

    let project = Project {
        id: existing.id,
        name: normalize_name(&input.name)?,
        description: normalize_description(input.description),
        status: input.status,
        created_at: existing.created_at,
        updated_at: utc_now_iso(),
    };

    let tx = connection.unchecked_transaction()?;
    project_repository::update(&tx, &project)?;
    tx.commit()?;
    Ok(project)
}

pub fn archive_project(connection: &Connection, id: &str) -> Result<Project, AppError> {
    let existing = get_project(connection, id)?;
    if matches!(existing.status, ProjectStatus::Archived) {
        return Err(AppError::Validation(
            "project is already archived".to_string(),
        ));
    }

    let updated_at = utc_now_iso();
    let tx = connection.unchecked_transaction()?;
    project_repository::archive(&tx, id, &updated_at)?;
    tx.commit()?;

    Ok(Project {
        status: ProjectStatus::Archived,
        updated_at,
        ..existing
    })
}

/// Permanently deletes a project and all project-scoped data.
/// Built-in global knowledge types are retained. Requires confirmation in the UI.
pub fn delete_project(connection: &Connection, id: &str) -> Result<(), AppError> {
    let _existing = get_project(connection, id)?;

    let tx = connection.unchecked_transaction()?;
    let still_there = project_repository::get_by_id(&tx, id)?
        .ok_or_else(|| AppError::NotFound(format!("project not found: {id}")))?;

    // Polymorphic relationships have no FK cascade.
    relationship_repository::delete_for_project(&tx, &still_there.id)?;
    // Suggestions also lack ON DELETE CASCADE (migration 0012).
    relationship_suggestion_repository::delete_for_project(&tx, &still_there.id)?;

    // Entry/tag junction rows cascade when entries or tags are deleted.
    tx.execute(
        "DELETE FROM knowledge_entries WHERE project_id = ?1",
        [&still_there.id],
    )?;
    tx.execute("DELETE FROM tags WHERE project_id = ?1", [&still_there.id])?;
    // Custom types only (`project_id IS NOT NULL`); builtins are global.
    tx.execute(
        "DELETE FROM knowledge_types WHERE project_id = ?1",
        [&still_there.id],
    )?;
    // Chapters cascade from volumes.
    tx.execute(
        "DELETE FROM volumes WHERE project_id = ?1",
        [&still_there.id],
    )?;
    project_repository::delete(&tx, &still_there.id)?;
    tx.commit()?;
    Ok(())
}

fn normalize_name(name: &str) -> Result<String, AppError> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("project name is required".to_string()));
    }
    Ok(trimmed.to_string())
}

fn normalize_description(description: String) -> String {
    description.trim().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    fn open_test_db() -> Connection {
        db::open_memory_migrated().expect("migrated sqlite")
    }

    #[test]
    fn create_list_update_and_archive_project() {
        let connection = open_test_db();

        let created = create_project(
            &connection,
            CreateProjectInput {
                name: "  Winter Road  ".to_string(),
                description: Some("  first draft  ".to_string()),
                status: Some(ProjectStatus::Active),
            },
        )
        .expect("create");

        assert_eq!(created.name, "Winter Road");
        assert_eq!(created.description, "first draft");
        assert_eq!(created.status, ProjectStatus::Active);

        let listed = list_projects(&connection, false).expect("list");
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].id, created.id);

        std::thread::sleep(std::time::Duration::from_millis(1100));

        let updated = update_project(
            &connection,
            UpdateProjectInput {
                id: created.id.clone(),
                name: "Winter Road Revised".to_string(),
                description: "second pass".to_string(),
                status: ProjectStatus::OnHold,
            },
        )
        .expect("update");

        assert_eq!(updated.name, "Winter Road Revised");
        assert_eq!(updated.status, ProjectStatus::OnHold);
        assert_ne!(updated.updated_at, created.updated_at);

        let archived = archive_project(&connection, &created.id).expect("archive");
        assert_eq!(archived.status, ProjectStatus::Archived);
        assert!(list_projects(&connection, false)
            .expect("list after archive")
            .is_empty());
        let with_archived = list_projects(&connection, true).expect("list including archived");
        assert_eq!(with_archived.len(), 1);
        assert_eq!(with_archived[0].status, ProjectStatus::Archived);

        let stored = get_project(&connection, &created.id).expect("get archived");
        assert_eq!(stored.status, ProjectStatus::Archived);
    }

    #[test]
    fn rejects_empty_name() {
        let connection = open_test_db();
        let error = create_project(
            &connection,
            CreateProjectInput {
                name: "   ".to_string(),
                description: None,
                status: None,
            },
        )
        .expect_err("empty name");
        assert!(matches!(error, AppError::Validation(_)));
    }

    #[test]
    fn delete_project_removes_row() {
        let connection = open_test_db();
        let created = create_project(
            &connection,
            CreateProjectInput {
                name: "To Delete".to_string(),
                description: None,
                status: None,
            },
        )
        .expect("create");

        delete_project(&connection, &created.id).expect("delete");
        let err = get_project(&connection, &created.id).expect_err("gone");
        assert!(matches!(err, AppError::NotFound(_)));
    }

    #[test]
    fn delete_project_clears_relationship_suggestions() {
        use crate::models::{
            RelationshipSuggestion, SUGGESTION_ORIGIN_LOCAL, SUGGESTION_STATUS_PENDING,
        };
        use crate::repositories::relationship_suggestion_repository;
        use crate::time_util::utc_now_iso;

        let connection = open_test_db();
        let created = create_project(
            &connection,
            CreateProjectInput {
                name: "Has Suggestions".to_string(),
                description: None,
                status: None,
            },
        )
        .expect("create");

        let now = utc_now_iso();
        relationship_suggestion_repository::insert(
            &connection,
            &RelationshipSuggestion {
                id: Uuid::new_v4().to_string(),
                project_id: created.id.clone(),
                focus_type: "knowledge_entry".into(),
                focus_id: Uuid::new_v4().to_string(),
                source_type: "knowledge_entry".into(),
                source_id: Uuid::new_v4().to_string(),
                target_type: "chapter".into(),
                target_id: Uuid::new_v4().to_string(),
                suggested_type: "related_to".into(),
                reason_code: "test".into(),
                reason_params: "{}".into(),
                score: 1.0,
                signals: "[]".into(),
                status: SUGGESTION_STATUS_PENDING.into(),
                origin: SUGGESTION_ORIGIN_LOCAL.into(),
                created_at: now.clone(),
                updated_at: now,
            },
        )
        .expect("insert suggestion");

        delete_project(&connection, &created.id).expect("delete with suggestions");
        let remaining: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM relationship_suggestions WHERE project_id = ?1",
                [&created.id],
                |row| row.get(0),
            )
            .expect("count");
        assert_eq!(remaining, 0);
        let err = get_project(&connection, &created.id).expect_err("gone");
        assert!(matches!(err, AppError::NotFound(_)));
    }
}
