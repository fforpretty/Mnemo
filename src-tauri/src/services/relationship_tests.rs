use rusqlite::Connection;

use crate::db;
use crate::error::AppError;
use crate::models::{
    BUILTIN_CHARACTER_ID, CreateEntryRelationshipInput, CreateKnowledgeEntryInput,
    CreateProjectInput, CreateTagInput, ProjectStatus, RELATIONSHIP_DIRECTION_INCOMING,
    RELATIONSHIP_DIRECTION_OUTGOING, UpdateRelationshipInput,
};
use crate::repositories::{knowledge_entry_tag_repository, relationship_repository};
use crate::services::{
    knowledge_entry_service, project_service, relationship_service, tag_service,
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

#[test]
fn entry_relationship_crud_and_directions() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let alice = seed_entry(&connection, &project_id, "Alice");
    let bob = seed_entry(&connection, &project_id, "Bob");

    let created = relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice.clone(),
            target_entry_id: bob.clone(),
            relationship_type: "  related_to  ".to_string(),
            description: Some(" friends ".to_string()),
        },
    )
    .expect("create");
    assert_eq!(created.relationship_type, "related_to");
    assert_eq!(created.description, "friends");
    assert_eq!(created.source_id, alice);
    assert_eq!(created.target_id, bob);
    assert_eq!(created.direction, RELATIONSHIP_DIRECTION_OUTGOING);
    assert_eq!(created.source_entry.name, "Alice");
    assert_eq!(created.target_entry.name, "Bob");

    let from_alice =
        relationship_service::list_entry_relationships(&connection, &alice).expect("alice list");
    assert_eq!(from_alice.len(), 1);
    assert_eq!(from_alice[0].direction, RELATIONSHIP_DIRECTION_OUTGOING);

    let from_bob =
        relationship_service::list_entry_relationships(&connection, &bob).expect("bob list");
    assert_eq!(from_bob.len(), 1);
    assert_eq!(from_bob[0].direction, RELATIONSHIP_DIRECTION_INCOMING);
    assert_eq!(from_bob[0].id, created.id);

    let reverse = relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: bob.clone(),
            target_entry_id: alice.clone(),
            relationship_type: "knows".to_string(),
            description: None,
        },
    )
    .expect("reverse");

    let both =
        relationship_service::list_entry_relationships(&connection, &alice).expect("both dirs");
    assert_eq!(both.len(), 2);
    assert!(both.iter().any(|row| row.direction == RELATIONSHIP_DIRECTION_OUTGOING));
    assert!(both.iter().any(|row| row.direction == RELATIONSHIP_DIRECTION_INCOMING));

    let updated = relationship_service::update_relationship(
        &connection,
        UpdateRelationshipInput {
            id: created.id.clone(),
            relationship_type: " mentors ".to_string(),
            description: "updated".to_string(),
        },
    )
    .expect("update");
    assert_eq!(updated.relationship_type, "mentors");
    assert_eq!(updated.description, "updated");
    assert_eq!(updated.source_id, alice);
    assert_eq!(updated.target_id, bob);
    assert_eq!(updated.project_id, project_id);

    relationship_service::delete_relationship(&connection, &created.id).expect("delete");
    relationship_service::delete_relationship(&connection, &reverse.id).expect("delete reverse");
    assert!(
        relationship_service::list_entry_relationships(&connection, &alice)
            .expect("empty")
            .is_empty()
    );
}

#[test]
fn missing_entry_or_relationship_returns_not_found() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let alice = seed_entry(&connection, &project_id, "Alice");

    let missing_target = relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice.clone(),
            target_entry_id: "missing".to_string(),
            relationship_type: "related_to".to_string(),
            description: None,
        },
    )
    .expect_err("missing target");
    assert!(matches!(missing_target, AppError::NotFound(_)));

    let missing_source = relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: "missing".to_string(),
            target_entry_id: alice,
            relationship_type: "related_to".to_string(),
            description: None,
        },
    )
    .expect_err("missing source");
    assert!(matches!(missing_source, AppError::NotFound(_)));

    let list_err =
        relationship_service::list_entry_relationships(&connection, "missing").expect_err("list");
    assert!(matches!(list_err, AppError::NotFound(_)));

    let update_err = relationship_service::update_relationship(
        &connection,
        UpdateRelationshipInput {
            id: "missing".to_string(),
            relationship_type: "x".to_string(),
            description: "".to_string(),
        },
    )
    .expect_err("update");
    assert!(matches!(update_err, AppError::NotFound(_)));

    let delete_err =
        relationship_service::delete_relationship(&connection, "missing").expect_err("delete");
    assert!(matches!(delete_err, AppError::NotFound(_)));
}

#[test]
fn business_constraints_for_entry_relationships() {
    let connection = setup();
    let project_a = seed_project(&connection, "A");
    let project_b = seed_project(&connection, "B");
    let alice = seed_entry(&connection, &project_a, "Alice");
    let bob = seed_entry(&connection, &project_a, "Bob");
    let other = seed_entry(&connection, &project_b, "Other");

    let cross = relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice.clone(),
            target_entry_id: other,
            relationship_type: "related_to".to_string(),
            description: None,
        },
    )
    .expect_err("cross project");
    assert!(matches!(cross, AppError::Validation(_)));

    let self_link = relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice.clone(),
            target_entry_id: alice.clone(),
            relationship_type: "related_to".to_string(),
            description: None,
        },
    )
    .expect_err("self");
    assert!(matches!(self_link, AppError::Validation(_)));

    let empty_type = relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice.clone(),
            target_entry_id: bob.clone(),
            relationship_type: "   ".to_string(),
            description: None,
        },
    )
    .expect_err("empty type");
    assert!(matches!(empty_type, AppError::Validation(_)));

    relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice.clone(),
            target_entry_id: bob.clone(),
            relationship_type: "related_to".to_string(),
            description: None,
        },
    )
    .expect("first");

    let duplicate = relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice.clone(),
            target_entry_id: bob.clone(),
            relationship_type: "related_to".to_string(),
            description: Some("again".to_string()),
        },
    )
    .expect_err("duplicate");
    assert!(matches!(duplicate, AppError::Validation(_)));

    relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice,
            target_entry_id: bob,
            relationship_type: "rivals".to_string(),
            description: None,
        },
    )
    .expect("different type");
}

#[test]
fn archived_project_allows_read_but_rejects_writes() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let alice = seed_entry(&connection, &project_id, "Alice");
    let bob = seed_entry(&connection, &project_id, "Bob");
    let created = relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice.clone(),
            target_entry_id: bob.clone(),
            relationship_type: "related_to".to_string(),
            description: None,
        },
    )
    .expect("create");

    project_service::archive_project(&connection, &project_id).expect("archive");

    let listed =
        relationship_service::list_entry_relationships(&connection, &alice).expect("list");
    assert_eq!(listed.len(), 1);

    let create_err = relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice,
            target_entry_id: bob,
            relationship_type: "knows".to_string(),
            description: None,
        },
    )
    .expect_err("create archived");
    assert!(matches!(create_err, AppError::Validation(_)));

    let update_err = relationship_service::update_relationship(
        &connection,
        UpdateRelationshipInput {
            id: created.id.clone(),
            relationship_type: "mentors".to_string(),
            description: "".to_string(),
        },
    )
    .expect_err("update archived");
    assert!(matches!(update_err, AppError::Validation(_)));

    let delete_err =
        relationship_service::delete_relationship(&connection, &created.id).expect_err("delete");
    assert!(matches!(delete_err, AppError::Validation(_)));
}

#[test]
fn update_unique_conflict_and_endpoints_immutable() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let alice = seed_entry(&connection, &project_id, "Alice");
    let bob = seed_entry(&connection, &project_id, "Bob");

    let first = relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice.clone(),
            target_entry_id: bob.clone(),
            relationship_type: "related_to".to_string(),
            description: None,
        },
    )
    .expect("first");
    let second = relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice.clone(),
            target_entry_id: bob.clone(),
            relationship_type: "rivals".to_string(),
            description: None,
        },
    )
    .expect("second");

    let conflict = relationship_service::update_relationship(
        &connection,
        UpdateRelationshipInput {
            id: second.id,
            relationship_type: "related_to".to_string(),
            description: "".to_string(),
        },
    )
    .expect_err("unique conflict");
    assert!(matches!(conflict, AppError::Validation(_)));

    let updated = relationship_service::update_relationship(
        &connection,
        UpdateRelationshipInput {
            id: first.id.clone(),
            relationship_type: "mentors".to_string(),
            description: "note".to_string(),
        },
    )
    .expect("update");
    assert_eq!(updated.source_id, alice);
    assert_eq!(updated.target_id, bob);
    assert_eq!(updated.project_id, project_id);
}

#[test]
fn entry_delete_preview_and_cleanup_relationships() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let alice = seed_entry(&connection, &project_id, "Alice");
    let bob = seed_entry(&connection, &project_id, "Bob");
    let carol = seed_entry(&connection, &project_id, "Carol");

    relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice.clone(),
            target_entry_id: bob.clone(),
            relationship_type: "related_to".to_string(),
            description: None,
        },
    )
    .expect("out");
    relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: carol.clone(),
            target_entry_id: alice.clone(),
            relationship_type: "knows".to_string(),
            description: None,
        },
    )
    .expect("in");
    relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: bob.clone(),
            target_entry_id: carol.clone(),
            relationship_type: "rivals".to_string(),
            description: None,
        },
    )
    .expect("unrelated");

    let tag = tag_service::create_tag(
        &connection,
        CreateTagInput {
            project_id: project_id.clone(),
            name: "faction".to_string(),
        },
    )
    .expect("tag");
    tag_service::attach_tag_to_entry(&connection, &alice, &tag.id).expect("attach");

    let preview =
        knowledge_entry_service::preview_delete_knowledge_entry(&connection, &alice).expect("preview");
    assert_eq!(preview.name, "Alice");
    assert_eq!(preview.relationship_count, 2);

    knowledge_entry_service::delete_knowledge_entry(&connection, &alice).expect("delete");

    assert_eq!(
        relationship_repository::count_for_knowledge_entry(&connection, &alice).expect("alice rels"),
        0
    );
    assert_eq!(
        relationship_repository::count_for_knowledge_entry(&connection, &bob).expect("bob rels"),
        1
    );
    assert!(
        !knowledge_entry_tag_repository::link_exists(&connection, &alice, &tag.id).expect("tag link")
    );
    assert!(
        tag_service::list_tags(&connection, &project_id)
            .expect("tags")
            .iter()
            .any(|row| row.id == tag.id)
    );
}

#[test]
fn archived_project_rejects_entry_delete_and_keeps_relationships() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let alice = seed_entry(&connection, &project_id, "Alice");
    let bob = seed_entry(&connection, &project_id, "Bob");
    relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice.clone(),
            target_entry_id: bob,
            relationship_type: "related_to".to_string(),
            description: None,
        },
    )
    .expect("create");

    project_service::archive_project(&connection, &project_id).expect("archive");
    let err = knowledge_entry_service::delete_knowledge_entry(&connection, &alice)
        .expect_err("archived delete");
    assert!(matches!(err, AppError::Validation(_)));
    assert_eq!(
        relationship_repository::count_for_knowledge_entry(&connection, &alice).expect("kept"),
        1
    );
}
