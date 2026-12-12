use rusqlite::{params, Connection};

use crate::error::AppError;

/// Per-source cap aligned with [`crate::services::search_service`] final truncate.
///
/// ORDER BY mirrors Rust secondary keys (`title`/`name`, then `id`) under SQLite
/// BINARY collation, which matches Rust `str` byte-wise `Ord` for UTF-8 TEXT.
pub const SEARCH_SOURCE_LIMIT: usize = 100;

/// Chapter row returned by search. Content is not included; match flags mirror LIKE.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChapterSearchRow {
    pub id: String,
    pub project_id: String,
    pub volume_id: String,
    pub title: String,
    pub match_title: bool,
    pub match_content: bool,
}

/// Knowledge entry row returned by search. Content is not included; match flags mirror LIKE.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KnowledgeEntrySearchRow {
    pub id: String,
    pub project_id: String,
    pub type_id: String,
    pub name: String,
    pub summary: String,
    pub match_name: bool,
    pub match_summary: bool,
    pub match_content: bool,
}

/// Search chapters in one project. `pattern` must already be escaped and wrapped with `%`.
///
/// Returns at most [`SEARCH_SOURCE_LIMIT`] rows ordered by `title ASC, id ASC`.
pub fn search_chapters(
    connection: &Connection,
    project_id: &str,
    pattern: &str,
) -> Result<Vec<ChapterSearchRow>, AppError> {
    search_chapters_limited(connection, project_id, pattern, Some(SEARCH_SOURCE_LIMIT))
}

/// Unbounded chapter search for equivalence oracles (no SQL LIMIT).
#[cfg(test)]
pub(crate) fn search_chapters_unbounded(
    connection: &Connection,
    project_id: &str,
    pattern: &str,
) -> Result<Vec<ChapterSearchRow>, AppError> {
    search_chapters_limited(connection, project_id, pattern, None)
}

fn search_chapters_limited(
    connection: &Connection,
    project_id: &str,
    pattern: &str,
    limit: Option<usize>,
) -> Result<Vec<ChapterSearchRow>, AppError> {
    let sql = format!(
        "SELECT
            id,
            project_id,
            volume_id,
            title,
            CASE WHEN title LIKE ?2 ESCAPE '\\' THEN 1 ELSE 0 END AS match_title,
            CASE WHEN content LIKE ?2 ESCAPE '\\' THEN 1 ELSE 0 END AS match_content
         FROM chapters
         WHERE project_id = ?1
           AND (
                title LIKE ?2 ESCAPE '\\'
                OR content LIKE ?2 ESCAPE '\\'
           )
         ORDER BY title ASC, id ASC
         {limit_sql}",
        limit_sql = match limit {
            Some(_) => "LIMIT ?3",
            None => "",
        }
    );
    let mut statement = connection.prepare(&sql)?;
    let rows = match limit {
        Some(limit) => statement.query_map(
            params![project_id, pattern, limit as i64],
            map_chapter_search_row,
        )?,
        None => statement.query_map(params![project_id, pattern], map_chapter_search_row)?,
    };

    let mut results = Vec::new();
    for row in rows {
        results.push(row?);
    }
    Ok(results)
}

fn map_chapter_search_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ChapterSearchRow> {
    Ok(ChapterSearchRow {
        id: row.get(0)?,
        project_id: row.get(1)?,
        volume_id: row.get(2)?,
        title: row.get(3)?,
        match_title: row.get::<_, i64>(4)? != 0,
        match_content: row.get::<_, i64>(5)? != 0,
    })
}

/// Search knowledge entries in one project. `pattern` must already be escaped and wrapped with `%`.
///
/// Returns at most [`SEARCH_SOURCE_LIMIT`] rows ordered by `name ASC, id ASC`.
pub fn search_knowledge_entries(
    connection: &Connection,
    project_id: &str,
    pattern: &str,
    type_id: Option<&str>,
    tag_id: Option<&str>,
) -> Result<Vec<KnowledgeEntrySearchRow>, AppError> {
    search_knowledge_entries_limited(
        connection,
        project_id,
        pattern,
        type_id,
        tag_id,
        Some(SEARCH_SOURCE_LIMIT),
    )
}

/// Unbounded entry search for equivalence oracles (no SQL LIMIT).
#[cfg(test)]
pub(crate) fn search_knowledge_entries_unbounded(
    connection: &Connection,
    project_id: &str,
    pattern: &str,
    type_id: Option<&str>,
    tag_id: Option<&str>,
) -> Result<Vec<KnowledgeEntrySearchRow>, AppError> {
    search_knowledge_entries_limited(connection, project_id, pattern, type_id, tag_id, None)
}

fn search_knowledge_entries_limited(
    connection: &Connection,
    project_id: &str,
    pattern: &str,
    type_id: Option<&str>,
    tag_id: Option<&str>,
    limit: Option<usize>,
) -> Result<Vec<KnowledgeEntrySearchRow>, AppError> {
    match (type_id, tag_id) {
        (None, None) => {
            let sql = format!(
                "SELECT
                    e.id,
                    e.project_id,
                    e.type_id,
                    e.name,
                    e.summary,
                    CASE WHEN e.name LIKE ?2 ESCAPE '\\' THEN 1 ELSE 0 END AS match_name,
                    CASE WHEN e.summary LIKE ?2 ESCAPE '\\' THEN 1 ELSE 0 END AS match_summary,
                    CASE WHEN e.content LIKE ?2 ESCAPE '\\' THEN 1 ELSE 0 END AS match_content
                 FROM knowledge_entries e
                 WHERE e.project_id = ?1
                   AND (
                        e.name LIKE ?2 ESCAPE '\\'
                        OR e.summary LIKE ?2 ESCAPE '\\'
                        OR e.content LIKE ?2 ESCAPE '\\'
                   )
                 ORDER BY e.name ASC, e.id ASC
                 {limit_sql}",
                limit_sql = match limit {
                    Some(_) => "LIMIT ?3",
                    None => "",
                }
            );
            match limit {
                Some(limit) => search_entries_inner(
                    connection,
                    &sql,
                    params![project_id, pattern, limit as i64],
                ),
                None => search_entries_inner(connection, &sql, params![project_id, pattern]),
            }
        }
        (Some(type_id), None) => {
            let sql = format!(
                "SELECT
                    e.id,
                    e.project_id,
                    e.type_id,
                    e.name,
                    e.summary,
                    CASE WHEN e.name LIKE ?2 ESCAPE '\\' THEN 1 ELSE 0 END AS match_name,
                    CASE WHEN e.summary LIKE ?2 ESCAPE '\\' THEN 1 ELSE 0 END AS match_summary,
                    CASE WHEN e.content LIKE ?2 ESCAPE '\\' THEN 1 ELSE 0 END AS match_content
                 FROM knowledge_entries e
                 WHERE e.project_id = ?1
                   AND e.type_id = ?3
                   AND (
                        e.name LIKE ?2 ESCAPE '\\'
                        OR e.summary LIKE ?2 ESCAPE '\\'
                        OR e.content LIKE ?2 ESCAPE '\\'
                   )
                 ORDER BY e.name ASC, e.id ASC
                 {limit_sql}",
                limit_sql = match limit {
                    Some(_) => "LIMIT ?4",
                    None => "",
                }
            );
            match limit {
                Some(limit) => search_entries_inner(
                    connection,
                    &sql,
                    params![project_id, pattern, type_id, limit as i64],
                ),
                None => {
                    search_entries_inner(connection, &sql, params![project_id, pattern, type_id])
                }
            }
        }
        (None, Some(tag_id)) => {
            let sql = format!(
                "SELECT
                    e.id,
                    e.project_id,
                    e.type_id,
                    e.name,
                    e.summary,
                    CASE WHEN e.name LIKE ?2 ESCAPE '\\' THEN 1 ELSE 0 END AS match_name,
                    CASE WHEN e.summary LIKE ?2 ESCAPE '\\' THEN 1 ELSE 0 END AS match_summary,
                    CASE WHEN e.content LIKE ?2 ESCAPE '\\' THEN 1 ELSE 0 END AS match_content
                 FROM knowledge_entries e
                 WHERE e.project_id = ?1
                   AND EXISTS (
                        SELECT 1 FROM knowledge_entry_tags ket
                        WHERE ket.entry_id = e.id
                          AND ket.tag_id = ?3
                          AND ket.project_id = ?1
                   )
                   AND (
                        e.name LIKE ?2 ESCAPE '\\'
                        OR e.summary LIKE ?2 ESCAPE '\\'
                        OR e.content LIKE ?2 ESCAPE '\\'
                   )
                 ORDER BY e.name ASC, e.id ASC
                 {limit_sql}",
                limit_sql = match limit {
                    Some(_) => "LIMIT ?4",
                    None => "",
                }
            );
            match limit {
                Some(limit) => search_entries_inner(
                    connection,
                    &sql,
                    params![project_id, pattern, tag_id, limit as i64],
                ),
                None => {
                    search_entries_inner(connection, &sql, params![project_id, pattern, tag_id])
                }
            }
        }
        (Some(type_id), Some(tag_id)) => {
            let sql = format!(
                "SELECT
                    e.id,
                    e.project_id,
                    e.type_id,
                    e.name,
                    e.summary,
                    CASE WHEN e.name LIKE ?2 ESCAPE '\\' THEN 1 ELSE 0 END AS match_name,
                    CASE WHEN e.summary LIKE ?2 ESCAPE '\\' THEN 1 ELSE 0 END AS match_summary,
                    CASE WHEN e.content LIKE ?2 ESCAPE '\\' THEN 1 ELSE 0 END AS match_content
                 FROM knowledge_entries e
                 WHERE e.project_id = ?1
                   AND e.type_id = ?3
                   AND EXISTS (
                        SELECT 1 FROM knowledge_entry_tags ket
                        WHERE ket.entry_id = e.id
                          AND ket.tag_id = ?4
                          AND ket.project_id = ?1
                   )
                   AND (
                        e.name LIKE ?2 ESCAPE '\\'
                        OR e.summary LIKE ?2 ESCAPE '\\'
                        OR e.content LIKE ?2 ESCAPE '\\'
                   )
                 ORDER BY e.name ASC, e.id ASC
                 {limit_sql}",
                limit_sql = match limit {
                    Some(_) => "LIMIT ?5",
                    None => "",
                }
            );
            match limit {
                Some(limit) => search_entries_inner(
                    connection,
                    &sql,
                    params![project_id, pattern, type_id, tag_id, limit as i64],
                ),
                None => search_entries_inner(
                    connection,
                    &sql,
                    params![project_id, pattern, type_id, tag_id],
                ),
            }
        }
    }
}

fn search_entries_inner(
    connection: &Connection,
    sql: &str,
    params: impl rusqlite::Params,
) -> Result<Vec<KnowledgeEntrySearchRow>, AppError> {
    let mut statement = connection.prepare(sql)?;
    let rows = statement.query_map(params, |row| {
        Ok(KnowledgeEntrySearchRow {
            id: row.get(0)?,
            project_id: row.get(1)?,
            type_id: row.get(2)?,
            name: row.get(3)?,
            summary: row.get(4)?,
            match_name: row.get::<_, i64>(5)? != 0,
            match_summary: row.get::<_, i64>(6)? != 0,
            match_content: row.get::<_, i64>(7)? != 0,
        })
    })?;

    let mut results = Vec::new();
    for row in rows {
        results.push(row?);
    }
    Ok(results)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use crate::models::{
        escape_like_pattern, CreateChapterInput, CreateKnowledgeEntryInput, CreateProjectInput,
        CreateTagInput, CreateVolumeInput, ProjectStatus, BUILTIN_CHARACTER_ID,
        BUILTIN_LOCATION_ID,
    };
    use crate::services::{
        chapter_service, knowledge_entry_service, project_service, tag_service, volume_service,
    };

    fn setup() -> Connection {
        db::open_memory_migrated().expect("migrated db")
    }

    fn pattern(query: &str) -> String {
        format!("%{}%", escape_like_pattern(query))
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
    fn chapter_search_hits_chinese_title_and_content() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let volume_id = seed_volume(&connection, &project_id);

        let title_hit = chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_id.clone(),
                volume_id: volume_id.clone(),
                parent_id: None,
                title: "开场白".to_string(),
            },
        )
        .expect("chapter title");
        chapter_service::save_chapter_content(
            &connection,
            crate::models::SaveChapterContentInput {
                id: title_hit.id.clone(),
                content: "无关正文".to_string(),
            },
        )
        .expect("content");

        let content_hit = chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_id.clone(),
                volume_id,
                parent_id: None,
                title: "其他".to_string(),
            },
        )
        .expect("chapter content");
        chapter_service::save_chapter_content(
            &connection,
            crate::models::SaveChapterContentInput {
                id: content_hit.id.clone(),
                content: "这里有角色设定细节".to_string(),
            },
        )
        .expect("content");

        let by_title =
            search_chapters(&connection, &project_id, &pattern("开场")).expect("title search");
        assert_eq!(by_title.len(), 1);
        assert_eq!(by_title[0].id, title_hit.id);
        assert!(by_title[0].match_title);
        assert!(!by_title[0].match_content);

        let by_content = search_chapters(&connection, &project_id, &pattern("角色设定"))
            .expect("content search");
        assert_eq!(by_content.len(), 1);
        assert_eq!(by_content[0].id, content_hit.id);
        assert!(!by_content[0].match_title);
        assert!(by_content[0].match_content);
    }

    #[test]
    fn entry_search_hits_chinese_name_summary_and_content() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");

        let name_hit = knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_id.clone(),
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: "主角阿尔".to_string(),
                summary: Some("简介".to_string()),
                content: Some("正文".to_string()),
                custom_fields: None,
            },
        )
        .expect("name");

        let summary_hit = knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_id.clone(),
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: "配角".to_string(),
                summary: Some("擅长火系法术".to_string()),
                content: Some("正文".to_string()),
                custom_fields: None,
            },
        )
        .expect("summary");

        let content_hit = knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_id.clone(),
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: "路人".to_string(),
                summary: Some("简介".to_string()),
                content: Some("居住在北境要塞".to_string()),
                custom_fields: None,
            },
        )
        .expect("content");

        let by_name =
            search_knowledge_entries(&connection, &project_id, &pattern("阿尔"), None, None)
                .expect("name");
        assert_eq!(by_name.len(), 1);
        assert_eq!(by_name[0].id, name_hit.id);
        assert!(by_name[0].match_name);
        assert!(!by_name[0].match_summary);
        assert!(!by_name[0].match_content);

        let by_summary =
            search_knowledge_entries(&connection, &project_id, &pattern("火系"), None, None)
                .expect("summary");
        assert_eq!(by_summary.len(), 1);
        assert_eq!(by_summary[0].id, summary_hit.id);
        assert!(!by_summary[0].match_name);
        assert!(by_summary[0].match_summary);
        assert!(!by_summary[0].match_content);

        let by_content =
            search_knowledge_entries(&connection, &project_id, &pattern("北境"), None, None)
                .expect("content");
        assert_eq!(by_content.len(), 1);
        assert_eq!(by_content[0].id, content_hit.id);
        assert!(!by_content[0].match_name);
        assert!(!by_content[0].match_summary);
        assert!(by_content[0].match_content);
    }

    #[test]
    fn search_treats_percent_underscore_backslash_as_literals() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");
        let volume_id = seed_volume(&connection, &project_id);

        let chapter = chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_id.clone(),
                volume_id,
                parent_id: None,
                title: r"rate 100%_ok\done".to_string(),
            },
        )
        .expect("chapter");

        let entry = knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_id.clone(),
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: r"token 100%_ok\done".to_string(),
                summary: None,
                content: None,
                custom_fields: None,
            },
        )
        .expect("entry");

        let chapters =
            search_chapters(&connection, &project_id, &pattern(r"100%_ok\d")).expect("chapters");
        assert_eq!(chapters.len(), 1);
        assert_eq!(chapters[0].id, chapter.id);
        assert!(chapters[0].match_title);

        let entries =
            search_knowledge_entries(&connection, &project_id, &pattern(r"100%_ok\d"), None, None)
                .expect("entries");
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].id, entry.id);
        assert!(entries[0].match_name);

        // Unescaped wildcards would over-match; literal pattern must not match unrelated text.
        let noise =
            search_chapters(&connection, &project_id, &pattern("100X_okYd")).expect("noise");
        assert!(noise.is_empty());
    }

    #[test]
    fn entry_search_filters_by_type_id() {
        let connection = setup();
        let project_id = seed_project(&connection, "P");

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

        let filtered = search_knowledge_entries(
            &connection,
            &project_id,
            &pattern("共享关键词"),
            Some(BUILTIN_LOCATION_ID),
            None,
        )
        .expect("typed");
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].id, location.id);
        assert_eq!(filtered[0].type_id, BUILTIN_LOCATION_ID);
    }

    #[test]
    fn entry_search_filters_by_tag_id_and_project_scope() {
        let connection = setup();
        let project_a = seed_project(&connection, "A");
        let project_b = seed_project(&connection, "B");

        let tag_a = tag_service::create_tag(
            &connection,
            CreateTagInput {
                project_id: project_a.clone(),
                name: "阵营".to_string(),
            },
        )
        .expect("tag a");
        let tag_b = tag_service::create_tag(
            &connection,
            CreateTagInput {
                project_id: project_b.clone(),
                name: "阵营".to_string(),
            },
        )
        .expect("tag b");

        let entry_a = knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_a.clone(),
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: "可搜索条目".to_string(),
                summary: None,
                content: None,
                custom_fields: None,
            },
        )
        .expect("entry a");
        tag_service::attach_tag_to_entry(&connection, &entry_a.id, &tag_a.id).expect("attach a");

        let entry_b = knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_b.clone(),
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: "可搜索条目".to_string(),
                summary: None,
                content: None,
                custom_fields: None,
            },
        )
        .expect("entry b");
        tag_service::attach_tag_to_entry(&connection, &entry_b.id, &tag_b.id).expect("attach b");

        let in_a = search_knowledge_entries(
            &connection,
            &project_a,
            &pattern("可搜索"),
            None,
            Some(&tag_a.id),
        )
        .expect("search a");
        assert_eq!(in_a.len(), 1);
        assert_eq!(in_a[0].id, entry_a.id);

        // Tag from B must not surface A rows when searching project A (EXISTS project_id).
        let cross = search_knowledge_entries(
            &connection,
            &project_a,
            &pattern("可搜索"),
            None,
            Some(&tag_b.id),
        )
        .expect("cross tag");
        assert!(cross.is_empty());

        let in_b = search_knowledge_entries(
            &connection,
            &project_b,
            &pattern("可搜索"),
            None,
            Some(&tag_b.id),
        )
        .expect("search b");
        assert_eq!(in_b.len(), 1);
        assert_eq!(in_b[0].id, entry_b.id);
    }

    #[test]
    fn search_is_isolated_by_project_id() {
        let connection = setup();
        let project_a = seed_project(&connection, "A");
        let project_b = seed_project(&connection, "B");
        let volume_a = seed_volume(&connection, &project_a);
        let volume_b = seed_volume(&connection, &project_b);

        chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_a.clone(),
                volume_id: volume_a,
                parent_id: None,
                title: "独有章节词".to_string(),
            },
        )
        .expect("ch a");
        chapter_service::create_chapter(
            &connection,
            CreateChapterInput {
                project_id: project_b.clone(),
                volume_id: volume_b,
                parent_id: None,
                title: "独有章节词".to_string(),
            },
        )
        .expect("ch b");

        knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_a.clone(),
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: "独有条目词".to_string(),
                summary: None,
                content: None,
                custom_fields: None,
            },
        )
        .expect("e a");
        knowledge_entry_service::create_knowledge_entry(
            &connection,
            CreateKnowledgeEntryInput {
                project_id: project_b.clone(),
                type_id: BUILTIN_CHARACTER_ID.to_string(),
                name: "独有条目词".to_string(),
                summary: None,
                content: None,
                custom_fields: None,
            },
        )
        .expect("e b");

        let chapters_a =
            search_chapters(&connection, &project_a, &pattern("独有章节词")).expect("ch a");
        assert_eq!(chapters_a.len(), 1);
        assert_eq!(chapters_a[0].project_id, project_a);

        let entries_a =
            search_knowledge_entries(&connection, &project_a, &pattern("独有条目词"), None, None)
                .expect("e a");
        assert_eq!(entries_a.len(), 1);
        assert_eq!(entries_a[0].project_id, project_a);
    }
}
