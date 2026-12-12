use rusqlite::Connection;

use crate::db;
use crate::error::AppError;
use crate::models::{
    CreateProjectInput, CreateTagInput, ProjectStatus, RenameTagInput, BUILTIN_CHARACTER_ID,
};
use crate::repositories::tag_repository;
use crate::services::{project_service, tag_service};
use crate::time_util::utc_now_iso;

fn setup() -> Connection {
    db::open_memory_migrated().expect("migrated db")
}

fn seed_project(connection: &Connection, name: &str) -> String {
    project_service::create_project(
        connection,
        CreateProjectInput {
            name: name.to_string(),
            description: None,
            status: Some(ProjectStatus::Active),
        },
    )
    .expect("project")
    .id
}

fn seed_entry(connection: &Connection, project_id: &str, entry_id: &str) {
    let now = utc_now_iso();
    connection
        .execute(
            "INSERT INTO knowledge_entries (
                id, project_id, type_id, name, summary, content, custom_fields, created_at, updated_at
             ) VALUES (?1, ?2, ?3, 'Entry', '', '', '{}', ?4, ?4)",
            rusqlite::params![entry_id, project_id, BUILTIN_CHARACTER_ID, now],
        )
        .expect("seed entry");
}

fn link_entry_tag(connection: &Connection, entry_id: &str, tag_id: &str, project_id: &str) {
    connection
        .execute(
            "INSERT INTO knowledge_entry_tags (entry_id, tag_id, project_id, created_at)
             VALUES (?1, ?2, ?3, ?4)",
            rusqlite::params![entry_id, tag_id, project_id, utc_now_iso()],
        )
        .expect("link entry tag");
}

#[test]
fn tag_crud_round_trip() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");

    let created = tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id: project_id.clone(),
            name: "  faction  ".to_string(),
        },
    )
    .expect("create");
    assert_eq!(created.name, "faction");
    assert_eq!(created.project_id, project_id);

    let listed = tag_service::list_tags(&connection, &project_id).expect("list");
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].id, created.id);

    let renamed = tag_service::rename_tag(
        &connection,
        RenameTagInput {
            id: created.id.clone(),
            name: "  guild  ".to_string(),
        },
    )
    .expect("rename");
    assert_eq!(renamed.name, "guild");
    assert_eq!(renamed.project_id, project_id);

    let preview = tag_service::preview_delete_tag(&connection, &created.id).expect("preview");
    assert_eq!(preview.name, "guild");
    assert_eq!(preview.entry_count, 0);

    tag_service::delete_tag(&connection, &created.id).expect("delete");
    assert!(tag_repository::get_by_id(&connection, &created.id)
        .expect("get")
        .is_none());
}

#[test]
fn empty_name_is_rejected() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");

    let create_err = tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id: project_id.clone(),
            name: "   ".to_string(),
        },
    )
    .expect_err("empty create");
    assert!(matches!(create_err, AppError::Validation(_)));

    let tag = tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id,
            name: "ok".to_string(),
        },
    )
    .expect("create");

    let rename_err = tag_service::rename_tag(
        &connection,
        RenameTagInput {
            id: tag.id,
            name: " \t ".to_string(),
        },
    )
    .expect_err("empty rename");
    assert!(matches!(rename_err, AppError::Validation(_)));
}

#[test]
fn duplicate_name_same_project_rejected_case_sensitive() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");

    tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id: project_id.clone(),
            name: "Hero".to_string(),
        },
    )
    .expect("first");

    let dup = tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id: project_id.clone(),
            name: "Hero".to_string(),
        },
    )
    .expect_err("duplicate");
    assert!(matches!(dup, AppError::Validation(_)));

    let different_case = tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id,
            name: "hero".to_string(),
        },
    )
    .expect("case-sensitive allow");
    assert_eq!(different_case.name, "hero");
}

#[test]
fn same_name_allowed_across_projects() {
    let connection = setup();
    let project_a = seed_project(&connection, "A");
    let project_b = seed_project(&connection, "B");

    tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id: project_a,
            name: "Shared".to_string(),
        },
    )
    .expect("a");

    tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id: project_b,
            name: "Shared".to_string(),
        },
    )
    .expect("b");
}

#[test]
fn list_tags_isolates_same_name_tags_by_project() {
    let connection = setup();
    let project_a = seed_project(&connection, "A");
    let project_b = seed_project(&connection, "B");

    let tag_a = tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id: project_a.clone(),
            name: "Shared".to_string(),
        },
    )
    .expect("a");
    let tag_a_only = tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id: project_a.clone(),
            name: "OnlyA".to_string(),
        },
    )
    .expect("only a");
    let tag_b = tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id: project_b.clone(),
            name: "Shared".to_string(),
        },
    )
    .expect("b");

    let listed_a = tag_service::list_tags(&connection, &project_a).expect("list a");
    let listed_b = tag_service::list_tags(&connection, &project_b).expect("list b");

    assert_eq!(listed_a.len(), 2);
    assert!(listed_a.iter().all(|t| t.project_id == project_a));
    assert!(listed_a
        .iter()
        .any(|t| t.id == tag_a.id && t.name == "Shared"));
    assert!(listed_a.iter().any(|t| t.id == tag_a_only.id));
    assert!(listed_a.iter().all(|t| t.id != tag_b.id));

    assert_eq!(listed_b.len(), 1);
    assert_eq!(listed_b[0].id, tag_b.id);
    assert_eq!(listed_b[0].project_id, project_b);
    assert_eq!(listed_b[0].name, "Shared");
    assert!(listed_b
        .iter()
        .all(|t| t.id != tag_a.id && t.id != tag_a_only.id));
}

#[test]
fn rename_to_same_name_succeeds() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let tag = tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id,
            name: "faction".to_string(),
        },
    )
    .expect("create");

    let renamed = tag_service::rename_tag(
        &connection,
        RenameTagInput {
            id: tag.id.clone(),
            name: "faction".to_string(),
        },
    )
    .expect("rename to self");
    assert_eq!(renamed.id, tag.id);
    assert_eq!(renamed.name, "faction");
    assert_eq!(renamed.project_id, tag.project_id);
}

#[test]
fn rename_does_not_change_project_id() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let tag = tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id: project_id.clone(),
            name: "old".to_string(),
        },
    )
    .expect("create");

    let renamed = tag_service::rename_tag(
        &connection,
        RenameTagInput {
            id: tag.id,
            name: "new".to_string(),
        },
    )
    .expect("rename");
    assert_eq!(renamed.project_id, project_id);
}

#[test]
fn archived_project_allows_read_but_rejects_writes() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let tag = tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id: project_id.clone(),
            name: "faction".to_string(),
        },
    )
    .expect("create");

    project_service::archive_project(&connection, &project_id).expect("archive");

    let listed = tag_service::list_tags(&connection, &project_id).expect("list");
    assert_eq!(listed.len(), 1);

    let preview = tag_service::preview_delete_tag(&connection, &tag.id).expect("preview");
    assert_eq!(preview.name, "faction");

    let create_err = tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id: project_id.clone(),
            name: "other".to_string(),
        },
    )
    .expect_err("create archived");
    assert!(matches!(create_err, AppError::Validation(_)));

    let rename_err = tag_service::rename_tag(
        &connection,
        RenameTagInput {
            id: tag.id.clone(),
            name: "renamed".to_string(),
        },
    )
    .expect_err("rename archived");
    assert!(matches!(rename_err, AppError::Validation(_)));

    let delete_err = tag_service::delete_tag(&connection, &tag.id).expect_err("delete archived");
    assert!(matches!(delete_err, AppError::Validation(_)));
}

#[test]
fn preview_entry_count_and_delete_cascades_links() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let tag = tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id: project_id.clone(),
            name: "faction".to_string(),
        },
    )
    .expect("create");

    seed_entry(&connection, &project_id, "e1");
    seed_entry(&connection, &project_id, "e2");
    link_entry_tag(&connection, "e1", &tag.id, &project_id);
    link_entry_tag(&connection, "e2", &tag.id, &project_id);

    let preview = tag_service::preview_delete_tag(&connection, &tag.id).expect("preview");
    assert_eq!(preview.entry_count, 2);
    assert_eq!(preview.name, "faction");

    tag_service::delete_tag(&connection, &tag.id).expect("delete");

    let links: i64 = connection
        .query_row(
            "SELECT COUNT(*) FROM knowledge_entry_tags WHERE tag_id = ?1",
            [&tag.id],
            |row| row.get(0),
        )
        .expect("count links");
    assert_eq!(links, 0);

    let entries: i64 = connection
        .query_row("SELECT COUNT(*) FROM knowledge_entries", [], |row| {
            row.get(0)
        })
        .expect("entries remain");
    assert_eq!(entries, 2);
}

#[test]
fn missing_tag_returns_not_found() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let _ = project_id;

    let rename_err = tag_service::rename_tag(
        &connection,
        RenameTagInput {
            id: "missing".to_string(),
            name: "x".to_string(),
        },
    )
    .expect_err("rename missing");
    assert!(matches!(rename_err, AppError::NotFound(_)));

    let preview_err = tag_service::preview_delete_tag(&connection, "missing").expect_err("preview");
    assert!(matches!(preview_err, AppError::NotFound(_)));

    let delete_err = tag_service::delete_tag(&connection, "missing").expect_err("delete");
    assert!(matches!(delete_err, AppError::NotFound(_)));
}

#[test]
fn delete_rechecks_writable_project_inside_transaction() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let tag = tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id: project_id.clone(),
            name: "faction".to_string(),
        },
    )
    .expect("create");

    // Archive before delete: both the pre-tx and in-tx writable checks must reject.
    project_service::archive_project(&connection, &project_id).expect("archive");
    let err = tag_service::delete_tag(&connection, &tag.id).expect_err("blocked");
    assert!(matches!(err, AppError::Validation(_)));
    assert!(
        tag_repository::get_by_id(&connection, &tag.id)
            .expect("get")
            .is_some(),
        "tag must remain when delete is rejected"
    );
}

#[test]
fn list_rejects_missing_project() {
    let connection = setup();
    let err = tag_service::list_tags(&connection, "missing-project").expect_err("missing");
    assert!(matches!(err, AppError::NotFound(_)));
}
