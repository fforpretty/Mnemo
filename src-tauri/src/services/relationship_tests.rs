use rusqlite::Connection;

use crate::db;
use crate::error::AppError;
use crate::models::{
    CreateChapterEntryRelationshipInput, CreateChapterInput, CreateEntryRelationshipInput,
    CreateKnowledgeEntryInput, CreateProjectInput, CreateTagInput, CreateVolumeInput,
    ProjectStatus, UpdateRelationshipInput, BUILTIN_CHARACTER_ID, RELATIONSHIP_DIRECTION_INCOMING,
    RELATIONSHIP_DIRECTION_OUTGOING,
};
use crate::repositories::{
    chapter_repository, knowledge_entry_repository, knowledge_entry_tag_repository,
    relationship_repository, volume_repository,
};
use crate::services::{
    chapter_service, knowledge_entry_service, project_service, relationship_service, tag_service,
    volume_service,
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

fn seed_volume_and_chapter(connection: &Connection, project_id: &str, title: &str) -> String {
    let volume = volume_service::create_volume(
        connection,
        CreateVolumeInput {
            project_id: project_id.to_string(),
            title: "I".to_string(),
            description: None,
        },
    )
    .expect("volume");
    chapter_service::create_chapter(
        connection,
        CreateChapterInput {
            project_id: project_id.to_string(),
            volume_id: volume.id,
            parent_id: None,
            title: title.to_string(),
        },
    )
    .expect("chapter")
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
    assert!(both
        .iter()
        .any(|row| row.direction == RELATIONSHIP_DIRECTION_OUTGOING));
    assert!(both
        .iter()
        .any(|row| row.direction == RELATIONSHIP_DIRECTION_INCOMING));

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

    let listed = relationship_service::list_entry_relationships(&connection, &alice).expect("list");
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

    let preview = knowledge_entry_service::preview_delete_knowledge_entry(&connection, &alice)
        .expect("preview");
    assert_eq!(preview.name, "Alice");
    assert_eq!(preview.relationship_count, 2);

    knowledge_entry_service::delete_knowledge_entry(&connection, &alice).expect("delete");

    assert_eq!(
        relationship_repository::count_for_knowledge_entry(&connection, &alice)
            .expect("alice rels"),
        0
    );
    assert_eq!(
        relationship_repository::count_for_knowledge_entry(&connection, &bob).expect("bob rels"),
        1
    );
    assert!(
        !knowledge_entry_tag_repository::link_exists(&connection, &alice, &tag.id)
            .expect("tag link")
    );
    assert!(tag_service::list_tags(&connection, &project_id)
        .expect("tags")
        .iter()
        .any(|row| row.id == tag.id));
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

#[test]
fn list_entry_chapter_relationships_directions_and_empty() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let chapter_id = seed_volume_and_chapter(&connection, &project_id, "Ch1");
    let entry_id = seed_entry(&connection, &project_id, "Alice");
    let other_entry = seed_entry(&connection, &project_id, "Bob");

    assert!(
        relationship_service::list_entry_chapter_relationships(&connection, &entry_id)
            .expect("empty")
            .is_empty()
    );

    relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_id.clone(),
            entry_id: entry_id.clone(),
            chapter_is_source: false,
            relationship_type: "appears_in".to_string(),
            description: None,
        },
    )
    .expect("entry鈫抍hapter");
    relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_id.clone(),
            entry_id: entry_id.clone(),
            chapter_is_source: true,
            relationship_type: "mentions".to_string(),
            description: None,
        },
    )
    .expect("chapter鈫抏ntry");
    // Entry鈫擡ntry must not appear in chapter list for entry.
    relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: entry_id.clone(),
            target_entry_id: other_entry,
            relationship_type: "related_to".to_string(),
            description: None,
        },
    )
    .expect("entry-entry");

    let listed = relationship_service::list_entry_chapter_relationships(&connection, &entry_id)
        .expect("list");
    assert_eq!(listed.len(), 2);
    let outgoing = listed
        .iter()
        .find(|row| row.direction == RELATIONSHIP_DIRECTION_OUTGOING)
        .expect("outgoing");
    assert_eq!(outgoing.source_type, "knowledge_entry");
    assert_eq!(outgoing.source_id, entry_id);
    assert_eq!(outgoing.target_type, "chapter");
    assert_eq!(outgoing.chapter.title, "Ch1");
    assert_eq!(outgoing.entry.name, "Alice");

    let incoming = listed
        .iter()
        .find(|row| row.direction == RELATIONSHIP_DIRECTION_INCOMING)
        .expect("incoming");
    assert_eq!(incoming.source_type, "chapter");
    assert_eq!(incoming.target_id, entry_id);

    let missing = relationship_service::list_entry_chapter_relationships(&connection, "missing")
        .expect_err("missing");
    assert!(matches!(missing, AppError::NotFound(_)));
}

#[test]
fn list_entry_chapter_relationships_archived_readable() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let chapter_id = seed_volume_and_chapter(&connection, &project_id, "Ch1");
    let entry_id = seed_entry(&connection, &project_id, "Alice");
    relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id,
            entry_id: entry_id.clone(),
            chapter_is_source: true,
            relationship_type: "mentions".to_string(),
            description: None,
        },
    )
    .expect("create");

    project_service::archive_project(&connection, &project_id).expect("archive");
    let listed = relationship_service::list_entry_chapter_relationships(&connection, &entry_id)
        .expect("archived read");
    assert_eq!(listed.len(), 1);
}

#[test]
fn chapter_entry_relationship_crud_and_directions() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let chapter_id = seed_volume_and_chapter(&connection, &project_id, "Ch1");
    let entry_id = seed_entry(&connection, &project_id, "Alice");

    let outgoing = relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_id.clone(),
            entry_id: entry_id.clone(),
            chapter_is_source: true,
            relationship_type: "  mentions  ".to_string(),
            description: Some(" briefly ".to_string()),
        },
    )
    .expect("chapter鈫抏ntry");
    assert_eq!(outgoing.relationship_type, "mentions");
    assert_eq!(outgoing.description, "briefly");
    assert_eq!(outgoing.source_type, "chapter");
    assert_eq!(outgoing.source_id, chapter_id);
    assert_eq!(outgoing.target_type, "knowledge_entry");
    assert_eq!(outgoing.target_id, entry_id);
    assert_eq!(outgoing.direction, RELATIONSHIP_DIRECTION_OUTGOING);
    assert_eq!(outgoing.chapter.title, "Ch1");
    assert_eq!(outgoing.entry.name, "Alice");

    let incoming = relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_id.clone(),
            entry_id: entry_id.clone(),
            chapter_is_source: false,
            relationship_type: "appears_in".to_string(),
            description: None,
        },
    )
    .expect("entry鈫抍hapter");
    assert_eq!(incoming.source_type, "knowledge_entry");
    assert_eq!(incoming.target_type, "chapter");
    assert_eq!(incoming.direction, RELATIONSHIP_DIRECTION_INCOMING);

    let listed =
        relationship_service::list_chapter_relationships(&connection, &chapter_id).expect("list");
    assert_eq!(listed.len(), 2);
    assert!(listed
        .iter()
        .any(|row| row.direction == RELATIONSHIP_DIRECTION_OUTGOING));
    assert!(listed
        .iter()
        .any(|row| row.direction == RELATIONSHIP_DIRECTION_INCOMING));

    // Entry鈫擡ntry list must not include chapter links (A2 behavior).
    assert!(
        relationship_service::list_entry_relationships(&connection, &entry_id)
            .expect("entry list")
            .is_empty()
    );

    let updated = relationship_service::update_chapter_entry_relationship(
        &connection,
        UpdateRelationshipInput {
            id: outgoing.id.clone(),
            relationship_type: " features ".to_string(),
            description: "updated".to_string(),
        },
    )
    .expect("update");
    assert_eq!(updated.relationship_type, "features");
    assert_eq!(updated.description, "updated");
    assert_eq!(updated.source_id, chapter_id);
    assert_eq!(updated.target_id, entry_id);

    // A2 update path rejects chapter-entry links.
    let a2_update_err = relationship_service::update_relationship(
        &connection,
        UpdateRelationshipInput {
            id: incoming.id.clone(),
            relationship_type: "x".to_string(),
            description: "".to_string(),
        },
    )
    .expect_err("a2 update");
    assert!(matches!(a2_update_err, AppError::Validation(_)));

    relationship_service::delete_relationship(&connection, &outgoing.id).expect("delete out");
    relationship_service::delete_relationship(&connection, &incoming.id).expect("delete in");
    assert!(
        relationship_service::list_chapter_relationships(&connection, &chapter_id)
            .expect("empty")
            .is_empty()
    );
}

#[test]
fn chapter_entry_business_constraints() {
    let connection = setup();
    let project_a = seed_project(&connection, "A");
    let project_b = seed_project(&connection, "B");
    let chapter_a = seed_volume_and_chapter(&connection, &project_a, "ChA");
    let entry_a = seed_entry(&connection, &project_a, "Alice");
    let entry_b = seed_entry(&connection, &project_b, "Other");

    let cross = relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_a.clone(),
            entry_id: entry_b,
            chapter_is_source: true,
            relationship_type: "mentions".to_string(),
            description: None,
        },
    )
    .expect_err("cross project");
    assert!(matches!(cross, AppError::Validation(_)));

    let empty_type = relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_a.clone(),
            entry_id: entry_a.clone(),
            chapter_is_source: true,
            relationship_type: "   ".to_string(),
            description: None,
        },
    )
    .expect_err("empty type");
    assert!(matches!(empty_type, AppError::Validation(_)));

    relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_a.clone(),
            entry_id: entry_a.clone(),
            chapter_is_source: true,
            relationship_type: "mentions".to_string(),
            description: None,
        },
    )
    .expect("first");

    let duplicate = relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_a.clone(),
            entry_id: entry_a.clone(),
            chapter_is_source: true,
            relationship_type: "mentions".to_string(),
            description: Some("again".to_string()),
        },
    )
    .expect_err("duplicate");
    assert!(matches!(duplicate, AppError::Validation(_)));

    // Reverse direction is a separate relationship.
    relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_a.clone(),
            entry_id: entry_a.clone(),
            chapter_is_source: false,
            relationship_type: "mentions".to_string(),
            description: None,
        },
    )
    .expect("reverse");

    // Same endpoints, different type allowed.
    relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_a,
            entry_id: entry_a,
            chapter_is_source: true,
            relationship_type: "features".to_string(),
            description: None,
        },
    )
    .expect("different type");
}

#[test]
fn chapter_entry_archived_allows_read_rejects_writes() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let chapter_id = seed_volume_and_chapter(&connection, &project_id, "Ch1");
    let entry_id = seed_entry(&connection, &project_id, "Alice");
    let created = relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_id.clone(),
            entry_id: entry_id.clone(),
            chapter_is_source: true,
            relationship_type: "mentions".to_string(),
            description: None,
        },
    )
    .expect("create");

    project_service::archive_project(&connection, &project_id).expect("archive");

    let listed =
        relationship_service::list_chapter_relationships(&connection, &chapter_id).expect("list");
    assert_eq!(listed.len(), 1);

    let create_err = relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_id.clone(),
            entry_id,
            chapter_is_source: false,
            relationship_type: "appears_in".to_string(),
            description: None,
        },
    )
    .expect_err("create archived");
    assert!(matches!(create_err, AppError::Validation(_)));

    let update_err = relationship_service::update_chapter_entry_relationship(
        &connection,
        UpdateRelationshipInput {
            id: created.id.clone(),
            relationship_type: "features".to_string(),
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
fn delete_chapter_subtree_cleans_relationships_and_preview_matches() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let volume = volume_service::create_volume(
        &connection,
        CreateVolumeInput {
            project_id: project_id.clone(),
            title: "I".to_string(),
            description: None,
        },
    )
    .expect("volume");
    let root = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume.id.clone(),
            parent_id: None,
            title: "Root".to_string(),
        },
    )
    .expect("root");
    let child = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume.id.clone(),
            parent_id: Some(root.id.clone()),
            title: "Child".to_string(),
        },
    )
    .expect("child");
    let grand = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume.id.clone(),
            parent_id: Some(child.id.clone()),
            title: "Grand".to_string(),
        },
    )
    .expect("grand");
    let sibling = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume.id.clone(),
            parent_id: None,
            title: "Sibling".to_string(),
        },
    )
    .expect("sibling");

    let alice = seed_entry(&connection, &project_id, "Alice");
    let bob = seed_entry(&connection, &project_id, "Bob");

    relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: child.id.clone(),
            entry_id: alice.clone(),
            chapter_is_source: true,
            relationship_type: "mentions".to_string(),
            description: None,
        },
    )
    .expect("child鈫抋lice");
    relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: grand.id.clone(),
            entry_id: bob.clone(),
            chapter_is_source: false,
            relationship_type: "appears_in".to_string(),
            description: None,
        },
    )
    .expect("bob鈫抔rand");
    let outside = relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: sibling.id.clone(),
            entry_id: alice.clone(),
            chapter_is_source: true,
            relationship_type: "mentions".to_string(),
            description: None,
        },
    )
    .expect("sibling outside");

    let preview = chapter_service::preview_delete_chapter(&connection, &child.id).expect("preview");
    assert_eq!(preview.chapter_count, 2);
    assert_eq!(preview.relationship_count, 2);
    assert_eq!(
        relationship_repository::count_for_chapter_subtree(&connection, &project_id, &child.id)
            .expect("count"),
        preview.relationship_count
    );

    chapter_service::delete_chapter(&connection, &child.id).expect("delete");

    assert!(relationship_service::list_chapter_relationships(&connection, &child.id).is_err());
    assert_eq!(
        relationship_repository::count_for_chapter_subtree(&connection, &project_id, &root.id)
            .expect("root leftover"),
        0
    );
    let sibling_rels =
        relationship_service::list_chapter_relationships(&connection, &sibling.id).expect("sib");
    assert_eq!(sibling_rels.len(), 1);
    assert_eq!(sibling_rels[0].id, outside.id);
}

#[test]
fn delete_volume_cleans_chapter_relationships_and_preview_matches() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let volume_a = volume_service::create_volume(
        &connection,
        CreateVolumeInput {
            project_id: project_id.clone(),
            title: "A".to_string(),
            description: None,
        },
    )
    .expect("vol a");
    let volume_b = volume_service::create_volume(
        &connection,
        CreateVolumeInput {
            project_id: project_id.clone(),
            title: "B".to_string(),
            description: None,
        },
    )
    .expect("vol b");

    let ch_a1 = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume_a.id.clone(),
            parent_id: None,
            title: "A1".to_string(),
        },
    )
    .expect("a1");
    let ch_a2 = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume_a.id.clone(),
            parent_id: Some(ch_a1.id.clone()),
            title: "A2".to_string(),
        },
    )
    .expect("a2");
    let ch_b = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume_b.id.clone(),
            parent_id: None,
            title: "B1".to_string(),
        },
    )
    .expect("b1");

    let alice = seed_entry(&connection, &project_id, "Alice");
    relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: ch_a1.id.clone(),
            entry_id: alice.clone(),
            chapter_is_source: true,
            relationship_type: "mentions".to_string(),
            description: None,
        },
    )
    .expect("a1");
    relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: ch_a2.id.clone(),
            entry_id: alice.clone(),
            chapter_is_source: false,
            relationship_type: "appears_in".to_string(),
            description: None,
        },
    )
    .expect("a2");
    let keep = relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: ch_b.id.clone(),
            entry_id: alice.clone(),
            chapter_is_source: true,
            relationship_type: "mentions".to_string(),
            description: None,
        },
    )
    .expect("b keep");

    let preview =
        volume_service::preview_delete_volume(&connection, &volume_a.id).expect("preview");
    assert_eq!(preview.chapter_count, 2);
    assert_eq!(preview.relationship_count, 2);
    assert_eq!(
        relationship_repository::count_for_volume_chapters(&connection, &project_id, &volume_a.id)
            .expect("count"),
        preview.relationship_count
    );

    volume_service::delete_volume(&connection, &volume_a.id).expect("delete");

    assert_eq!(
        relationship_repository::count_for_volume_chapters(&connection, &project_id, &volume_a.id)
            .expect("gone"),
        0
    );
    let kept =
        relationship_service::list_chapter_relationships(&connection, &ch_b.id).expect("kept");
    assert_eq!(kept.len(), 1);
    assert_eq!(kept[0].id, keep.id);
}

#[test]
fn chapter_delete_rejected_when_archived_keeps_relationships() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let chapter_id = seed_volume_and_chapter(&connection, &project_id, "Ch1");
    let entry_id = seed_entry(&connection, &project_id, "Alice");
    relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_id.clone(),
            entry_id,
            chapter_is_source: true,
            relationship_type: "mentions".to_string(),
            description: None,
        },
    )
    .expect("create");

    project_service::archive_project(&connection, &project_id).expect("archive");
    let err = chapter_service::delete_chapter(&connection, &chapter_id).expect_err("archived");
    assert!(matches!(err, AppError::Validation(_)));
    assert_eq!(
        relationship_repository::count_for_chapter_subtree(&connection, &project_id, &chapter_id)
            .expect("kept"),
        1
    );
}

#[test]
fn relationship_cleanup_rolls_back_when_transaction_not_committed() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let chapter_id = seed_volume_and_chapter(&connection, &project_id, "Ch1");
    let entry_id = seed_entry(&connection, &project_id, "Alice");
    relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_id.clone(),
            entry_id,
            chapter_is_source: true,
            relationship_type: "mentions".to_string(),
            description: None,
        },
    )
    .expect("create");

    {
        let tx = connection.unchecked_transaction().expect("tx");
        relationship_repository::delete_for_chapter_subtree(&tx, &project_id, &chapter_id)
            .expect("cleanup");
        assert_eq!(
            relationship_repository::count_for_chapter_subtree(&tx, &project_id, &chapter_id)
                .expect("in tx"),
            0
        );
        // Drop without commit 鈥?cleanup must roll back with the entity delete.
    }

    assert_eq!(
        relationship_repository::count_for_chapter_subtree(&connection, &project_id, &chapter_id)
            .expect("restored"),
        1
    );
}

/// Fail the entity DELETE after relationship cleanup (same service TX) via TEMP trigger.
fn install_abort_on_entity_delete(connection: &Connection, table: &str, trigger: &str, id: &str) {
    let escaped = id.replace('\'', "''");
    connection
        .execute_batch(&format!(
            "CREATE TEMP TRIGGER {trigger}
             BEFORE DELETE ON {table}
             WHEN old.id = '{escaped}'
             BEGIN
               SELECT RAISE(ABORT, 'injected entity delete failure');
             END;"
        ))
        .expect("install abort trigger");
}

fn drop_temp_trigger(connection: &Connection, trigger: &str) {
    connection
        .execute(&format!("DROP TRIGGER IF EXISTS {trigger}"), [])
        .expect("drop trigger");
}

#[test]
fn entry_delete_rolls_back_relationship_cleanup_when_entity_delete_fails() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let alice = seed_entry(&connection, &project_id, "Alice");
    let bob = seed_entry(&connection, &project_id, "Bob");
    let chapter_id = seed_volume_and_chapter(&connection, &project_id, "Ch1");

    let entry_rel = relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice.clone(),
            target_entry_id: bob.clone(),
            relationship_type: "related_to".to_string(),
            description: None,
        },
    )
    .expect("entry rel");
    let chapter_rel = relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_id.clone(),
            entry_id: alice.clone(),
            chapter_is_source: false,
            relationship_type: "appears_in".to_string(),
            description: None,
        },
    )
    .expect("chapter rel");

    assert_eq!(
        relationship_repository::count_for_knowledge_entry(&connection, &alice).expect("count"),
        2
    );

    install_abort_on_entity_delete(
        &connection,
        "knowledge_entries",
        "trg_abort_entry_delete",
        &alice,
    );
    let err = knowledge_entry_service::delete_knowledge_entry(&connection, &alice)
        .expect_err("entity delete must fail");
    assert!(
        matches!(err, AppError::Database(_)),
        "expected Database error from RAISE(ABORT), got {err:?}"
    );
    assert!(
        knowledge_entry_repository::get_by_id(&connection, &alice)
            .expect("entry lookup")
            .is_some(),
        "entry must remain after aborted delete"
    );
    assert_eq!(
        relationship_repository::count_for_knowledge_entry(&connection, &alice).expect("rels"),
        2
    );
    assert!(
        relationship_repository::get_by_id(&connection, &entry_rel.id)
            .expect("entry rel")
            .is_some()
    );
    assert!(
        relationship_repository::get_by_id(&connection, &chapter_rel.id)
            .expect("chapter rel")
            .is_some()
    );

    drop_temp_trigger(&connection, "trg_abort_entry_delete");
    knowledge_entry_service::delete_knowledge_entry(&connection, &alice)
        .expect("delete after drop");
    assert!(knowledge_entry_repository::get_by_id(&connection, &alice)
        .expect("gone")
        .is_none());
    assert_eq!(
        relationship_repository::count_for_knowledge_entry(&connection, &alice).expect("cleaned"),
        0
    );
}

#[test]
fn chapter_delete_rolls_back_relationship_cleanup_when_entity_delete_fails() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let chapter_id = seed_volume_and_chapter(&connection, &project_id, "Ch1");
    let entry_id = seed_entry(&connection, &project_id, "Alice");
    let rel = relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_id.clone(),
            entry_id,
            chapter_is_source: true,
            relationship_type: "mentions".to_string(),
            description: None,
        },
    )
    .expect("create");

    install_abort_on_entity_delete(
        &connection,
        "chapters",
        "trg_abort_chapter_delete",
        &chapter_id,
    );
    let err = chapter_service::delete_chapter(&connection, &chapter_id).expect_err("must fail");
    assert!(
        matches!(err, AppError::Database(_)),
        "expected Database error from RAISE(ABORT), got {err:?}"
    );
    assert!(
        chapter_repository::get_by_id(&connection, &chapter_id)
            .expect("chapter lookup")
            .is_some(),
        "chapter must remain"
    );
    assert_eq!(
        relationship_repository::count_for_chapter_subtree(&connection, &project_id, &chapter_id)
            .expect("count"),
        1
    );
    assert!(relationship_repository::get_by_id(&connection, &rel.id)
        .expect("rel")
        .is_some());

    drop_temp_trigger(&connection, "trg_abort_chapter_delete");
    chapter_service::delete_chapter(&connection, &chapter_id).expect("delete after drop");
    assert!(chapter_repository::get_by_id(&connection, &chapter_id)
        .expect("gone")
        .is_none());
    assert_eq!(
        relationship_repository::count_for_chapter_subtree(&connection, &project_id, &chapter_id)
            .expect("cleaned"),
        0
    );
}

#[test]
fn volume_delete_rolls_back_relationship_cleanup_when_entity_delete_fails() {
    let connection = setup();
    let project_id = seed_project(&connection, "Novel");
    let volume = volume_service::create_volume(
        &connection,
        CreateVolumeInput {
            project_id: project_id.clone(),
            title: "Vol".to_string(),
            description: None,
        },
    )
    .expect("volume");
    let chapter = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume.id.clone(),
            parent_id: None,
            title: "Ch1".to_string(),
        },
    )
    .expect("chapter");
    let entry_id = seed_entry(&connection, &project_id, "Alice");
    let rel = relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter.id.clone(),
            entry_id,
            chapter_is_source: true,
            relationship_type: "mentions".to_string(),
            description: None,
        },
    )
    .expect("create");

    install_abort_on_entity_delete(
        &connection,
        "volumes",
        "trg_abort_volume_delete",
        &volume.id,
    );
    let err = volume_service::delete_volume(&connection, &volume.id).expect_err("must fail");
    assert!(
        matches!(err, AppError::Database(_)),
        "expected Database error from RAISE(ABORT), got {err:?}"
    );
    assert!(
        volume_repository::get_by_id(&connection, &volume.id)
            .expect("volume lookup")
            .is_some(),
        "volume must remain"
    );
    assert!(
        chapter_repository::get_by_id(&connection, &chapter.id)
            .expect("chapter lookup")
            .is_some(),
        "cascaded chapter delete must also roll back"
    );
    assert_eq!(
        relationship_repository::count_for_volume_chapters(&connection, &project_id, &volume.id)
            .expect("count"),
        1
    );
    assert!(relationship_repository::get_by_id(&connection, &rel.id)
        .expect("rel")
        .is_some());

    drop_temp_trigger(&connection, "trg_abort_volume_delete");
    volume_service::delete_volume(&connection, &volume.id).expect("delete after drop");
    assert!(volume_repository::get_by_id(&connection, &volume.id)
        .expect("gone")
        .is_none());
    assert!(chapter_repository::get_by_id(&connection, &chapter.id)
        .expect("chapter cascaded")
        .is_none());
    assert_eq!(
        relationship_repository::count_for_volume_chapters(&connection, &project_id, &volume.id)
            .expect("cleaned"),
        0
    );
}

#[test]
fn relationship_list_apis_never_mix_relationships_across_projects() {
    let connection = setup();
    let project_a = seed_project(&connection, "A");
    let project_b = seed_project(&connection, "B");

    let chapter_a = seed_volume_and_chapter(&connection, &project_a, "Shared Title");
    let chapter_b = seed_volume_and_chapter(&connection, &project_b, "Shared Title");
    let alice_a = seed_entry(&connection, &project_a, "Alice");
    let bob_a = seed_entry(&connection, &project_a, "Bob");
    let alice_b = seed_entry(&connection, &project_b, "Alice");
    let bob_b = seed_entry(&connection, &project_b, "Bob");

    let entry_rel_a = relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice_a.clone(),
            target_entry_id: bob_a.clone(),
            relationship_type: "related_to".to_string(),
            description: None,
        },
    )
    .expect("entry rel a");
    let entry_rel_b = relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice_b.clone(),
            target_entry_id: bob_b.clone(),
            relationship_type: "related_to".to_string(),
            description: None,
        },
    )
    .expect("entry rel b");

    let chapter_rel_a = relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_a.clone(),
            entry_id: alice_a.clone(),
            chapter_is_source: true,
            relationship_type: "mentions".to_string(),
            description: None,
        },
    )
    .expect("chapter rel a");
    let chapter_rel_b = relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_b.clone(),
            entry_id: alice_b.clone(),
            chapter_is_source: true,
            relationship_type: "mentions".to_string(),
            description: None,
        },
    )
    .expect("chapter rel b");
    let entry_to_chapter_a = relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_a.clone(),
            entry_id: alice_a.clone(),
            chapter_is_source: false,
            relationship_type: "appears_in".to_string(),
            description: None,
        },
    )
    .expect("entry→chapter a");
    let entry_to_chapter_b = relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter_b.clone(),
            entry_id: alice_b.clone(),
            chapter_is_source: false,
            relationship_type: "appears_in".to_string(),
            description: None,
        },
    )
    .expect("entry→chapter b");

    // Entry↔Entry list for Alice A must not surface B's relationship.
    let entry_list_a = relationship_service::list_entry_relationships(&connection, &alice_a)
        .expect("list entry a");
    assert_eq!(entry_list_a.len(), 1);
    assert_eq!(entry_list_a[0].id, entry_rel_a.id);
    assert_eq!(entry_list_a[0].project_id, project_a);
    assert!(!entry_list_a.iter().any(|row| row.id == entry_rel_b.id));

    let entry_list_b = relationship_service::list_entry_relationships(&connection, &alice_b)
        .expect("list entry b");
    assert_eq!(entry_list_b.len(), 1);
    assert_eq!(entry_list_b[0].id, entry_rel_b.id);
    assert_eq!(entry_list_b[0].project_id, project_b);
    assert!(!entry_list_b.iter().any(|row| row.id == entry_rel_a.id));

    // Chapter-centric list.
    let chapter_list_a = relationship_service::list_chapter_relationships(&connection, &chapter_a)
        .expect("list chapter a");
    let chapter_a_ids: Vec<String> = chapter_list_a.iter().map(|row| row.id.clone()).collect();
    assert!(chapter_a_ids.contains(&chapter_rel_a.id));
    assert!(chapter_a_ids.contains(&entry_to_chapter_a.id));
    assert!(!chapter_a_ids.contains(&chapter_rel_b.id));
    assert!(!chapter_a_ids.contains(&entry_to_chapter_b.id));
    assert!(chapter_list_a.iter().all(|row| row.project_id == project_a));

    let chapter_list_b = relationship_service::list_chapter_relationships(&connection, &chapter_b)
        .expect("list chapter b");
    let chapter_b_ids: Vec<String> = chapter_list_b.iter().map(|row| row.id.clone()).collect();
    assert!(chapter_b_ids.contains(&chapter_rel_b.id));
    assert!(chapter_b_ids.contains(&entry_to_chapter_b.id));
    assert!(!chapter_b_ids.contains(&chapter_rel_a.id));
    assert!(!chapter_b_ids.contains(&entry_to_chapter_a.id));
    assert!(chapter_list_b.iter().all(|row| row.project_id == project_b));

    // Entry-centric chapter list (both directions).
    let entry_chapter_a =
        relationship_service::list_entry_chapter_relationships(&connection, &alice_a)
            .expect("list entry-chapter a");
    let entry_chapter_a_ids: Vec<String> =
        entry_chapter_a.iter().map(|row| row.id.clone()).collect();
    assert_eq!(entry_chapter_a.len(), 2);
    assert!(entry_chapter_a_ids.contains(&chapter_rel_a.id));
    assert!(entry_chapter_a_ids.contains(&entry_to_chapter_a.id));
    assert!(!entry_chapter_a_ids.contains(&chapter_rel_b.id));
    assert!(!entry_chapter_a_ids.contains(&entry_to_chapter_b.id));
    assert!(entry_chapter_a
        .iter()
        .all(|row| row.project_id == project_a));

    let entry_chapter_b =
        relationship_service::list_entry_chapter_relationships(&connection, &alice_b)
            .expect("list entry-chapter b");
    let entry_chapter_b_ids: Vec<String> =
        entry_chapter_b.iter().map(|row| row.id.clone()).collect();
    assert_eq!(entry_chapter_b.len(), 2);
    assert!(entry_chapter_b_ids.contains(&chapter_rel_b.id));
    assert!(entry_chapter_b_ids.contains(&entry_to_chapter_b.id));
    assert!(!entry_chapter_b_ids.contains(&chapter_rel_a.id));
    assert!(!entry_chapter_b_ids.contains(&entry_to_chapter_a.id));
    assert!(entry_chapter_b
        .iter()
        .all(|row| row.project_id == project_b));

    // API derives project from the entity id: querying with B's entry returns B's rows
    // (not empty / not rejected). Isolation is "no mixing", not "foreign id ⇒ empty".
    let via_b_entity =
        relationship_service::list_entry_relationships(&connection, &alice_b).expect("via b");
    assert_eq!(via_b_entity.len(), 1);
    assert_eq!(via_b_entity[0].id, entry_rel_b.id);

    // Repository SQL also requires project_id: mismatched project + foreign entry ⇒ empty.
    let mismatched =
        relationship_repository::list_for_knowledge_entry(&connection, &project_a, &alice_b)
            .expect("mismatched project/entry");
    assert!(
        mismatched.is_empty(),
        "list_for_knowledge_entry must constrain by project_id, not entry_id alone"
    );
    let mismatched_chapter =
        relationship_repository::list_for_chapter(&connection, &project_a, &chapter_b)
            .expect("mismatched chapter");
    assert!(mismatched_chapter.is_empty());
    let mismatched_entry_chapters =
        relationship_repository::list_for_entry_chapters(&connection, &project_a, &alice_b)
            .expect("mismatched entry chapters");
    assert!(mismatched_entry_chapters.is_empty());
}

#[test]
fn project_relationship_graph_includes_formal_edges() {
    let connection = setup();
    let project_id = seed_project(&connection, "Graph");
    let alice = seed_entry(&connection, &project_id, "Alice");
    let bob = seed_entry(&connection, &project_id, "Bob");
    let chapter = seed_volume_and_chapter(&connection, &project_id, "Ch1");
    relationship_service::create_entry_relationship(
        &connection,
        CreateEntryRelationshipInput {
            source_entry_id: alice.clone(),
            target_entry_id: bob.clone(),
            relationship_type: "related_to".into(),
            description: None,
        },
    )
    .expect("entry edge");
    relationship_service::create_chapter_entry_relationship(
        &connection,
        CreateChapterEntryRelationshipInput {
            chapter_id: chapter.clone(),
            entry_id: alice.clone(),
            chapter_is_source: true,
            relationship_type: "mentions".into(),
            description: None,
        },
    )
    .expect("chapter edge");

    let graph = relationship_service::get_project_relationship_graph(
        &connection,
        &project_id,
        false,
    )
    .expect("graph");
    assert_eq!(graph.project_id, project_id);
    assert_eq!(graph.edges.len(), 2);
    assert_eq!(graph.nodes.len(), 3);
    assert!(graph.nodes.iter().any(|n| n.label == "Alice"));
    assert!(graph.nodes.iter().any(|n| n.kind == "chapter"));
    assert!(graph.edges.iter().all(|e| e.status == "formal"));
}
