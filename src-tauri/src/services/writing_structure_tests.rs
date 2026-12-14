use rusqlite::Connection;

use crate::db;
use crate::models::{
    CreateChapterInput, CreateProjectInput, CreateVolumeInput, MoveDirection, ProjectStatus,
    SaveChapterContentInput, UpdateChapterInput, UpdateVolumeInput,
};
use crate::repositories::chapter_repository;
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

    let moved =
        volume_service::move_volume(&connection, &first.id, MoveDirection::Down).expect("down");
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
fn reorder_chapter_moves_to_target_index() {
    let connection = setup();
    let project_id = seed_project(&connection);
    let volume = volume_service::create_volume(
        &connection,
        CreateVolumeInput {
            project_id: project_id.clone(),
            title: "Vol".to_string(),
            description: None,
        },
    )
    .expect("volume");
    let mut ids = Vec::new();
    for title in ["A", "B", "C"] {
        ids.push(
            chapter_service::create_chapter(
                &connection,
                CreateChapterInput {
                    project_id: project_id.clone(),
                    volume_id: volume.id.clone(),
                    parent_id: None,
                    title: title.to_string(),
                },
            )
            .expect("chapter")
            .id,
        );
    }
    chapter_service::reorder_chapter(&connection, &ids[0], 2).expect("reorder");
    let titles: Vec<_> = chapter_service::list_chapters(&connection, &project_id)
        .expect("list")
        .into_iter()
        .filter(|c| c.volume_id == volume.id)
        .map(|c| c.title)
        .collect();
    assert_eq!(titles, vec!["B", "C", "A"]);
}

#[test]
fn relocate_chapter_moves_subtree_to_another_volume() {
    let connection = setup();
    let project_id = seed_project(&connection);
    let volume_a = volume_service::create_volume(
        &connection,
        CreateVolumeInput {
            project_id: project_id.clone(),
            title: "Vol A".to_string(),
            description: None,
        },
    )
    .expect("volume a");
    let volume_b = volume_service::create_volume(
        &connection,
        CreateVolumeInput {
            project_id: project_id.clone(),
            title: "Vol B".to_string(),
            description: None,
        },
    )
    .expect("volume b");
    let root = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume_a.id.clone(),
            parent_id: None,
            title: "Root".to_string(),
        },
    )
    .expect("root");
    let child = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume_a.id.clone(),
            parent_id: Some(root.id.clone()),
            title: "Child".to_string(),
        },
    )
    .expect("child");
    let _kept = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume_a.id.clone(),
            parent_id: None,
            title: "Kept".to_string(),
        },
    )
    .expect("kept");
    let existing_b = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume_b.id.clone(),
            parent_id: None,
            title: "Existing".to_string(),
        },
    )
    .expect("existing b");

    chapter_service::relocate_chapter(
        &connection,
        &root.id,
        &volume_b.id,
        None,
        0,
    )
    .expect("relocate");

    let chapters = chapter_service::list_chapters(&connection, &project_id).expect("list");
    let moved_root = chapters
        .iter()
        .find(|c| c.id == root.id)
        .expect("moved root");
    let moved_child = chapters
        .iter()
        .find(|c| c.id == child.id)
        .expect("moved child");
    assert_eq!(moved_root.volume_id, volume_b.id);
    assert_eq!(moved_root.parent_id, None);
    assert_eq!(moved_root.sort_order, 0);
    assert_eq!(moved_child.volume_id, volume_b.id);
    assert_eq!(moved_child.parent_id.as_deref(), Some(root.id.as_str()));

    let volume_a_roots: Vec<_> = chapters
        .iter()
        .filter(|c| c.volume_id == volume_a.id && c.parent_id.is_none())
        .map(|c| c.title.as_str())
        .collect();
    assert_eq!(volume_a_roots, vec!["Kept"]);

    let volume_b_roots: Vec<_> = chapters
        .iter()
        .filter(|c| c.volume_id == volume_b.id && c.parent_id.is_none())
        .map(|c| (c.title.as_str(), c.sort_order))
        .collect();
    assert_eq!(
        volume_b_roots,
        vec![("Root", 0), (existing_b.title.as_str(), 1)]
    );
}

#[test]
fn move_chapter_reorders_siblings_with_large_content_unchanged() {
    let connection = setup();
    let project_id = seed_project(&connection);
    let volume = volume_service::create_volume(
        &connection,
        CreateVolumeInput {
            project_id: project_id.clone(),
            title: "Vol".to_string(),
            description: None,
        },
    )
    .expect("volume");

    let large = "段落".repeat(8_000); // large Markdown body; move must not rewrite it
    let mut ids = Vec::new();
    for title in ["Alpha", "Beta", "Gamma"] {
        let summary = chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_id.clone(),
                volume_id: volume.id.clone(),
                parent_id: None,
                title: title.to_string(),
            },
        )
        .expect("create");
        chapter_service::save_chapter_content(
            &connection,
            SaveChapterContentInput {
                id: summary.id.clone(),
                content: format!("# {title}\n\n{large}"),
            },
        )
        .expect("content");
        ids.push(summary.id);
    }

    let before_contents: Vec<String> = ids
        .iter()
        .map(|id| {
            chapter_service::get_chapter(&connection, id)
                .expect("get")
                .content
        })
        .collect();

    // Down on first: Alpha <-> Beta
    chapter_service::move_chapter(&connection, &ids[0], MoveDirection::Down).expect("down");
    let after_down = chapter_service::list_chapters(&connection, &project_id).expect("list");
    let root: Vec<_> = after_down
        .iter()
        .filter(|chapter| chapter.volume_id == volume.id && chapter.parent_id.is_none())
        .collect();
    assert_eq!(root.len(), 3);
    assert_eq!(root[0].id, ids[1]); // Beta
    assert_eq!(root[1].id, ids[0]); // Alpha
    assert_eq!(root[2].id, ids[2]); // Gamma

    // Up on Alpha (now middle): back to original order
    chapter_service::move_chapter(&connection, &ids[0], MoveDirection::Up).expect("up");
    let after_up = chapter_service::list_chapters(&connection, &project_id).expect("list");
    let root: Vec<_> = after_up
        .iter()
        .filter(|chapter| chapter.volume_id == volume.id && chapter.parent_id.is_none())
        .collect();
    assert_eq!(root[0].id, ids[0]);
    assert_eq!(root[1].id, ids[1]);
    assert_eq!(root[2].id, ids[2]);

    // Boundary: top Up and bottom Down are no-ops for order
    let top_before = root[0].sort_order;
    chapter_service::move_chapter(&connection, &ids[0], MoveDirection::Up).expect("top up");
    let top_after = chapter_service::get_chapter(&connection, &ids[0]).expect("top");
    assert_eq!(top_after.sort_order, top_before);

    let bottom_before = chapter_service::get_chapter(&connection, &ids[2])
        .expect("bottom")
        .sort_order;
    chapter_service::move_chapter(&connection, &ids[2], MoveDirection::Down).expect("bottom down");
    let bottom_after = chapter_service::get_chapter(&connection, &ids[2]).expect("bottom");
    assert_eq!(bottom_after.sort_order, bottom_before);

    for (id, expected) in ids.iter().zip(before_contents.iter()) {
        let chapter = chapter_service::get_chapter(&connection, id).expect("content");
        assert_eq!(&chapter.content, expected);
    }
}

#[test]
fn list_sibling_sort_rows_matches_list_siblings_order_and_excludes_other_groups() {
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

    let root_a1 = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume_a.id.clone(),
            parent_id: None,
            title: "R1".to_string(),
        },
    )
    .expect("r1");
    let root_a2 = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume_a.id.clone(),
            parent_id: None,
            title: "R2".to_string(),
        },
    )
    .expect("r2");
    let child = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume_a.id.clone(),
            parent_id: Some(root_a1.id.clone()),
            title: "Child".to_string(),
        },
    )
    .expect("child");
    let other_vol = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project_id.clone(),
            volume_id: volume_b.id.clone(),
            parent_id: None,
            title: "OtherVol".to_string(),
        },
    )
    .expect("other");

    // Fill content so a buggy full-row query would still work — sort rows must ignore it.
    chapter_service::save_chapter_content(
        &connection,
        SaveChapterContentInput {
            id: root_a1.id.clone(),
            content: "x".repeat(50_000),
        },
    )
    .expect("pad");

    let full = chapter_repository::list_siblings(&connection, &volume_a.id, None).expect("full");
    let light =
        chapter_repository::list_sibling_sort_rows(&connection, &volume_a.id, None).expect("light");
    assert_eq!(full.len(), 2);
    assert_eq!(light.len(), 2);
    assert_eq!(light[0].id, full[0].id);
    assert_eq!(light[0].sort_order, full[0].sort_order);
    assert_eq!(light[1].id, full[1].id);
    assert_eq!(light[1].sort_order, full[1].sort_order);
    assert_eq!(light[0].id, root_a1.id);
    assert_eq!(light[1].id, root_a2.id);
    assert!(!light.iter().any(|row| row.id == child.id));
    assert!(!light.iter().any(|row| row.id == other_vol.id));

    let nested =
        chapter_repository::list_sibling_sort_rows(&connection, &volume_a.id, Some(&root_a1.id))
            .expect("nested");
    assert_eq!(nested.len(), 1);
    assert_eq!(nested[0].id, child.id);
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

#[test]
fn save_and_reload_chapter_markdown_content() {
    use crate::models::SaveChapterContentInput;
    use std::thread;
    use std::time::Duration;

    let connection = setup();
    let project_id = seed_project(&connection);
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
            title: "Body".to_string(),
        },
    )
    .expect("chapter");

    let listed = chapter_service::list_chapters(&connection, &project_id).expect("list");
    assert!(listed.iter().any(|item| item.id == chapter.id));
    // summaries must not expose body via ChapterSummary (no content field)

    let loaded = chapter_service::get_chapter(&connection, &chapter.id).expect("get empty");
    assert_eq!(loaded.content, "");
    let before_updated = loaded.updated_at.clone();
    let before_words = loaded.word_count;

    thread::sleep(Duration::from_millis(1100));

    let markdown = "# 标题\n\n- 嵌套\n  - 子项\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n";
    let saved = chapter_service::save_chapter_content(
        &connection,
        SaveChapterContentInput {
            id: chapter.id.clone(),
            content: markdown.to_string(),
        },
    )
    .expect("save");
    assert_eq!(saved.content, markdown);
    assert_ne!(saved.updated_at, before_updated);
    assert_eq!(saved.word_count, before_words);

    let reloaded = chapter_service::get_chapter(&connection, &chapter.id).expect("reload");
    assert_eq!(reloaded.content, markdown);
    assert_eq!(reloaded.word_count, before_words);

    let empty = chapter_service::save_chapter_content(
        &connection,
        SaveChapterContentInput {
            id: chapter.id.clone(),
            content: String::new(),
        },
    )
    .expect("save empty");
    assert_eq!(empty.content, "");
}

#[test]
fn save_chapter_content_rejects_missing_and_archived() {
    use crate::models::SaveChapterContentInput;

    let connection = setup();
    let project = project_service::create_project(
        &connection,
        CreateProjectInput {
            name: "Write".to_string(),
            description: None,
            status: Some(ProjectStatus::Active),
        },
    )
    .expect("project");
    let volume = volume_service::create_volume(
        &connection,
        CreateVolumeInput {
            project_id: project.id.clone(),
            title: "V".to_string(),
            description: None,
        },
    )
    .expect("volume");
    let chapter = chapter_service::create_chapter(
        &connection,
        CreateChapterInput {
            project_id: project.id.clone(),
            volume_id: volume.id,
            parent_id: None,
            title: "C".to_string(),
        },
    )
    .expect("chapter");

    let missing = chapter_service::save_chapter_content(
        &connection,
        SaveChapterContentInput {
            id: "missing-chapter".to_string(),
            content: "x".to_string(),
        },
    );
    assert!(missing.is_err());

    project_service::archive_project(&connection, &project.id).expect("archive");
    let chapter_id = chapter.id.clone();
    let archived = chapter_service::save_chapter_content(
        &connection,
        SaveChapterContentInput {
            id: chapter.id,
            content: "should fail".to_string(),
        },
    );
    assert!(archived.is_err());
    assert!(chapter_service::get_chapter(&connection, &chapter_id)
        .expect("read still ok")
        .content
        .is_empty());
}
