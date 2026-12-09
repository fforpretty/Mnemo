use rusqlite::Connection;

use crate::db;
use crate::models::{
    CreateChapterInput, CreateProjectInput, CreateVolumeInput, MoveDirection, ProjectStatus,
    UpdateChapterInput, UpdateVolumeInput,
};
use crate::services::{chapter_service, project_service, volume_service};

fn setup() -> Connection {
    db::open_memory_migrated().expect("migrated db")
}

fn seed_project(connection: &Connection) -> String {
    project_service::create_project(
        connection,
        CreateProjectInput {
            name: "Novel".to_string(),
            description: None,
            status: Some(ProjectStatus::Active),
        },
    )
    .expect("project")
    .id
}

#[test]
fn foreign_keys_are_enabled() {
    let connection = setup();
    let enabled: i64 = connection
        .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
        .expect("pragma");
    assert_eq!(enabled, 1);
}

#[test]
fn composite_fk_rejects_chapter_on_wrong_project_volume() {
    let connection = setup();
    let project_a = seed_project(&connection);
    let project_b = project_service::create_project(
        &connection,
        CreateProjectInput {
            name: "Other".to_string(),
            description: None,
            status: Some(ProjectStatus::Active),
        },
    )
    .expect("project b")
    .id;

    let volume_a = volume_service::create_volume(
        &connection,
        CreateVolumeInput {
            project_id: project_a.clone(),
            title: "Vol A".to_string(),
            description: None,
        },
    )
    .expect("volume a");

    let err = connection.execute(
        "INSERT INTO chapters (
            id, project_id, volume_id, parent_id, title, content, sort_order, status,
            word_count, created_at, updated_at
         ) VALUES ('c1', ?1, ?2, NULL, 'Bad', '', 0, 'draft', 0, 't', 't')",
        rusqlite::params![project_b, volume_a.id],
    );
    assert!(err.is_err(), "cross-project volume binding must fail");
}

#[test]
fn composite_fk_rejects_parent_from_other_volume() {
    let connection = setup();
    let project_id = seed_project(&connection);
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

    let parent = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume_a.id.clone(),
            parent_id: None,
            title: "Parent".to_string(),
        },
    )
    .expect("parent");

    let err = connection.execute(
        "INSERT INTO chapters (
            id, project_id, volume_id, parent_id, title, content, sort_order, status,
            word_count, created_at, updated_at
         ) VALUES ('c2', ?1, ?2, ?3, 'Child', '', 0, 'draft', 0, 't', 't')",
        rusqlite::params![project_id, volume_b.id, parent.id],
    );
    assert!(err.is_err(), "parent from another volume must fail");
}

#[test]
fn create_nested_chapters_and_reject_cycles() {
    let connection = setup();
    let project_id = seed_project(&connection);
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

    let self_parent = chapter_service::update_chapter(
        &connection,
        UpdateChapterInput {
            id: root.id.clone(),
            title: "Root".to_string(),
            parent_id: Some(root.id.clone()),
        },
    );
    assert!(self_parent.is_err());

    let descendant_parent = chapter_service::update_chapter(
        &connection,
        UpdateChapterInput {
            id: root.id.clone(),
            title: "Root".to_string(),
            parent_id: Some(child.id.clone()),
        },
    );
    assert!(descendant_parent.is_err());
}

#[test]
fn delete_volume_cascades_and_preview_counts() {
    let connection = setup();
    let project_id = seed_project(&connection);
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
    let _child = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume.id.clone(),
            parent_id: Some(root.id.clone()),
            title: "Child".to_string(),
        },
    )
    .expect("child");

    let preview = volume_service::preview_delete_volume(&connection, &volume.id).expect("preview");
    assert_eq!(preview.chapter_count, 2);

    volume_service::delete_volume(&connection, &volume.id).expect("delete");
    let remaining: i64 = connection
        .query_row(
            "SELECT COUNT(*) FROM chapters WHERE volume_id = ?1",
            [&volume.id],
            |row| row.get(0),
        )
        .expect("count");
    assert_eq!(remaining, 0);
}

#[test]
fn delete_chapter_cascades_subtree() {
    let connection = setup();
    let project_id = seed_project(&connection);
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
    let _grand = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume.id.clone(),
            parent_id: Some(child.id.clone()),
            title: "Grand".to_string(),
        },
    )
    .expect("grand");

    let preview = chapter_service::preview_delete_chapter(&connection, &child.id).expect("preview");
    assert_eq!(preview.chapter_count, 2);

    chapter_service::delete_chapter(&connection, &child.id).expect("delete");
    assert!(chapter_service::list_chapters(&connection, &project_id)
        .expect("list")
        .iter()
        .all(|chapter| chapter.id == root.id));
}

#[test]
fn move_boundaries_and_sibling_swap() {
    let connection = setup();
    let project_id = seed_project(&connection);
    let first = volume_service::create_volume(
        &connection,
        CreateVolumeInput {
            project_id: project_id.clone(),
            title: "A".to_string(),
            description: None,
        },
    )
    .expect("a");
    let second = volume_service::create_volume(
        &connection,
        CreateVolumeInput {
            project_id: project_id.clone(),
            title: "B".to_string(),
            description: None,
        },
    )
    .expect("b");

    let noop = volume_service::move_volume(&connection, &first.id, MoveDirection::Up).expect("up");
    assert_eq!(noop.sort_order, first.sort_order);

    let moved = volume_service::move_volume(&connection, &first.id, MoveDirection::Down)
        .expect("down");
    let listed = volume_service::list_volumes(&connection, &project_id).expect("list");
    assert_eq!(listed[0].id, second.id);
    assert_eq!(listed[1].id, moved.id);

    let chapter_a = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: second.id.clone(),
            parent_id: None,
            title: "One".to_string(),
        },
    )
    .expect("one");
    let chapter_b = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: second.id.clone(),
            parent_id: None,
            title: "Two".to_string(),
        },
    )
    .expect("two");

    let before_parent = chapter_a.parent_id.clone();
    let before_volume = chapter_a.volume_id.clone();
    chapter_service::move_chapter(&connection, &chapter_a.id, MoveDirection::Down).expect("move");
    let after = chapter_service::list_chapters(&connection, &project_id)
        .expect("chapters")
        .into_iter()
        .find(|chapter| chapter.id == chapter_a.id)
        .expect("found");
    assert_eq!(after.parent_id, before_parent);
    assert_eq!(after.volume_id, before_volume);
    assert_ne!(after.sort_order, chapter_a.sort_order);
    assert_eq!(
        chapter_service::move_chapter(&connection, &chapter_b.id, MoveDirection::Down)
            .expect("noop")
            .id,
        chapter_b.id
    );
}

#[test]
fn archived_project_rejects_writes_but_allows_reads() {
    let connection = setup();
    let project = project_service::create_project(
        &connection,
        CreateProjectInput {
            name: "Archive me".to_string(),
            description: None,
            status: Some(ProjectStatus::Active),
        },
    )
    .expect("project");
    let volume = volume_service::create_volume(
        &connection,
        CreateVolumeInput {
            project_id: project.id.clone(),
            title: "I".to_string(),
            description: None,
        },
    )
    .expect("volume");
    project_service::archive_project(&connection, &project.id).expect("archive");

    assert!(volume_service::list_volumes(&connection, &project.id).is_ok());
    assert!(volume_service::create_volume(
        &connection,
        CreateVolumeInput {
            project_id: project.id.clone(),
            title: "Nope".to_string(),
            description: None,
        },
    )
    .is_err());
    assert!(volume_service::update_volume(
        &connection,
        UpdateVolumeInput {
            id: volume.id.clone(),
            title: "Nope".to_string(),
            description: String::new(),
        },
    )
    .is_err());
    assert!(volume_service::delete_volume(&connection, &volume.id).is_err());
}
