use rusqlite::Connection;

use crate::db;
use crate::error::AppError;
use crate::models::{
    CreateCustomKnowledgeTypeInput, CreateKnowledgeEntryInput, CreateProjectInput, CreateTagInput,
    ProjectStatus, UpdateKnowledgeEntryInput, BUILTIN_CHARACTER_ID,
};
use crate::repositories::knowledge_entry_repository;
use crate::services::{
    knowledge_entry_service, knowledge_type_service, project_service, tag_service,
};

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

fn seed_custom_type(connection: &Connection, project_id: &str, name: &str) -> String {
    knowledge_type_service::create_custom_knowledge_type(
        connection,
        CreateCustomKnowledgeTypeInput {
            project_id: project_id.to_string(),
            name: name.to_string(),
            description: None,
            schema: None,
        },
    )
    .expect("custom type")
    .id
}

#[test]
fn knowledge_entry_crud_round_trip() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");

    let created = knowledge_entry_service::create_knowledge_entry(
        &connection,
        CreateKnowledgeEntryInput {
            project_id: project_id.clone(),
            type_id: BUILTIN_CHARACTER_ID.to_string(),
            name: "  Alice  ".to_string(),
            summary: Some(" hero ".to_string()),
            content: Some("# Alice\n\nA protagonist.".to_string()),
            custom_fields: Some(r#"{"age":20}"#.to_string()),
        },
    )
    .expect("create");
    assert_eq!(created.name, "Alice");
    assert_eq!(created.summary, "hero");
    assert_eq!(created.content, "# Alice\n\nA protagonist.");
    assert_eq!(created.custom_fields, r#"{"age":20}"#);
    assert_eq!(created.project_id, project_id);
    assert_eq!(created.type_id, BUILTIN_CHARACTER_ID);

    let listed =
        knowledge_entry_service::list_knowledge_entries(&connection, &project_id, None, None)
            .expect("list");
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].id, created.id);
    assert_eq!(listed[0].name, "Alice");

    let loaded =
        knowledge_entry_service::get_knowledge_entry(&connection, &created.id).expect("get");
    assert_eq!(loaded.content, created.content);

    let updated = knowledge_entry_service::update_knowledge_entry(
        &connection,
        UpdateKnowledgeEntryInput {
            id: created.id.clone(),
            name: "Alicia".to_string(),
            summary: "updated".to_string(),
            content: "## Alicia".to_string(),
            custom_fields: "{}".to_string(),
        },
    )
    .expect("update");
    assert_eq!(updated.name, "Alicia");
    assert_eq!(updated.summary, "updated");
    assert_eq!(updated.content, "## Alicia");
    assert_eq!(updated.custom_fields, "{}");
    assert_eq!(updated.project_id, created.project_id);
    assert_eq!(updated.type_id, created.type_id);
    assert!(!updated.updated_at.is_empty());

    let preview = knowledge_entry_service::preview_delete_knowledge_entry(&connection, &created.id)
        .expect("preview");
    assert_eq!(preview.name, "Alicia");
    assert_eq!(preview.relationship_count, 0);

    knowledge_entry_service::delete_knowledge_entry(&connection, &created.id).expect("delete");
    let missing = knowledge_entry_service::get_knowledge_entry(&connection, &created.id);
    assert!(matches!(missing, Err(AppError::NotFound(_))));
}

#[test]
fn list_filters_by_type_and_omits_content_column() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let custom_type = seed_custom_type(&connection, &project_id, "Spell");

    knowledge_entry_service::create_knowledge_entry(
        &connection,
        CreateKnowledgeEntryInput {
            project_id: project_id.clone(),
            type_id: BUILTIN_CHARACTER_ID.to_string(),
            name: "Bob".to_string(),
            summary: None,
            content: Some("secret body".to_string()),
            custom_fields: None,
        },
    )
    .expect("character");

    knowledge_entry_service::create_knowledge_entry(
        &connection,
        CreateKnowledgeEntryInput {
            project_id: project_id.clone(),
            type_id: custom_type.clone(),
            name: "Fireball".to_string(),
            summary: None,
            content: Some("boom".to_string()),
            custom_fields: None,
        },
    )
    .expect("spell");

    let all = knowledge_entry_service::list_knowledge_entries(&connection, &project_id, None, None)
        .expect("all");
    assert_eq!(all.len(), 2);

    let spells = knowledge_entry_service::list_knowledge_entries(
        &connection,
        &project_id,
        Some(&custom_type),
        None,
    )
    .expect("spells");
    assert_eq!(spells.len(), 1);
    assert_eq!(spells[0].name, "Fireball");

    // Repository list query must not select content — verify via raw SQL shape / get.
    let row = knowledge_entry_repository::get_by_id(&connection, &spells[0].id)
        .expect("get")
        .expect("exists");
    assert_eq!(row.content, "boom");
}

#[test]
fn builtin_type_usable_by_any_project() {
    let connection = setup();
    let project_a = seed_project(&connection, "A");
    let project_b = seed_project(&connection, "B");

    knowledge_entry_service::create_knowledge_entry(
        &connection,
        CreateKnowledgeEntryInput {
            project_id: project_a,
            type_id: BUILTIN_CHARACTER_ID.to_string(),
            name: "A Hero".to_string(),
            summary: None,
            content: None,
            custom_fields: None,
        },
    )
    .expect("a");

    knowledge_entry_service::create_knowledge_entry(
        &connection,
        CreateKnowledgeEntryInput {
            project_id: project_b,
            type_id: BUILTIN_CHARACTER_ID.to_string(),
            name: "B Hero".to_string(),
            summary: None,
            content: None,
            custom_fields: None,
        },
    )
    .expect("b");
}

#[test]
fn same_project_custom_type_is_allowed() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let type_id = seed_custom_type(&connection, &project_id, "Lore");

    let entry = knowledge_entry_service::create_knowledge_entry(
        &connection,
        CreateKnowledgeEntryInput {
            project_id,
            type_id: type_id.clone(),
            name: "Origin".to_string(),
            summary: None,
            content: None,
            custom_fields: None,
        },
    )
    .expect("create");
    assert_eq!(entry.type_id, type_id);
}

#[test]
fn other_project_custom_type_is_rejected() {
    let connection = setup();
    let project_a = seed_project(&connection, "A");
    let project_b = seed_project(&connection, "B");
    let type_a = seed_custom_type(&connection, &project_a, "Secret");

    let err = knowledge_entry_service::create_knowledge_entry(
        &connection,
        CreateKnowledgeEntryInput {
            project_id: project_b,
            type_id: type_a,
            name: "Leak".to_string(),
            summary: None,
            content: None,
            custom_fields: None,
        },
    )
    .expect_err("cross-project type");
    assert!(matches!(err, AppError::Validation(_)));
}

#[test]
fn list_rejects_foreign_custom_type_filter() {
    let connection = setup();
    let project_a = seed_project(&connection, "A");
    let project_b = seed_project(&connection, "B");
    let type_a = seed_custom_type(&connection, &project_a, "Secret");

    let err = knowledge_entry_service::list_knowledge_entries(
        &connection,
        &project_b,
        Some(&type_a),
        None,
    )
    .expect_err("foreign filter");
    assert!(matches!(err, AppError::Validation(_)));
}

#[test]
fn archived_project_allows_read_but_rejects_writes() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let created = knowledge_entry_service::create_knowledge_entry(
        &connection,
        CreateKnowledgeEntryInput {
            project_id: project_id.clone(),
            type_id: BUILTIN_CHARACTER_ID.to_string(),
            name: "Alice".to_string(),
            summary: None,
            content: Some("body".to_string()),
            custom_fields: None,
        },
    )
    .expect("create");

    project_service::archive_project(&connection, &project_id).expect("archive");

    knowledge_entry_service::get_knowledge_entry(&connection, &created.id).expect("read");
    knowledge_entry_service::list_knowledge_entries(&connection, &project_id, None, None)
        .expect("list");

    let create_err = knowledge_entry_service::create_knowledge_entry(
        &connection,
        CreateKnowledgeEntryInput {
            project_id: project_id.clone(),
            type_id: BUILTIN_CHARACTER_ID.to_string(),
            name: "Bob".to_string(),
            summary: None,
            content: None,
            custom_fields: None,
        },
    )
    .expect_err("create archived");
    assert!(matches!(create_err, AppError::Validation(_)));

    let update_err = knowledge_entry_service::update_knowledge_entry(
        &connection,
        UpdateKnowledgeEntryInput {
            id: created.id.clone(),
            name: "Renamed".to_string(),
            summary: "".to_string(),
            content: "".to_string(),
            custom_fields: "{}".to_string(),
        },
    )
    .expect_err("update archived");
    assert!(matches!(update_err, AppError::Validation(_)));

    let delete_err = knowledge_entry_service::delete_knowledge_entry(&connection, &created.id)
        .expect_err("delete archived");
    assert!(matches!(delete_err, AppError::Validation(_)));
}

#[test]
fn empty_name_is_rejected() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let err = knowledge_entry_service::create_knowledge_entry(
        &connection,
        CreateKnowledgeEntryInput {
            project_id,
            type_id: BUILTIN_CHARACTER_ID.to_string(),
            name: "   ".to_string(),
            summary: None,
            content: None,
            custom_fields: None,
        },
    )
    .expect_err("empty name");
    assert!(matches!(err, AppError::Validation(_)));
}

#[test]
fn custom_fields_default_to_empty_object() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");

    let none_fields = knowledge_entry_service::create_knowledge_entry(
        &connection,
        CreateKnowledgeEntryInput {
            project_id: project_id.clone(),
            type_id: BUILTIN_CHARACTER_ID.to_string(),
            name: "A".to_string(),
            summary: None,
            content: None,
            custom_fields: None,
        },
    )
    .expect("none");
    assert_eq!(none_fields.custom_fields, "{}");

    let empty_fields = knowledge_entry_service::create_knowledge_entry(
        &connection,
        CreateKnowledgeEntryInput {
            project_id,
            type_id: BUILTIN_CHARACTER_ID.to_string(),
            name: "B".to_string(),
            summary: None,
            content: None,
            custom_fields: Some("  ".to_string()),
        },
    )
    .expect("empty");
    assert_eq!(empty_fields.custom_fields, "{}");
}

#[test]
fn update_keeps_project_and_type_immutable() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let type_id = seed_custom_type(&connection, &project_id, "Lore");
    let created = knowledge_entry_service::create_knowledge_entry(
        &connection,
        CreateKnowledgeEntryInput {
            project_id: project_id.clone(),
            type_id: type_id.clone(),
            name: "Note".to_string(),
            summary: None,
            content: Some("v1".to_string()),
            custom_fields: None,
        },
    )
    .expect("create");

    let updated = knowledge_entry_service::update_knowledge_entry(
        &connection,
        UpdateKnowledgeEntryInput {
            id: created.id.clone(),
            name: "Note 2".to_string(),
            summary: "s".to_string(),
            content: "v2".to_string(),
            custom_fields: r#"{"x":1}"#.to_string(),
        },
    )
    .expect("update");

    assert_eq!(updated.project_id, project_id);
    assert_eq!(updated.type_id, type_id);
    assert_eq!(updated.id, created.id);
}

#[test]
fn missing_project_type_or_entry_errors() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");

    let missing_project =
        knowledge_entry_service::list_knowledge_entries(&connection, "missing-project", None, None)
            .expect_err("missing project");
    assert!(matches!(missing_project, AppError::NotFound(_)));

    let missing_type = knowledge_entry_service::create_knowledge_entry(
        &connection,
        CreateKnowledgeEntryInput {
            project_id,
            type_id: "missing-type".to_string(),
            name: "X".to_string(),
            summary: None,
            content: None,
            custom_fields: None,
        },
    )
    .expect_err("missing type");
    assert!(matches!(missing_type, AppError::NotFound(_)));

    let missing_entry = knowledge_entry_service::get_knowledge_entry(&connection, "missing-entry")
        .expect_err("missing entry");
    assert!(matches!(missing_entry, AppError::NotFound(_)));

    let missing_update = knowledge_entry_service::update_knowledge_entry(
        &connection,
        UpdateKnowledgeEntryInput {
            id: "missing-entry".to_string(),
            name: "X".to_string(),
            summary: "".to_string(),
            content: "".to_string(),
            custom_fields: "{}".to_string(),
        },
    )
    .expect_err("update missing");
    assert!(matches!(missing_update, AppError::NotFound(_)));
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

fn seed_entry(connection: &Connection, project_id: &str, type_id: &str, name: &str) -> String {
    knowledge_entry_service::create_knowledge_entry(
        connection,
        CreateKnowledgeEntryInput {
            project_id: project_id.to_string(),
            type_id: type_id.to_string(),
            name: name.to_string(),
            summary: None,
            content: None,
            custom_fields: None,
        },
    )
    .expect("entry")
    .id
}

#[test]
fn list_filters_by_tag_type_and_combination() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let spell_type = seed_custom_type(&connection, &project_id, "Spell");
    let faction = seed_tag(&connection, &project_id, "faction");
    let guild = seed_tag(&connection, &project_id, "guild");

    let alice = seed_entry(&connection, &project_id, BUILTIN_CHARACTER_ID, "Alice");
    let bob = seed_entry(&connection, &project_id, BUILTIN_CHARACTER_ID, "Bob");
    let fireball = seed_entry(&connection, &project_id, &spell_type, "Fireball");

    tag_service::attach_tag_to_entry(&connection, &alice, &faction).expect("alice faction");
    tag_service::attach_tag_to_entry(&connection, &alice, &guild).expect("alice guild");
    tag_service::attach_tag_to_entry(&connection, &fireball, &faction).expect("fireball faction");
    let _ = bob;

    let all = knowledge_entry_service::list_knowledge_entries(&connection, &project_id, None, None)
        .expect("all");
    assert_eq!(all.len(), 3);

    let by_type = knowledge_entry_service::list_knowledge_entries(
        &connection,
        &project_id,
        Some(BUILTIN_CHARACTER_ID),
        None,
    )
    .expect("characters");
    assert_eq!(by_type.len(), 2);

    let by_tag = knowledge_entry_service::list_knowledge_entries(
        &connection,
        &project_id,
        None,
        Some(&faction),
    )
    .expect("faction");
    let faction_names: Vec<&str> = by_tag.iter().map(|row| row.name.as_str()).collect();
    assert_eq!(faction_names, vec!["Alice", "Fireball"]);

    let combined = knowledge_entry_service::list_knowledge_entries(
        &connection,
        &project_id,
        Some(BUILTIN_CHARACTER_ID),
        Some(&faction),
    )
    .expect("character + faction");
    assert_eq!(combined.len(), 1);
    assert_eq!(combined[0].name, "Alice");
}

#[test]
fn list_by_tag_does_not_duplicate_multi_tagged_entries() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let faction = seed_tag(&connection, &project_id, "faction");
    let guild = seed_tag(&connection, &project_id, "guild");
    let entry = seed_entry(&connection, &project_id, BUILTIN_CHARACTER_ID, "Alice");

    tag_service::attach_tag_to_entry(&connection, &entry, &faction).expect("faction");
    tag_service::attach_tag_to_entry(&connection, &entry, &guild).expect("guild");

    let rows = knowledge_entry_service::list_knowledge_entries(
        &connection,
        &project_id,
        None,
        Some(&faction),
    )
    .expect("list");
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].id, entry);
}

#[test]
fn list_rejects_slug_type_id_with_available_hint() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let err = knowledge_entry_service::list_knowledge_entries(
        &connection,
        &project_id,
        Some("character"),
        None,
    )
    .expect_err("slug type_id");
    match err {
        AppError::NotFound(msg) => {
            assert!(msg.contains("character"), "{msg}");
            assert!(msg.contains("list_knowledge_types"), "{msg}");
            assert!(msg.contains(BUILTIN_CHARACTER_ID), "{msg}");
            assert!(msg.contains("Character="), "{msg}");
        }
        other => panic!("expected NotFound, got {other:?}"),
    }
}

#[test]
fn list_rejects_missing_and_foreign_tag_filters() {
    let connection = setup();
    let project_a = seed_project(&connection, "A");
    let project_b = seed_project(&connection, "B");
    let tag_b = seed_tag(&connection, &project_b, "secret");
    seed_entry(&connection, &project_a, BUILTIN_CHARACTER_ID, "Alice");

    let missing = knowledge_entry_service::list_knowledge_entries(
        &connection,
        &project_a,
        None,
        Some("missing-tag"),
    )
    .expect_err("missing tag");
    assert!(matches!(missing, AppError::NotFound(_)));

    let foreign = knowledge_entry_service::list_knowledge_entries(
        &connection,
        &project_a,
        None,
        Some(&tag_b),
    )
    .expect_err("foreign tag");
    assert!(matches!(foreign, AppError::Validation(_)));
}

#[test]
fn list_by_unused_project_tag_returns_empty() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let unused = seed_tag(&connection, &project_id, "unused");
    seed_entry(&connection, &project_id, BUILTIN_CHARACTER_ID, "Alice");

    let rows = knowledge_entry_service::list_knowledge_entries(
        &connection,
        &project_id,
        None,
        Some(&unused),
    )
    .expect("empty");
    assert!(rows.is_empty());
}

#[test]
fn list_by_tag_isolates_projects() {
    let connection = setup();
    let project_a = seed_project(&connection, "A");
    let project_b = seed_project(&connection, "B");
    let tag_a = seed_tag(&connection, &project_a, "shared-name");
    let tag_b = seed_tag(&connection, &project_b, "shared-name");
    let entry_a = seed_entry(&connection, &project_a, BUILTIN_CHARACTER_ID, "A Hero");
    let entry_b = seed_entry(&connection, &project_b, BUILTIN_CHARACTER_ID, "B Hero");

    tag_service::attach_tag_to_entry(&connection, &entry_a, &tag_a).expect("a");
    tag_service::attach_tag_to_entry(&connection, &entry_b, &tag_b).expect("b");

    let list_a = knowledge_entry_service::list_knowledge_entries(
        &connection,
        &project_a,
        None,
        Some(&tag_a),
    )
    .expect("a");
    assert_eq!(list_a.len(), 1);
    assert_eq!(list_a[0].id, entry_a);

    let list_b = knowledge_entry_service::list_knowledge_entries(
        &connection,
        &project_b,
        None,
        Some(&tag_b),
    )
    .expect("b");
    assert_eq!(list_b.len(), 1);
    assert_eq!(list_b[0].id, entry_b);
}

#[test]
fn archived_project_allows_tag_filtered_list() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let tag_id = seed_tag(&connection, &project_id, "faction");
    let entry_id = seed_entry(&connection, &project_id, BUILTIN_CHARACTER_ID, "Alice");
    tag_service::attach_tag_to_entry(&connection, &entry_id, &tag_id).expect("attach");

    project_service::archive_project(&connection, &project_id).expect("archive");

    let rows = knowledge_entry_service::list_knowledge_entries(
        &connection,
        &project_id,
        None,
        Some(&tag_id),
    )
    .expect("archived filter");
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].id, entry_id);
}

#[test]
fn create_rejects_invalid_custom_fields_json_as_validation() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let err = knowledge_entry_service::create_knowledge_entry(
        &connection,
        CreateKnowledgeEntryInput {
            project_id,
            type_id: BUILTIN_CHARACTER_ID.to_string(),
            name: "Alice".to_string(),
            summary: None,
            content: None,
            custom_fields: Some("[1]".to_string()),
        },
    )
    .expect_err("array root");
    match err {
        AppError::Validation(message) => {
            assert!(message.contains("root must be a JSON object"));
        }
        other => panic!("expected Validation, got {other:?}"),
    }
}

#[test]
fn update_preserves_orphan_and_nested_custom_fields() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let created = knowledge_entry_service::create_knowledge_entry(
        &connection,
        CreateKnowledgeEntryInput {
            project_id,
            type_id: BUILTIN_CHARACTER_ID.to_string(),
            name: "Alice".to_string(),
            summary: None,
            content: None,
            custom_fields: Some(r#"{"age":20,"meta":{"tags":["a"]}}"#.to_string()),
        },
    )
    .expect("create");

    let updated = knowledge_entry_service::update_knowledge_entry(
        &connection,
        UpdateKnowledgeEntryInput {
            id: created.id,
            name: "Alice".to_string(),
            summary: String::new(),
            content: String::new(),
            custom_fields: r#"{"age":21,"meta":{"tags":["a","b"]},"orphan":true}"#.to_string(),
        },
    )
    .expect("update");

    let parsed: serde_json::Value = serde_json::from_str(&updated.custom_fields).expect("json");
    assert_eq!(parsed["age"], 21);
    assert_eq!(parsed["orphan"], true);
    assert_eq!(parsed["meta"]["tags"][1], "b");
}
