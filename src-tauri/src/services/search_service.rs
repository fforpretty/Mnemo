use rusqlite::Connection;

use crate::error::AppError;
use crate::models::{escape_like_pattern, SearchHit};
use crate::repositories::search_repository::{
    self, ChapterSearchRow, KnowledgeEntrySearchRow, SEARCH_SOURCE_LIMIT,
};
use crate::services::{knowledge_entry_service, project_guard};

/// Final merged result cap (same value as per-source SQL LIMIT).
const SEARCH_RESULT_LIMIT: usize = SEARCH_SOURCE_LIMIT;

pub fn search_project(
    connection: &Connection,
    project_id: &str,
    query: &str,
    type_id: Option<&str>,
    tag_id: Option<&str>,
) -> Result<Vec<SearchHit>, AppError> {
    project_guard::require_existing_project(connection, project_id)?;

    let trimmed = query.trim();

    if let Some(type_id) = type_id {
        knowledge_entry_service::resolve_usable_type(connection, project_id, type_id)?;
    }
    if let Some(tag_id) = tag_id {
        knowledge_entry_service::resolve_project_tag(connection, project_id, tag_id)?;
    }

    if trimmed.is_empty() {
        return Ok(Vec::new());
    }

    let pattern = format!("%{}%", escape_like_pattern(trimmed));
    let chapters = search_repository::search_chapters(connection, project_id, &pattern)?;
    let entries = search_repository::search_knowledge_entries(
        connection, project_id, &pattern, type_id, tag_id,
    )?;

    let mut hits: Vec<SearchHit> = Vec::with_capacity(chapters.len() + entries.len());
    hits.extend(chapters.into_iter().map(chapter_hit));
    hits.extend(entries.into_iter().map(entry_hit));

    hits.sort_by(|left, right| {
        search_kind_rank(left)
            .cmp(&search_kind_rank(right))
            .then_with(|| search_display_name(left).cmp(search_display_name(right)))
            .then_with(|| search_id(left).cmp(search_id(right)))
    });

    hits.truncate(SEARCH_RESULT_LIMIT);
    Ok(hits)
}

fn chapter_hit(row: ChapterSearchRow) -> SearchHit {
    let mut matched_fields = Vec::new();
    if row.match_title {
        matched_fields.push("title".to_string());
    }
    if row.match_content {
        matched_fields.push("content".to_string());
    }
    SearchHit::Chapter {
        id: row.id,
        project_id: row.project_id,
        volume_id: row.volume_id,
        title: row.title,
        matched_fields,
    }
}

fn entry_hit(row: KnowledgeEntrySearchRow) -> SearchHit {
    let mut matched_fields = Vec::new();
    if row.match_name {
        matched_fields.push("name".to_string());
    }
    if row.match_summary {
        matched_fields.push("summary".to_string());
    }
    if row.match_content {
        matched_fields.push("content".to_string());
    }
    SearchHit::KnowledgeEntry {
        id: row.id,
        project_id: row.project_id,
        type_id: row.type_id,
        name: row.name,
        summary: row.summary,
        matched_fields,
    }
}

fn search_kind_rank(hit: &SearchHit) -> u8 {
    match hit {
        SearchHit::Chapter { .. } => 0,
        SearchHit::KnowledgeEntry { .. } => 1,
    }
}

fn search_display_name(hit: &SearchHit) -> &str {
    match hit {
        SearchHit::Chapter { title, .. } => title,
        SearchHit::KnowledgeEntry { name, .. } => name,
    }
}

fn search_id(hit: &SearchHit) -> &str {
    match hit {
        SearchHit::Chapter { id, .. } | SearchHit::KnowledgeEntry { id, .. } => id,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use crate::error::AppError;
    use crate::models::{
        CreateChapterInput, CreateCustomKnowledgeTypeInput, CreateKnowledgeEntryInput,
        CreateProjectInput, CreateTagInput, CreateVolumeInput, ProjectStatus,
        SaveChapterContentInput, BUILTIN_CHARACTER_ID, BUILTIN_LOCATION_ID,
    };
    use crate::services::{
        chapter_service, knowledge_entry_service, knowledge_type_service, project_service,
        tag_service, volume_service,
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

    #[test]
    fn chinese_query_hits_chapter_and_entry() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let volume_id = seed_volume(&connection, &project_id);

        chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_id.clone(),
                volume_id,
                parent_id: None,
                title: "龙族传说".to_string(),
            },
        )
        .expect("chapter");
        knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_id.clone(),
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: "龙族勇士".to_string(),
                summary: None,
                content: None,
                custom_fields: None,
            },
        )
        .expect("entry");

        let hits = search_project(&connection, &project_id, "龙族", None, None).expect("search");
        assert_eq!(hits.len(), 2);
        assert!(matches!(hits[0], SearchHit::Chapter { .. }));
        assert!(matches!(hits[1], SearchHit::KnowledgeEntry { .. }));
    }

    #[test]
    fn archived_project_remains_searchable() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let volume_id = seed_volume(&connection, &project_id);
        chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_id.clone(),
                volume_id,
                parent_id: None,
                title: "归档仍可搜".to_string(),
            },
        )
        .expect("chapter");
        project_service::archive_project(&connection, &project_id).expect("archive");

        let hits =
            search_project(&connection, &project_id, "归档仍可搜", None, None).expect("search");
        assert_eq!(hits.len(), 1);
        assert!(matches!(hits[0], SearchHit::Chapter { .. }));
    }

    #[test]
    fn missing_project_returns_not_found() {
        let connection = setup();
        let err = search_project(&connection, "missing-project", "x", None, None)
            .expect_err("missing project");
        assert!(matches!(err, AppError::NotFound(_)));
    }

    #[test]
    fn empty_query_returns_empty_vec() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let hits = search_project(&connection, &project_id, "   ", None, None).expect("empty");
        assert!(hits.is_empty());
    }

    #[test]
    fn empty_query_still_requires_existing_project() {
        let connection = setup();
        let err =
            search_project(&connection, "missing-project", "   ", None, None).expect_err("missing");
        assert!(matches!(err, AppError::NotFound(_)));
    }

    #[test]
    fn empty_query_still_validates_type_id() {
        let connection = setup();
        let project_a = seed_project(&connection, "A");
        let project_b = seed_project(&connection, "B");
        let foreign_type = knowledge_type_service::create_custom_knowledge_type(
            &connection,
            CreateCustomKnowledgeTypeInput {
                project_id: project_b,
                name: "Foreign".to_string(),
                description: None,
                schema: None,
            },
        )
        .expect("foreign type");

        let err = search_project(&connection, &project_a, "   ", Some(&foreign_type.id), None)
            .expect_err("foreign type");
        assert!(matches!(err, AppError::Validation(_)));
    }

    #[test]
    fn empty_query_still_validates_cross_project_tag() {
        let connection = setup();
        let project_a = seed_project(&connection, "A");
        let project_b = seed_project(&connection, "B");
        let tag_b = tag_service::create_tag(
            &connection,
            CreateTagInput {
                project_id: project_b,
                name: "外项目标签".to_string(),
            },
        )
        .expect("tag");

        let err = search_project(&connection, &project_a, "  ", None, Some(&tag_b.id))
            .expect_err("foreign tag");
        assert!(matches!(err, AppError::Validation(_)));
    }

    #[test]
    fn non_empty_query_rejects_foreign_type_id() {
        let connection = setup();
        let project_a = seed_project(&connection, "A");
        let project_b = seed_project(&connection, "B");
        let volume_a = seed_volume(&connection, &project_a);
        chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_a.clone(),
                volume_id: volume_a,
                parent_id: None,
                title: "命中章节".to_string(),
            },
        )
        .expect("chapter");

        let foreign_type = knowledge_type_service::create_custom_knowledge_type(
            &connection,
            CreateCustomKnowledgeTypeInput {
                project_id: project_b,
                name: "ForeignType".to_string(),
                description: None,
                schema: None,
            },
        )
        .expect("foreign type");

        let err = search_project(
            &connection,
            &project_a,
            "命中",
            Some(&foreign_type.id),
            None,
        )
        .expect_err("foreign type with non-empty query");
        assert!(
            matches!(err, AppError::Validation(_)),
            "must Validation, not empty hits: {err:?}"
        );
    }

    #[test]
    fn non_empty_query_rejects_foreign_tag_id() {
        let connection = setup();
        let project_a = seed_project(&connection, "A");
        let project_b = seed_project(&connection, "B");
        let volume_a = seed_volume(&connection, &project_a);
        chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_a.clone(),
                volume_id: volume_a,
                parent_id: None,
                title: "命中章节".to_string(),
            },
        )
        .expect("chapter");

        let tag_b = tag_service::create_tag(
            &connection,
            CreateTagInput {
                project_id: project_b,
                name: "跨项目筛选".to_string(),
            },
        )
        .expect("tag b");

        let err = search_project(&connection, &project_a, "命中", None, Some(&tag_b.id))
            .expect_err("foreign tag with non-empty query");
        assert!(
            matches!(err, AppError::Validation(_)),
            "must Validation, not empty hits: {err:?}"
        );
    }

    #[test]
    fn type_id_filters_entries_only() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let volume_id = seed_volume(&connection, &project_id);

        chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_id.clone(),
                volume_id,
                parent_id: None,
                title: "共享关键词章节".to_string(),
            },
        )
        .expect("chapter");
        knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_id.clone(),
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: "共享关键词角色".to_string(),
                summary: None,
                content: None,
                custom_fields: None,
            },
        )
        .expect("character");
        let location = knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_id.clone(),
                type_id: BUILTIN_LOCATION_ID.to_string(),
                name: "共享关键词地点".to_string(),
                summary: None,
                content: None,
                custom_fields: None,
            },
        )
        .expect("location");

        let hits = search_project(
            &connection,
            &project_id,
            "共享关键词",
            Some(BUILTIN_LOCATION_ID),
            None,
        )
        .expect("search");
        assert_eq!(hits.len(), 2);
        assert!(matches!(
            &hits[0],
            SearchHit::Chapter {
                title,
                ..
            } if title == "共享关键词章节"
        ));
        assert!(matches!(
            &hits[1],
            SearchHit::KnowledgeEntry { id, .. } if id == &location.id
        ));
    }

    #[test]
    fn tag_id_filters_entries_only() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let volume_id = seed_volume(&connection, &project_id);
        let tag = tag_service::create_tag(
            &connection,
            CreateTagInput {
                project_id: project_id.clone(),
                name: "标记".to_string(),
            },
        )
        .expect("tag");

        chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_id.clone(),
                volume_id,
                parent_id: None,
                title: "标签关键词章节".to_string(),
            },
        )
        .expect("chapter");
        let tagged = knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_id.clone(),
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: "标签关键词已标记".to_string(),
                summary: None,
                content: None,
                custom_fields: None,
            },
        )
        .expect("tagged");
        tag_service::attach_tag_to_entry(&connection, &tagged.id, &tag.id).expect("attach");
        knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_id.clone(),
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: "标签关键词未标记".to_string(),
                summary: None,
                content: None,
                custom_fields: None,
            },
        )
        .expect("untagged");

        let hits = search_project(&connection, &project_id, "标签关键词", None, Some(&tag.id))
            .expect("search");
        assert_eq!(hits.len(), 2);
        assert!(matches!(hits[0], SearchHit::Chapter { .. }));
        assert!(matches!(
            &hits[1],
            SearchHit::KnowledgeEntry { id, .. } if id == &tagged.id
        ));
    }

    #[test]
    fn chapters_sort_before_entries_and_ids_break_ties() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let volume_id = seed_volume(&connection, &project_id);

        // Insert entry before chapter; sort must still put chapter first.
        knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_id.clone(),
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: "同名结果".to_string(),
                summary: None,
                content: None,
                custom_fields: None,
            },
        )
        .expect("entry");
        chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_id.clone(),
                volume_id: volume_id.clone(),
                parent_id: None,
                title: "同名结果".to_string(),
            },
        )
        .expect("chapter");

        // Two chapters with same title — order by id ASC.
        let first = chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_id.clone(),
                volume_id: volume_id.clone(),
                parent_id: None,
                title: "并列章节".to_string(),
            },
        )
        .expect("c1");
        let second = chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_id.clone(),
                volume_id,
                parent_id: None,
                title: "并列章节".to_string(),
            },
        )
        .expect("c2");

        let hits =
            search_project(&connection, &project_id, "同名结果", None, None).expect("tie kind");
        assert_eq!(hits.len(), 2);
        assert!(matches!(hits[0], SearchHit::Chapter { .. }));
        assert!(matches!(hits[1], SearchHit::KnowledgeEntry { .. }));

        let tied =
            search_project(&connection, &project_id, "并列章节", None, None).expect("tie id");
        assert_eq!(tied.len(), 2);
        let ids: Vec<&str> = tied
            .iter()
            .map(|hit| match hit {
                SearchHit::Chapter { id, .. } => id.as_str(),
                SearchHit::KnowledgeEntry { id, .. } => id.as_str(),
            })
            .collect();
        let mut expected = vec![first.id.as_str(), second.id.as_str()];
        expected.sort();
        assert_eq!(ids, expected);
    }

    #[test]
    fn results_are_capped_at_one_hundred_after_merge() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let volume_id = seed_volume(&connection, &project_id);

        for index in 0..60 {
            chapter_service::create_chapter(
                &connection,
                CreateChapterInput {
                    project_id: project_id.clone(),
                    volume_id: volume_id.clone(),
                    parent_id: None,
                    title: format!("批量命中章节 {index:03}"),
                },
            )
            .expect("chapter");
        }
        for index in 0..60 {
            knowledge_entry_service::create_knowledge_entry(
                &connection,
                CreateKnowledgeEntryInput {
                    project_id: project_id.clone(),
                    type_id: BUILTIN_CHARACTER_ID.to_string(),
                    name: format!("批量命中条目 {index:03}"),
                    summary: None,
                    content: None,
                    custom_fields: None,
                },
            )
            .expect("entry");
        }

        let hits =
            search_project(&connection, &project_id, "批量命中", None, None).expect("search");
        assert_eq!(hits.len(), 100);
        // 60 chapters sort before entries; merged cap keeps all chapters then 40 entries.
        assert!(hits[..60]
            .iter()
            .all(|hit| matches!(hit, SearchHit::Chapter { .. })));
        assert!(hits[60..]
            .iter()
            .all(|hit| matches!(hit, SearchHit::KnowledgeEntry { .. })));
    }

    #[test]
    fn matched_fields_follow_sql_flags_in_fixed_order() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let volume_id = seed_volume(&connection, &project_id);

        let chapter = chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_id.clone(),
                volume_id,
                parent_id: None,
                title: "双命中标题关键词".to_string(),
            },
        )
        .expect("chapter");
        chapter_service::save_chapter_content(
            &connection,
            SaveChapterContentInput {
                id: chapter.id.clone(),
                content: "正文也有关键词在这里".to_string(),
            },
        )
        .expect("content");

        let entry = knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_id.clone(),
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: "关键词名字".to_string(),
                summary: Some("关键词摘要".to_string()),
                content: Some("关键词正文".to_string()),
                custom_fields: None,
            },
        )
        .expect("entry");

        let hits = search_project(&connection, &project_id, "关键词", None, None).expect("search");
        let chapter_hit = hits
            .iter()
            .find_map(|hit| match hit {
                SearchHit::Chapter {
                    id, matched_fields, ..
                } if id == &chapter.id => Some(matched_fields.clone()),
                _ => None,
            })
            .expect("chapter hit");
        assert_eq!(
            chapter_hit,
            vec!["title".to_string(), "content".to_string()]
        );

        let entry_hit = hits
            .iter()
            .find_map(|hit| match hit {
                SearchHit::KnowledgeEntry {
                    id, matched_fields, ..
                } if id == &entry.id => Some(matched_fields.clone()),
                _ => None,
            })
            .expect("entry hit");
        assert_eq!(
            entry_hit,
            vec![
                "name".to_string(),
                "summary".to_string(),
                "content".to_string()
            ]
        );
    }

    #[test]
    fn search_project_isolates_identical_chapter_and_entry_queries_across_projects() {
        let connection = setup();
        let project_a = seed_project(&connection, "A");
        let project_b = seed_project(&connection, "B");
        let volume_a = seed_volume(&connection, &project_a);
        let volume_b = seed_volume(&connection, &project_b);

        let chapter_a = chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_a.clone(),
                volume_id: volume_a,
                parent_id: None,
                title: "共享检索词章节".to_string(),
            },
        )
        .expect("chapter a");
        chapter_service::save_chapter_content(
            &connection,
            SaveChapterContentInput {
                id: chapter_a.id.clone(),
                content: "正文含共享检索词".to_string(),
            },
        )
        .expect("content a");
        let entry_a = knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_a.clone(),
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: "共享检索词角色".to_string(),
                summary: Some("共享检索词摘要".to_string()),
                content: Some("共享检索词正文".to_string()),
                custom_fields: None,
            },
        )
        .expect("entry a");

        let chapter_b = chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_b.clone(),
                volume_id: volume_b,
                parent_id: None,
                title: "共享检索词章节".to_string(),
            },
        )
        .expect("chapter b");
        chapter_service::save_chapter_content(
            &connection,
            SaveChapterContentInput {
                id: chapter_b.id.clone(),
                content: "正文含共享检索词".to_string(),
            },
        )
        .expect("content b");
        let entry_b = knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_b.clone(),
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: "共享检索词角色".to_string(),
                summary: Some("共享检索词摘要".to_string()),
                content: Some("共享检索词正文".to_string()),
                custom_fields: None,
            },
        )
        .expect("entry b");

        let query = "共享检索词";
        let hits_a = search_project(&connection, &project_a, query, None, None).expect("search a");
        let hits_b = search_project(&connection, &project_b, query, None, None).expect("search b");

        assert_eq!(hits_a.len(), 2, "A should hit one chapter and one entry");
        assert_eq!(hits_b.len(), 2, "B should hit one chapter and one entry");

        let mut a_chapter_ids = Vec::new();
        let mut a_entry_ids = Vec::new();
        for hit in &hits_a {
            match hit {
                SearchHit::Chapter { id, project_id, .. } => {
                    assert_eq!(project_id, &project_a);
                    a_chapter_ids.push(id.clone());
                }
                SearchHit::KnowledgeEntry { id, project_id, .. } => {
                    assert_eq!(project_id, &project_a);
                    a_entry_ids.push(id.clone());
                }
            }
        }
        assert_eq!(a_chapter_ids, vec![chapter_a.id.clone()]);
        assert_eq!(a_entry_ids, vec![entry_a.id.clone()]);
        assert!(!a_chapter_ids.contains(&chapter_b.id));
        assert!(!a_entry_ids.contains(&entry_b.id));

        let mut b_chapter_ids = Vec::new();
        let mut b_entry_ids = Vec::new();
        for hit in &hits_b {
            match hit {
                SearchHit::Chapter { id, project_id, .. } => {
                    assert_eq!(project_id, &project_b);
                    b_chapter_ids.push(id.clone());
                }
                SearchHit::KnowledgeEntry { id, project_id, .. } => {
                    assert_eq!(project_id, &project_b);
                    b_entry_ids.push(id.clone());
                }
            }
        }
        assert_eq!(b_chapter_ids, vec![chapter_b.id.clone()]);
        assert_eq!(b_entry_ids, vec![entry_b.id.clone()]);
        assert!(!b_chapter_ids.contains(&chapter_a.id));
        assert!(!b_entry_ids.contains(&entry_a.id));
    }

    /// Oracle: unbounded SQL sources → same Rust merge/sort/truncate as production.
    fn search_project_oracle(
        connection: &Connection,
        project_id: &str,
        query: &str,
        type_id: Option<&str>,
        tag_id: Option<&str>,
    ) -> Result<Vec<SearchHit>, AppError> {
        project_guard::require_existing_project(connection, project_id)?;
        let trimmed = query.trim();
        if let Some(type_id) = type_id {
            knowledge_entry_service::resolve_usable_type(connection, project_id, type_id)?;
        }
        if let Some(tag_id) = tag_id {
            knowledge_entry_service::resolve_project_tag(connection, project_id, tag_id)?;
        }
        if trimmed.is_empty() {
            return Ok(Vec::new());
        }
        let pattern = format!("%{}%", escape_like_pattern(trimmed));
        let chapters =
            search_repository::search_chapters_unbounded(connection, project_id, &pattern)?;
        let entries = search_repository::search_knowledge_entries_unbounded(
            connection, project_id, &pattern, type_id, tag_id,
        )?;
        let mut hits: Vec<SearchHit> = Vec::with_capacity(chapters.len() + entries.len());
        hits.extend(chapters.into_iter().map(chapter_hit));
        hits.extend(entries.into_iter().map(entry_hit));
        hits.sort_by(|left, right| {
            search_kind_rank(left)
                .cmp(&search_kind_rank(right))
                .then_with(|| search_display_name(left).cmp(search_display_name(right)))
                .then_with(|| search_id(left).cmp(search_id(right)))
        });
        hits.truncate(SEARCH_RESULT_LIMIT);
        Ok(hits)
    }

    fn hit_fingerprint(hit: &SearchHit) -> (u8, String, String) {
        (
            search_kind_rank(hit),
            search_display_name(hit).to_string(),
            search_id(hit).to_string(),
        )
    }

    fn assert_same_hit_order(actual: &[SearchHit], oracle: &[SearchHit]) {
        let left: Vec<_> = actual.iter().map(hit_fingerprint).collect();
        let right: Vec<_> = oracle.iter().map(hit_fingerprint).collect();
        assert_eq!(
            left, right,
            "LIMIT pushdown must match unbounded oracle ID order"
        );
    }

    fn seed_n_chapters(
        connection: &Connection,
        project_id: &str,
        volume_id: &str,
        n: usize,
        title_prefix: &str,
        marker: &str,
    ) -> Vec<String> {
        let mut ids = Vec::with_capacity(n);
        for index in 0..n {
            // Zero-padded titles keep lexicographic order aligned with creation intent.
            let title = format!("{title_prefix}{index:04} {marker}");
            let chapter = chapter_service::create_chapter(
                connection,
                CreateChapterInput {
                    project_id: project_id.to_string(),
                    volume_id: volume_id.to_string(),
                    parent_id: None,
                    title,
                },
            )
            .expect("chapter");
            ids.push(chapter.id);
        }
        ids
    }

    fn seed_n_entries(
        connection: &Connection,
        project_id: &str,
        n: usize,
        name_prefix: &str,
        marker: &str,
        type_id: &str,
    ) -> Vec<String> {
        let mut ids = Vec::with_capacity(n);
        for index in 0..n {
            let name = format!("{name_prefix}{index:04} {marker}");
            let entry = knowledge_entry_service::create_knowledge_entry(
                connection,
                CreateKnowledgeEntryInput {
                    project_id: project_id.to_string(),
                    type_id: type_id.to_string(),
                    name,
                    summary: Some(format!("{marker} summary {index}")),
                    content: Some(format!("{marker} body {index}")),
                    custom_fields: None,
                },
            )
            .expect("entry");
            ids.push(entry.id);
        }
        ids
    }

    #[test]
    fn limit_pushdown_matches_oracle_empty_and_few() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let volume_id = seed_volume(&connection, &project_id);
        seed_n_chapters(&connection, &project_id, &volume_id, 3, "Ch", "MARK");
        seed_n_entries(
            &connection,
            &project_id,
            2,
            "En",
            "MARK",
            BUILTIN_CHARACTER_ID,
        );

        for query in ["ZZ_NONE", "MARK"] {
            let actual =
                search_project(&connection, &project_id, query, None, None).expect("actual");
            let oracle =
                search_project_oracle(&connection, &project_id, query, None, None).expect("oracle");
            assert_same_hit_order(&actual, &oracle);
        }
    }

    #[test]
    fn limit_pushdown_matches_oracle_when_chapters_exceed_100() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let volume_id = seed_volume(&connection, &project_id);
        seed_n_chapters(&connection, &project_id, &volume_id, 120, "Ch", "HITC");
        seed_n_entries(
            &connection,
            &project_id,
            10,
            "En",
            "HITC",
            BUILTIN_CHARACTER_ID,
        );

        let actual = search_project(&connection, &project_id, "HITC", None, None).expect("actual");
        let oracle =
            search_project_oracle(&connection, &project_id, "HITC", None, None).expect("oracle");
        assert_eq!(actual.len(), 100);
        assert!(actual
            .iter()
            .all(|hit| matches!(hit, SearchHit::Chapter { .. })));
        assert_same_hit_order(&actual, &oracle);
    }

    #[test]
    fn limit_pushdown_matches_oracle_when_entries_exceed_100() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let _volume_id = seed_volume(&connection, &project_id);
        seed_n_entries(
            &connection,
            &project_id,
            130,
            "En",
            "HITE",
            BUILTIN_CHARACTER_ID,
        );

        let actual = search_project(&connection, &project_id, "HITE", None, None).expect("actual");
        let oracle =
            search_project_oracle(&connection, &project_id, "HITE", None, None).expect("oracle");
        assert_eq!(actual.len(), 100);
        assert!(actual
            .iter()
            .all(|hit| matches!(hit, SearchHit::KnowledgeEntry { .. })));
        assert_same_hit_order(&actual, &oracle);
    }

    #[test]
    fn limit_pushdown_matches_oracle_mixed_and_partial_chapter_prefix() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let volume_id = seed_volume(&connection, &project_id);
        // 40 chapters + 120 entries → final = 40 chapters + 60 entries.
        seed_n_chapters(&connection, &project_id, &volume_id, 40, "Ch", "MIX");
        seed_n_entries(
            &connection,
            &project_id,
            120,
            "En",
            "MIX",
            BUILTIN_CHARACTER_ID,
        );

        let actual = search_project(&connection, &project_id, "MIX", None, None).expect("actual");
        let oracle =
            search_project_oracle(&connection, &project_id, "MIX", None, None).expect("oracle");
        assert_eq!(actual.len(), 100);
        let chapter_count = actual
            .iter()
            .filter(|hit| matches!(hit, SearchHit::Chapter { .. }))
            .count();
        let entry_count = actual.len() - chapter_count;
        assert_eq!(chapter_count, 40);
        assert_eq!(entry_count, 60);
        assert_same_hit_order(&actual, &oracle);
    }

    #[test]
    fn limit_pushdown_matches_oracle_both_sources_over_100() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let volume_id = seed_volume(&connection, &project_id);
        seed_n_chapters(&connection, &project_id, &volume_id, 110, "Ch", "BOTH");
        seed_n_entries(
            &connection,
            &project_id,
            110,
            "En",
            "BOTH",
            BUILTIN_CHARACTER_ID,
        );

        let actual = search_project(&connection, &project_id, "BOTH", None, None).expect("actual");
        let oracle =
            search_project_oracle(&connection, &project_id, "BOTH", None, None).expect("oracle");
        assert_eq!(actual.len(), 100);
        assert!(actual
            .iter()
            .all(|hit| matches!(hit, SearchHit::Chapter { .. })));
        assert_same_hit_order(&actual, &oracle);
    }

    #[test]
    fn limit_pushdown_matches_oracle_same_name_id_tiebreak() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let volume_id = seed_volume(&connection, &project_id);

        // Same title; id UUID order is the tie-break under BINARY/Rust Ord.
        let mut chapter_ids = Vec::new();
        for _ in 0..5 {
            let chapter = chapter_service::create_chapter(
                &connection,
                CreateChapterInput {
                    project_id: project_id.clone(),
                    volume_id: volume_id.clone(),
                    parent_id: None,
                    title: "同名章节 TIE".to_string(),
                },
            )
            .expect("chapter");
            chapter_ids.push(chapter.id);
        }
        let mut entry_ids = Vec::new();
        for _ in 0..5 {
            let entry = knowledge_entry_service::create_knowledge_entry(
                &connection,
                CreateKnowledgeEntryInput {
                    project_id: project_id.clone(),
                    type_id: BUILTIN_CHARACTER_ID.to_string(),
                    name: "同名条目 TIE".to_string(),
                    summary: None,
                    content: None,
                    custom_fields: None,
                },
            )
            .expect("entry");
            entry_ids.push(entry.id);
        }

        let actual = search_project(&connection, &project_id, "TIE", None, None).expect("actual");
        let oracle =
            search_project_oracle(&connection, &project_id, "TIE", None, None).expect("oracle");
        assert_eq!(actual.len(), 10);
        assert_same_hit_order(&actual, &oracle);

        let mut sorted_chapter_ids = chapter_ids.clone();
        sorted_chapter_ids.sort();
        let actual_chapter_ids: Vec<_> = actual
            .iter()
            .filter_map(|hit| match hit {
                SearchHit::Chapter { id, .. } => Some(id.clone()),
                _ => None,
            })
            .collect();
        assert_eq!(actual_chapter_ids, sorted_chapter_ids);
    }

    #[test]
    fn limit_pushdown_matches_oracle_with_type_and_tag_filters() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let _volume_id = seed_volume(&connection, &project_id);
        let tag = tag_service::create_tag(
            &connection,
            CreateTagInput {
                project_id: project_id.clone(),
                name: "filter-tag".to_string(),
            },
        )
        .expect("tag");

        seed_n_entries(
            &connection,
            &project_id,
            40,
            "Char",
            "FILT",
            BUILTIN_CHARACTER_ID,
        );
        seed_n_entries(
            &connection,
            &project_id,
            40,
            "Loc",
            "FILT",
            BUILTIN_LOCATION_ID,
        );

        // Attach tag to first 25 character entries (by listing then attaching).
        let characters = knowledge_entry_service::list_knowledge_entries(
            &connection,
            &project_id,
            Some(BUILTIN_CHARACTER_ID),
            None,
        )
        .expect("list");
        for entry in characters.iter().take(25) {
            tag_service::attach_tag_to_entry(&connection, &entry.id, &tag.id).expect("attach");
        }

        for (type_id, tag_id) in [
            (Some(BUILTIN_CHARACTER_ID), None),
            (None, Some(tag.id.as_str())),
            (Some(BUILTIN_CHARACTER_ID), Some(tag.id.as_str())),
        ] {
            let actual =
                search_project(&connection, &project_id, "FILT", type_id, tag_id).expect("actual");
            let oracle = search_project_oracle(&connection, &project_id, "FILT", type_id, tag_id)
                .expect("oracle");
            assert_same_hit_order(&actual, &oracle);
        }
    }

    #[test]
    fn limit_pushdown_respects_project_isolation_against_oracle() {
        let connection = setup();
        let project_a = seed_project(&connection, "A");
        let project_b = seed_project(&connection, "B");
        let volume_a = seed_volume(&connection, &project_a);
        let volume_b = seed_volume(&connection, &project_b);
        seed_n_chapters(&connection, &project_a, &volume_a, 5, "A", "ISO");
        seed_n_chapters(&connection, &project_b, &volume_b, 5, "B", "ISO");
        seed_n_entries(
            &connection,
            &project_a,
            5,
            "Ae",
            "ISO",
            BUILTIN_CHARACTER_ID,
        );
        seed_n_entries(
            &connection,
            &project_b,
            5,
            "Be",
            "ISO",
            BUILTIN_CHARACTER_ID,
        );

        let actual_a = search_project(&connection, &project_a, "ISO", None, None).expect("a");
        let oracle_a =
            search_project_oracle(&connection, &project_a, "ISO", None, None).expect("oracle a");
        assert_same_hit_order(&actual_a, &oracle_a);
        for hit in &actual_a {
            match hit {
                SearchHit::Chapter { project_id, .. }
                | SearchHit::KnowledgeEntry { project_id, .. } => {
                    assert_eq!(project_id, &project_a);
                }
            }
        }
    }
}
