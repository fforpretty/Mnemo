use rusqlite::Connection;

use crate::db;
use crate::error::AppError;
use crate::models::{
    BUILTIN_CHARACTER_ID, CreateKnowledgeEntryInput, CreateProjectInput, CreateTagInput,
    ProjectStatus,
};
use crate::repositories::{knowledge_entry_tag_repository, tag_repository};
use crate::services::{knowledge_entry_service, project_service, tag_service};

fn count_links_for_entry(connection: &Connection, entry_id: &str) -> i64 {
    connection
        .query_row(
            "SELECT COUNT(*) FROM knowledge_entry_tags WHERE entry_id = ?1",
            [entry_id],
            |row| row.get(0),
        )
        .expect("count entry links")
}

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

fn seed_entry(connection: &Connection, project_id: &str, name: &str) -> String {
    knowledge_entry_service::create_knowledge_entry(
        connection,
        CreateKnowledgeEntryInput {
            project_id: project_id.to_string(),
            type_id: BUILTIN_CHARACTER_ID.to_string(),
            name: name.to_string(),
            summary: None,
            content: None,
            custom_fields: None,
        },
    )
    .expect("entry")
    .id
}

fn seed_tag(connection: &Connection, project_id: &str, name: &str) -> String {
    tag_service::create_tag(
        connection,
        CreateTagInput {
            project_id: project_id.to_string(),
            name: name.to_string(),
        },
    )
    .expect("tag")
    .id
}

#[test]
fn attach_list_and_detach_round_trip() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let entry_id = seed_entry(&connection, &project_id, "Alice");
    let tag_id = seed_tag(&connection, &project_id, "faction");

    tag_service::attach_tag_to_entry(&connection, &entry_id, &tag_id).expect("attach");

    let tags = tag_service::list_entry_tags(&connection, &entry_id).expect("list");
    assert_eq!(tags.len(), 1);
    assert_eq!(tags[0].id, tag_id);
    assert_eq!(tags[0].name, "faction");

    tag_service::detach_tag_from_entry(&connection, &entry_id, &tag_id).expect("detach");
    let tags = tag_service::list_entry_tags(&connection, &entry_id).expect("list empty");
    assert!(tags.is_empty());
}

#[test]
fn attach_is_idempotent() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let entry_id = seed_entry(&connection, &project_id, "Alice");
    let tag_id = seed_tag(&connection, &project_id, "faction");

    tag_service::attach_tag_to_entry(&connection, &entry_id, &tag_id).expect("first");
    tag_service::attach_tag_to_entry(&connection, &entry_id, &tag_id).expect("second");

    assert_eq!(count_links_for_entry(&connection, &entry_id), 1);
}

#[test]
fn detach_missing_link_is_idempotent() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let entry_id = seed_entry(&connection, &project_id, "Alice");
    let tag_id = seed_tag(&connection, &project_id, "faction");

    tag_service::detach_tag_from_entry(&connection, &entry_id, &tag_id).expect("noop detach");
    assert_eq!(count_links_for_entry(&connection, &entry_id), 0);
}

#[test]
fn missing_entry_or_tag_returns_not_found() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let entry_id = seed_entry(&connection, &project_id, "Alice");
    let tag_id = seed_tag(&connection, &project_id, "faction");

    let list_err = tag_service::list_entry_tags(&connection, "missing-entry").expect_err("list");
    assert!(matches!(list_err, AppError::NotFound(_)));

    let attach_entry_err =
        tag_service::attach_tag_to_entry(&connection, "missing-entry", &tag_id)
            .expect_err("attach missing entry");
    assert!(matches!(attach_entry_err, AppError::NotFound(_)));

    let attach_tag_err =
        tag_service::attach_tag_to_entry(&connection, &entry_id, "missing-tag")
            .expect_err("attach missing tag");
    assert!(matches!(attach_tag_err, AppError::NotFound(_)));

    let detach_entry_err =
        tag_service::detach_tag_from_entry(&connection, "missing-entry", &tag_id)
            .expect_err("detach missing entry");
    assert!(matches!(detach_entry_err, AppError::NotFound(_)));

    let detach_tag_err =
        tag_service::detach_tag_from_entry(&connection, &entry_id, "missing-tag")
            .expect_err("detach missing tag");
    assert!(matches!(detach_tag_err, AppError::NotFound(_)));
}

#[test]
fn cross_project_attach_and_detach_rejected() {
    let connection = setup();
    let project_a = seed_project(&connection, "A");
    let project_b = seed_project(&connection, "B");
    let entry_a = seed_entry(&connection, &project_a, "Alice");
    let tag_b = seed_tag(&connection, &project_b, "faction");

    let attach_err =
        tag_service::attach_tag_to_entry(&connection, &entry_a, &tag_b).expect_err("cross attach");
    assert!(matches!(attach_err, AppError::Validation(_)));
    assert_eq!(count_links_for_entry(&connection, &entry_a), 0);

    let detach_err =
        tag_service::detach_tag_from_entry(&connection, &entry_a, &tag_b).expect_err("cross detach");
    assert!(matches!(detach_err, AppError::Validation(_)));
}

#[test]
fn archived_project_allows_list_but_rejects_attach_and_detach() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let entry_id = seed_entry(&connection, &project_id, "Alice");
    let tag_id = seed_tag(&connection, &project_id, "faction");
    tag_service::attach_tag_to_entry(&connection, &entry_id, &tag_id).expect("attach");

    project_service::archive_project(&connection, &project_id).expect("archive");

    let tags = tag_service::list_entry_tags(&connection, &entry_id).expect("list archived");
    assert_eq!(tags.len(), 1);

    let attach_err = tag_service::attach_tag_to_entry(&connection, &entry_id, &tag_id)
        .expect_err("attach archived");
    assert!(matches!(attach_err, AppError::Validation(_)));

    let detach_err = tag_service::detach_tag_from_entry(&connection, &entry_id, &tag_id)
        .expect_err("detach archived");
    assert!(matches!(detach_err, AppError::Validation(_)));

    assert!(
        knowledge_entry_tag_repository::link_exists(&connection, &entry_id, &tag_id).expect("exists")
    );
}

#[test]
fn archived_project_rejects_new_attach() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let entry_id = seed_entry(&connection, &project_id, "Alice");
    let tag_id = seed_tag(&connection, &project_id, "faction");

    project_service::archive_project(&connection, &project_id).expect("archive");

    let err =
        tag_service::attach_tag_to_entry(&connection, &entry_id, &tag_id).expect_err("attach");
    assert!(matches!(err, AppError::Validation(_)));
    assert_eq!(count_links_for_entry(&connection, &entry_id), 0);
}

#[test]
fn list_returns_multiple_tags_sorted_by_name() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let entry_id = seed_entry(&connection, &project_id, "Alice");
    let tag_z = seed_tag(&connection, &project_id, "zeta");
    let tag_a = seed_tag(&connection, &project_id, "alpha");
    let tag_m = seed_tag(&connection, &project_id, "middle");

    tag_service::attach_tag_to_entry(&connection, &entry_id, &tag_z).expect("z");
    tag_service::attach_tag_to_entry(&connection, &entry_id, &tag_a).expect("a");
    tag_service::attach_tag_to_entry(&connection, &entry_id, &tag_m).expect("m");

    let tags = tag_service::list_entry_tags(&connection, &entry_id).expect("list");
    let names: Vec<&str> = tags.iter().map(|tag| tag.name.as_str()).collect();
    assert_eq!(names, vec!["alpha", "middle", "zeta"]);
}

#[test]
fn deleting_entry_or_tag_cascades_links() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let entry_1 = seed_entry(&connection, &project_id, "Alice");
    let entry_2 = seed_entry(&connection, &project_id, "Bob");
    let tag_1 = seed_tag(&connection, &project_id, "faction");
    let tag_2 = seed_tag(&connection, &project_id, "guild");

    tag_service::attach_tag_to_entry(&connection, &entry_1, &tag_1).expect("e1-t1");
    tag_service::attach_tag_to_entry(&connection, &entry_1, &tag_2).expect("e1-t2");
    tag_service::attach_tag_to_entry(&connection, &entry_2, &tag_1).expect("e2-t1");

    knowledge_entry_service::delete_knowledge_entry(&connection, &entry_1).expect("delete entry");
    assert_eq!(count_links_for_entry(&connection, &entry_1), 0);
    assert_eq!(
        tag_repository::count_entries_for_tag(&connection, &tag_1).expect("t1"),
        1
    );
    assert_eq!(
        tag_repository::count_entries_for_tag(&connection, &tag_2).expect("t2"),
        0
    );

    tag_service::delete_tag(&connection, &tag_1).expect("delete tag");
    assert_eq!(count_links_for_entry(&connection, &entry_2), 0);
    assert_eq!(
        tag_repository::count_entries_for_tag(&connection, &tag_1).expect("t1 gone"),
        0
    );
}

#[test]
fn attach_rechecks_same_project_and_writable_inside_transaction() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let entry_id = seed_entry(&connection, &project_id, "Alice");
    let tag_id = seed_tag(&connection, &project_id, "faction");

    project_service::archive_project(&connection, &project_id).expect("archive");
    let err =
        tag_service::attach_tag_to_entry(&connection, &entry_id, &tag_id).expect_err("blocked");
    assert!(matches!(err, AppError::Validation(_)));
    assert!(
        !knowledge_entry_tag_repository::link_exists(&connection, &entry_id, &tag_id)
            .expect("exists")
    );
}
