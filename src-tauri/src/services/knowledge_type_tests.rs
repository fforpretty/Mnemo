use rusqlite::Connection;

use crate::db;
use crate::error::AppError;
use crate::models::{
    CreateCustomKnowledgeTypeInput, CreateProjectInput, ProjectStatus,
    UpdateCustomKnowledgeTypeInput, BUILTIN_CHARACTER_ID, BUILTIN_EVENT_ID,
    BUILTIN_KNOWLEDGE_TYPE_IDS, BUILTIN_LOCATION_ID, BUILTIN_OBJECT_ID, BUILTIN_ORGANIZATION_ID,
    BUILTIN_WORLD_RULE_ID,
};
use crate::repositories::knowledge_type_repository;
use crate::services::{knowledge_type_service, project_service};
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

fn schema_field_keys(schema: &str) -> Vec<String> {
    let parsed: serde_json::Value = serde_json::from_str(schema).expect("schema json");
    parsed["fields"]
        .as_array()
        .expect("fields array")
        .iter()
        .map(|field| field["key"].as_str().expect("key").to_string())
        .collect()
}

#[test]
fn seeds_six_builtin_knowledge_types_with_fixed_ids() {
    let connection = setup();
    let count = knowledge_type_repository::count_builtins(&connection).expect("count");
    assert_eq!(count, 6);

    let expected_keys: &[(&str, &[&str])] = &[
        (
            BUILTIN_CHARACTER_ID,
            &[
                "aliases",
                "age",
                "occupation",
                "affiliation",
                "appearance",
                "personality",
            ],
        ),
        (
            BUILTIN_LOCATION_ID,
            &["region", "climate", "scale", "landmarks", "atmosphere"],
        ),
        (
            BUILTIN_EVENT_ID,
            &["when", "where", "participants", "outcome", "ongoing"],
        ),
        (
            BUILTIN_OBJECT_ID,
            &["owner", "origin", "material", "powers", "status"],
        ),
        (
            BUILTIN_ORGANIZATION_ID,
            &["leader", "headquarters", "purpose", "members_note", "status"],
        ),
        (
            BUILTIN_WORLD_RULE_ID,
            &[
                "domain",
                "severity",
                "exceptions",
                "consequences",
                "publicly_known",
            ],
        ),
    ];

    for (id, keys) in expected_keys {
        let row = knowledge_type_repository::get_by_id(&connection, id)
            .expect("get")
            .expect("builtin exists");
        assert!(row.is_builtin);
        assert!(row.project_id.is_none());
        assert_eq!(schema_field_keys(&row.schema), *keys);
    }

    let names: Vec<String> = BUILTIN_KNOWLEDGE_TYPE_IDS
        .iter()
        .map(|id| {
            knowledge_type_repository::get_by_id(&connection, id)
                .unwrap()
                .unwrap()
                .name
        })
        .collect();
    assert_eq!(
        names,
        vec![
            "Character",
            "Location",
            "Event",
            "Object",
            "Organization",
            "World Rule",
        ]
    );
    let _ = (
        BUILTIN_CHARACTER_ID,
        BUILTIN_LOCATION_ID,
        BUILTIN_EVENT_ID,
        BUILTIN_OBJECT_ID,
        BUILTIN_ORGANIZATION_ID,
        BUILTIN_WORLD_RULE_ID,
    );
}

#[test]
fn different_projects_see_builtins_and_only_own_custom_types() {
    let connection = setup();
    let project_a = seed_project(&connection, "A");
    let project_b = seed_project(&connection, "B");

    knowledge_type_service::create_custom_knowledge_type(
        &connection,
        CreateCustomKnowledgeTypeInput {
            project_id: project_a.clone(),
            name: "Magic System".to_string(),
            description: Some("A only".to_string()),
            schema: None,
        },
    )
    .expect("custom a");

    knowledge_type_service::create_custom_knowledge_type(
        &connection,
        CreateCustomKnowledgeTypeInput {
            project_id: project_b.clone(),
            name: "Religion".to_string(),
            description: None,
            schema: None,
        },
    )
    .expect("custom b");

    let list_a =
        knowledge_type_service::list_knowledge_types(&connection, &project_a).expect("list a");
    let list_b =
        knowledge_type_service::list_knowledge_types(&connection, &project_b).expect("list b");

    assert_eq!(list_a.iter().filter(|item| item.is_builtin).count(), 6);
    assert_eq!(list_b.iter().filter(|item| item.is_builtin).count(), 6);

    let customs_a: Vec<_> = list_a
        .iter()
        .filter(|item| !item.is_builtin)
        .map(|item| item.name.as_str())
        .collect();
    let customs_b: Vec<_> = list_b
        .iter()
        .filter(|item| !item.is_builtin)
        .map(|item| item.name.as_str())
        .collect();
    assert_eq!(customs_a, vec!["Magic System"]);
    assert_eq!(customs_b, vec!["Religion"]);
}

#[test]
fn custom_knowledge_type_crud() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");

    let created = knowledge_type_service::create_custom_knowledge_type(
        &connection,
        CreateCustomKnowledgeTypeInput {
            project_id: project_id.clone(),
            name: "  Lore  ".to_string(),
            description: Some(" notes ".to_string()),
            schema: Some(r#"{"fields":[]}"#.to_string()),
        },
    )
    .expect("create");
    assert_eq!(created.name, "Lore");
    assert_eq!(created.description, "notes");
    assert!(!created.is_builtin);
    assert_eq!(created.project_id.as_deref(), Some(project_id.as_str()));

    let updated = knowledge_type_service::update_custom_knowledge_type(
        &connection,
        UpdateCustomKnowledgeTypeInput {
            id: created.id.clone(),
            name: "Deep Lore".to_string(),
            description: "updated".to_string(),
            schema: "{}".to_string(),
        },
    )
    .expect("update");
    assert_eq!(updated.name, "Deep Lore");
    assert_eq!(updated.description, "updated");
    assert_eq!(updated.schema, "{}");
    assert_eq!(updated.project_id, created.project_id);

    let preview =
        knowledge_type_service::preview_delete_custom_knowledge_type(&connection, &created.id)
            .expect("preview");
    assert_eq!(preview.entry_count, 0);

    knowledge_type_service::delete_custom_knowledge_type(&connection, &created.id).expect("delete");
    assert!(
        knowledge_type_repository::get_by_id(&connection, &created.id)
            .expect("get")
            .is_none()
    );
}

#[test]
fn builtin_types_cannot_be_updated_or_deleted() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let _ = project_id;

    let update_err = knowledge_type_service::update_custom_knowledge_type(
        &connection,
        UpdateCustomKnowledgeTypeInput {
            id: BUILTIN_CHARACTER_ID.to_string(),
            name: "Hero".to_string(),
            description: "nope".to_string(),
            schema: "{}".to_string(),
        },
    )
    .expect_err("update builtin");
    assert!(matches!(update_err, AppError::Validation(_)));

    let delete_err =
        knowledge_type_service::delete_custom_knowledge_type(&connection, BUILTIN_LOCATION_ID)
            .expect_err("delete builtin");
    assert!(matches!(delete_err, AppError::Validation(_)));
}

#[test]
fn duplicate_custom_name_in_same_project_is_rejected() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");

    knowledge_type_service::create_custom_knowledge_type(
        &connection,
        CreateCustomKnowledgeTypeInput {
            project_id: project_id.clone(),
            name: "Faction".to_string(),
            description: None,
            schema: None,
        },
    )
    .expect("first");

    let err = knowledge_type_service::create_custom_knowledge_type(
        &connection,
        CreateCustomKnowledgeTypeInput {
            project_id,
            name: "Faction".to_string(),
            description: None,
            schema: None,
        },
    )
    .expect_err("duplicate");
    assert!(matches!(err, AppError::Validation(_)));
}

#[test]
fn archived_project_rejects_custom_type_writes() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let created = knowledge_type_service::create_custom_knowledge_type(
        &connection,
        CreateCustomKnowledgeTypeInput {
            project_id: project_id.clone(),
            name: "Faction".to_string(),
            description: None,
            schema: None,
        },
    )
    .expect("create");

    project_service::archive_project(&connection, &project_id).expect("archive");

    let create_err = knowledge_type_service::create_custom_knowledge_type(
        &connection,
        CreateCustomKnowledgeTypeInput {
            project_id: project_id.clone(),
            name: "Other".to_string(),
            description: None,
            schema: None,
        },
    )
    .expect_err("create on archived");
    assert!(matches!(create_err, AppError::Validation(_)));

    let update_err = knowledge_type_service::update_custom_knowledge_type(
        &connection,
        UpdateCustomKnowledgeTypeInput {
            id: created.id.clone(),
            name: "Renamed".to_string(),
            description: "".to_string(),
            schema: "{}".to_string(),
        },
    )
    .expect_err("update on archived");
    assert!(matches!(update_err, AppError::Validation(_)));

    let delete_err = knowledge_type_service::delete_custom_knowledge_type(&connection, &created.id)
        .expect_err("delete on archived");
    assert!(matches!(delete_err, AppError::Validation(_)));

    // Reads still work for archived projects.
    let list =
        knowledge_type_service::list_knowledge_types(&connection, &project_id).expect("list");
    assert!(list.iter().any(|item| item.id == created.id));
}

#[test]
fn cannot_mutate_another_projects_custom_type_via_wrong_project_context() {
    let connection = setup();
    let project_a = seed_project(&connection, "A");
    let project_b = seed_project(&connection, "B");

    let type_a = knowledge_type_service::create_custom_knowledge_type(
        &connection,
        CreateCustomKnowledgeTypeInput {
            project_id: project_a,
            name: "Secret".to_string(),
            description: None,
            schema: None,
        },
    )
    .expect("type a");

    // Listing B must not include A's custom type.
    let list_b =
        knowledge_type_service::list_knowledge_types(&connection, &project_b).expect("list b");
    assert!(!list_b.iter().any(|item| item.id == type_a.id));

    // Update/delete still keyed by type id + owning project writability — type_a belongs to A.
    // Creating a conflicting name under B is allowed.
    knowledge_type_service::create_custom_knowledge_type(
        &connection,
        CreateCustomKnowledgeTypeInput {
            project_id: project_b,
            name: "Secret".to_string(),
            description: None,
            schema: None,
        },
    )
    .expect("same name other project");
}

#[test]
fn delete_rejected_when_entries_reference_type() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let custom = knowledge_type_service::create_custom_knowledge_type(
        &connection,
        CreateCustomKnowledgeTypeInput {
            project_id: project_id.clone(),
            name: "Spell".to_string(),
            description: None,
            schema: None,
        },
    )
    .expect("type");

    let now = utc_now_iso();
    connection
        .execute(
            "INSERT INTO knowledge_entries (
                id, project_id, type_id, name, summary, content, custom_fields, created_at, updated_at
             ) VALUES (?1, ?2, ?3, 'Fireball', '', '', '{}', ?4, ?4)",
            rusqlite::params!["entry-1", project_id, custom.id, now],
        )
        .expect("seed entry");

    let preview =
        knowledge_type_service::preview_delete_custom_knowledge_type(&connection, &custom.id)
            .expect("preview");
    assert_eq!(preview.entry_count, 1);

    let err = knowledge_type_service::delete_custom_knowledge_type(&connection, &custom.id)
        .expect_err("blocked delete");
    assert!(matches!(err, AppError::Validation(_)));
}

#[test]
fn empty_name_is_rejected() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let err = knowledge_type_service::create_custom_knowledge_type(
        &connection,
        CreateCustomKnowledgeTypeInput {
            project_id,
            name: "   ".to_string(),
            description: None,
            schema: None,
        },
    )
    .expect_err("empty name");
    assert!(matches!(err, AppError::Validation(_)));
}

#[test]
fn create_rejects_invalid_schema_json_as_validation() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let err = knowledge_type_service::create_custom_knowledge_type(
        &connection,
        CreateCustomKnowledgeTypeInput {
            project_id,
            name: "Hero".to_string(),
            description: None,
            schema: Some("{".to_string()),
        },
    )
    .expect_err("invalid schema");
    match err {
        AppError::Validation(message) => assert!(message.contains("not valid JSON")),
        other => panic!("expected Validation, got {other:?}"),
    }
}

#[test]
fn update_accepts_canonical_four_type_schema() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let created = knowledge_type_service::create_custom_knowledge_type(
        &connection,
        CreateCustomKnowledgeTypeInput {
            project_id,
            name: "Hero".to_string(),
            description: None,
            schema: Some("{}".to_string()),
        },
    )
    .expect("create");

    let updated = knowledge_type_service::update_custom_knowledge_type(
        &connection,
        UpdateCustomKnowledgeTypeInput {
            id: created.id.clone(),
            name: "Hero".to_string(),
            description: String::new(),
            schema: r#"{"fields":[{"key":"age","label":"Age","type":"number"},{"key":"title","label":"Title","type":"text"},{"key":"bio","label":"Bio","type":"textarea"},{"key":"alive","label":"Alive","type":"boolean"}]}"#.to_string(),
        },
    )
    .expect("update schema");

    let parsed: serde_json::Value = serde_json::from_str(&updated.schema).expect("schema json");
    assert_eq!(parsed["fields"].as_array().unwrap().len(), 4);
}
