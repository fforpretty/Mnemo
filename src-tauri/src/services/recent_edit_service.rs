use rusqlite::Connection;

use crate::error::AppError;
use crate::models::RecentlyEditedItem;
use crate::repositories::recent_edit_repository;

const DEFAULT_LIMIT: usize = 10;
const MAX_LIMIT: usize = 50;

pub fn list_recently_edited(
    connection: &Connection,
    limit: Option<u32>,
) -> Result<Vec<RecentlyEditedItem>, AppError> {
    let capped = match limit {
        None => DEFAULT_LIMIT,
        Some(0) => 0,
        Some(n) => (n as usize).min(MAX_LIMIT),
    };
    recent_edit_repository::list_recently_edited(connection, capped)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use crate::models::{
        CreateChapterInput, CreateKnowledgeEntryInput, CreateProjectInput, CreateVolumeInput,
        ProjectStatus, SaveChapterContentInput, UpdateKnowledgeEntryInput, BUILTIN_CHARACTER_ID,
    };
    use crate::services::{
        chapter_service, knowledge_entry_service, project_service, volume_service,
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

    fn seed_volume(connection: &Connection, project_id: &str) -> String {
        volume_service::create_volume(
            connection,
            CreateVolumeInput {
                project_id: project_id.to_string(),
                title: "Vol".to_string(),
                description: None,
            },
        )
        .expect("volume")
        .id
    }

    fn bump_chapter_updated_at(connection: &Connection, id: &str, stamp: &str) {
        connection
            .execute(
                "UPDATE chapters SET updated_at = ?1 WHERE id = ?2",
                rusqlite::params![stamp, id],
            )
            .expect("bump chapter");
    }

    fn bump_entry_updated_at(connection: &Connection, id: &str, stamp: &str) {
        connection
            .execute(
                "UPDATE knowledge_entries SET updated_at = ?1 WHERE id = ?2",
                rusqlite::params![stamp, id],
            )
            .expect("bump entry");
    }

    #[test]
    fn empty_database_returns_empty() {
        let connection = setup();
        let items = list_recently_edited(&connection, None).expect("list");
        assert!(items.is_empty());
    }

    #[test]
    fn orders_mixed_kinds_by_updated_at_desc() {
        let connection = setup();
        let project_id = seed_project(&connection, "Story");
        let volume_id = seed_volume(&connection, &project_id);

        let chapter = chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_id.clone(),
                volume_id,
                parent_id: None,
                title: "Older chapter".to_string(),
            },
        )
        .expect("chapter");
        let entry = knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_id.clone(),
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: "Newer entry".to_string(),
                summary: None,
                content: None,
                custom_fields: None,
            },
        )
        .expect("entry");

        bump_chapter_updated_at(&connection, &chapter.id, "2026-01-01T00:00:00.000Z");
        bump_entry_updated_at(&connection, &entry.id, "2026-06-01T00:00:00.000Z");

        let items = list_recently_edited(&connection, Some(10)).expect("list");
        assert_eq!(items.len(), 2);
        match &items[0] {
            RecentlyEditedItem::KnowledgeEntry { name, project_name, .. } => {
                assert_eq!(name, "Newer entry");
                assert_eq!(project_name, "Story");
            }
            other => panic!("expected entry first, got {other:?}"),
        }
        match &items[1] {
            RecentlyEditedItem::Chapter { title, .. } => {
                assert_eq!(title, "Older chapter");
            }
            other => panic!("expected chapter second, got {other:?}"),
        }
    }

    #[test]
    fn excludes_archived_projects() {
        let connection = setup();
        let active_id = seed_project(&connection, "Active");
        let archived_id = seed_project(&connection, "Archived");
        let active_vol = seed_volume(&connection, &active_id);
        let archived_vol = seed_volume(&connection, &archived_id);

        let kept = chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: active_id,
                volume_id: active_vol,
                parent_id: None,
                title: "Keep me".to_string(),
            },
        )
        .expect("active chapter");
        chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: archived_id.clone(),
                volume_id: archived_vol,
                parent_id: None,
                title: "Hide me".to_string(),
            },
        )
        .expect("archived chapter");
        project_service::archive_project(&connection, &archived_id).expect("archive");

        let items = list_recently_edited(&connection, None).expect("list");
        assert_eq!(items.len(), 1);
        match &items[0] {
            RecentlyEditedItem::Chapter { id, title, .. } => {
                assert_eq!(id, &kept.id);
                assert_eq!(title, "Keep me");
            }
            other => panic!("expected chapter, got {other:?}"),
        }
    }

    #[test]
    fn respects_limit_and_max_cap() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let volume_id = seed_volume(&connection, &project_id);
        for i in 0..5 {
            let chapter = chapter_service::create_chapter(
                &connection,
                CreateChapterInput {
                    project_id: project_id.clone(),
                    volume_id: volume_id.clone(),
                    parent_id: None,
                    title: format!("C{i}"),
                },
            )
            .expect("chapter");
            bump_chapter_updated_at(
                &connection,
                &chapter.id,
                &format!("2026-01-0{}T00:00:00.000Z", i + 1),
            );
        }

        let limited = list_recently_edited(&connection, Some(2)).expect("limit 2");
        assert_eq!(limited.len(), 2);

        let zero = list_recently_edited(&connection, Some(0)).expect("limit 0");
        assert!(zero.is_empty());

        // Cap is 50; requesting more still succeeds and returns available rows.
        let many = list_recently_edited(&connection, Some(100)).expect("cap");
        assert_eq!(many.len(), 5);
    }

    #[test]
    fn reflects_content_saves() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let volume_id = seed_volume(&connection, &project_id);
        let chapter = chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_id.clone(),
                volume_id,
                parent_id: None,
                title: "Draft".to_string(),
            },
        )
        .expect("chapter");
        bump_chapter_updated_at(&connection, &chapter.id, "2020-01-01T00:00:00.000Z");

        chapter_service::save_chapter_content(
            &connection,
            SaveChapterContentInput {
                id: chapter.id.clone(),
                content: "hello".into(),
            },
        )
        .expect("save");

        let items = list_recently_edited(&connection, Some(1)).expect("list");
        match &items[0] {
            RecentlyEditedItem::Chapter { id, updated_at, .. } => {
                assert_eq!(id, &chapter.id);
                assert_ne!(updated_at, "2020-01-01T00:00:00.000Z");
            }
            other => panic!("expected chapter, got {other:?}"),
        }

        let entry = knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id,
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: "Hero".to_string(),
                summary: None,
                content: None,
                custom_fields: None,
            },
        )
        .expect("entry");
        bump_entry_updated_at(&connection, &entry.id, "2019-01-01T00:00:00.000Z");
        knowledge_entry_service::update_knowledge_entry(
            &connection,
            UpdateKnowledgeEntryInput {
                id: entry.id.clone(),
                name: "Hero".into(),
                summary: "updated".into(),
                content: String::new(),
                custom_fields: "{}".into(),
            },
        )
        .expect("update entry");
        // Ensure a strictly later stamp than the chapter save (same-second ties sort by id).
        bump_entry_updated_at(&connection, &entry.id, "2099-01-01T00:00:00.000Z");

        let after = list_recently_edited(&connection, Some(1)).expect("list");
        match &after[0] {
            RecentlyEditedItem::KnowledgeEntry { id, .. } => assert_eq!(id, &entry.id),
            other => panic!("expected entry first after update, got {other:?}"),
        }
    }
}
