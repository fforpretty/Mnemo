use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppError;
use crate::models::{Chapter, ChapterStatus, ChapterSummary};

pub fn list_summaries_by_project(
    connection: &Connection,
    project_id: &str,
) -> Result<Vec<ChapterSummary>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, project_id, volume_id, parent_id, title, sort_order, status,
                word_count, created_at, updated_at
         FROM chapters
         WHERE project_id = ?1
         ORDER BY volume_id ASC, parent_id IS NOT NULL, parent_id ASC, sort_order ASC, title ASC",
    )?;
    let rows = statement.query_map([project_id], map_chapter_summary)?;
    let mut chapters = Vec::new();
    for row in rows {
        chapters.push(row?);
    }
    Ok(chapters)
}

pub fn get_by_id(connection: &Connection, id: &str) -> Result<Option<Chapter>, AppError> {
    connection
        .query_row(
            "SELECT id, project_id, volume_id, parent_id, title, content, sort_order, status,
                    word_count, created_at, updated_at
             FROM chapters
             WHERE id = ?1",
            [id],
            map_chapter,
        )
        .optional()
        .map_err(AppError::from)
}

pub fn next_sort_order(
    connection: &Connection,
    volume_id: &str,
    parent_id: Option<&str>,
) -> Result<i64, AppError> {
    let max: Option<i64> = match parent_id {
        Some(parent) => connection.query_row(
            "SELECT MAX(sort_order) FROM chapters WHERE volume_id = ?1 AND parent_id = ?2",
            params![volume_id, parent],
            |row| row.get(0),
        )?,
        None => connection.query_row(
            "SELECT MAX(sort_order) FROM chapters WHERE volume_id = ?1 AND parent_id IS NULL",
            [volume_id],
            |row| row.get(0),
        )?,
    };
    Ok(max.unwrap_or(-1) + 1)
}

/// Full sibling chapter rows (includes `content`). Prefer [`list_sibling_sort_rows`] for reordering.
pub fn list_siblings(
    connection: &Connection,
    volume_id: &str,
    parent_id: Option<&str>,
) -> Result<Vec<Chapter>, AppError> {
    let mut statement = match parent_id {
        Some(_) => connection.prepare(
            "SELECT id, project_id, volume_id, parent_id, title, content, sort_order, status,
                    word_count, created_at, updated_at
             FROM chapters
             WHERE volume_id = ?1 AND parent_id = ?2
             ORDER BY sort_order ASC, title ASC",
        )?,
        None => connection.prepare(
            "SELECT id, project_id, volume_id, parent_id, title, content, sort_order, status,
                    word_count, created_at, updated_at
             FROM chapters
             WHERE volume_id = ?1 AND parent_id IS NULL
             ORDER BY sort_order ASC, title ASC",
        )?,
    };

    let rows = match parent_id {
        Some(parent) => statement.query_map(params![volume_id, parent], map_chapter)?,
        None => statement.query_map(params![volume_id], map_chapter)?,
    };

    let mut chapters = Vec::new();
    for row in rows {
        chapters.push(row?);
    }
    Ok(chapters)
}

/// Lightweight sibling rows for sort-order swaps (no `content` / title / status).
///
/// Filter and order match [`list_siblings`]: same `volume_id`, same `parent_id`
/// (`IS NULL` or equal), `ORDER BY sort_order ASC, title ASC`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SiblingSortRow {
    pub id: String,
    pub sort_order: i64,
}

pub fn list_sibling_sort_rows(
    connection: &Connection,
    volume_id: &str,
    parent_id: Option<&str>,
) -> Result<Vec<SiblingSortRow>, AppError> {
    let map_row = |row: &rusqlite::Row<'_>| -> rusqlite::Result<SiblingSortRow> {
        Ok(SiblingSortRow {
            id: row.get(0)?,
            sort_order: row.get(1)?,
        })
    };

    let mut siblings = Vec::new();
    match parent_id {
        Some(parent) => {
            let mut statement = connection.prepare(
                "SELECT id, sort_order
                 FROM chapters
                 WHERE volume_id = ?1 AND parent_id = ?2
                 ORDER BY sort_order ASC, title ASC",
            )?;
            for row in statement.query_map(params![volume_id, parent], map_row)? {
                siblings.push(row?);
            }
        }
        None => {
            let mut statement = connection.prepare(
                "SELECT id, sort_order
                 FROM chapters
                 WHERE volume_id = ?1 AND parent_id IS NULL
                 ORDER BY sort_order ASC, title ASC",
            )?;
            for row in statement.query_map(params![volume_id], map_row)? {
                siblings.push(row?);
            }
        }
    }
    Ok(siblings)
}

pub fn insert(connection: &Connection, chapter: &Chapter) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO chapters (
            id, project_id, volume_id, parent_id, title, content, sort_order, status,
            word_count, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        params![
            chapter.id,
            chapter.project_id,
            chapter.volume_id,
            chapter.parent_id,
            chapter.title,
            chapter.content,
            chapter.sort_order,
            chapter.status.as_str(),
            chapter.word_count,
            chapter.created_at,
            chapter.updated_at
        ],
    )?;
    Ok(())
}

pub fn update_title_and_parent(connection: &Connection, chapter: &Chapter) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE chapters
         SET title = ?2, parent_id = ?3, updated_at = ?4
         WHERE id = ?1",
        params![
            chapter.id,
            chapter.title,
            chapter.parent_id,
            chapter.updated_at
        ],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!(
            "chapter not found: {}",
            chapter.id
        )));
    }
    Ok(())
}

pub fn update_content(
    connection: &Connection,
    id: &str,
    content: &str,
    updated_at: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE chapters
         SET content = ?2, updated_at = ?3
         WHERE id = ?1",
        params![id, content, updated_at],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("chapter not found: {id}")));
    }
    Ok(())
}

pub fn set_sort_order(
    connection: &Connection,
    id: &str,
    sort_order: i64,
    updated_at: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE chapters SET sort_order = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, sort_order, updated_at],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("chapter not found: {id}")));
    }
    Ok(())
}

pub fn set_parent(
    connection: &Connection,
    id: &str,
    parent_id: Option<&str>,
    updated_at: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE chapters SET parent_id = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, parent_id, updated_at],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("chapter not found: {id}")));
    }
    Ok(())
}

/// Set `volume_id` for a chapter and all of its descendants.
pub fn set_volume_for_subtree(
    connection: &Connection,
    root_id: &str,
    volume_id: &str,
    updated_at: &str,
) -> Result<(), AppError> {
    connection.execute(
        "WITH RECURSIVE subtree(id) AS (
            SELECT id FROM chapters WHERE id = ?1
            UNION ALL
            SELECT c.id FROM chapters c
            INNER JOIN subtree s ON c.parent_id = s.id
         )
         UPDATE chapters
         SET volume_id = ?2, updated_at = ?3
         WHERE id IN (SELECT id FROM subtree)",
        params![root_id, volume_id, updated_at],
    )?;
    Ok(())
}

pub fn delete(connection: &Connection, id: &str) -> Result<(), AppError> {
    let changed = connection.execute("DELETE FROM chapters WHERE id = ?1", [id])?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("chapter not found: {id}")));
    }
    Ok(())
}

pub fn count_subtree(connection: &Connection, id: &str) -> Result<i64, AppError> {
    let count: i64 = connection.query_row(
        "WITH RECURSIVE subtree(id) AS (
            SELECT id FROM chapters WHERE id = ?1
            UNION ALL
            SELECT c.id FROM chapters c
            INNER JOIN subtree s ON c.parent_id = s.id
         )
         SELECT COUNT(*) FROM subtree",
        [id],
        |row| row.get(0),
    )?;
    Ok(count)
}

pub fn is_descendant(
    connection: &Connection,
    ancestor_id: &str,
    maybe_descendant_id: &str,
) -> Result<bool, AppError> {
    let found: i64 = connection.query_row(
        "WITH RECURSIVE subtree(id) AS (
            SELECT id FROM chapters WHERE id = ?1
            UNION ALL
            SELECT c.id FROM chapters c
            INNER JOIN subtree s ON c.parent_id = s.id
         )
         SELECT EXISTS(SELECT 1 FROM subtree WHERE id = ?2)",
        params![ancestor_id, maybe_descendant_id],
        |row| row.get(0),
    )?;
    Ok(found != 0)
}

fn map_chapter(row: &rusqlite::Row<'_>) -> rusqlite::Result<Chapter> {
    let status_raw: String = row.get(7)?;
    let status = parse_status(status_raw, 7)?;

    Ok(Chapter {
        id: row.get(0)?,
        project_id: row.get(1)?,
        volume_id: row.get(2)?,
        parent_id: row.get(3)?,
        title: row.get(4)?,
        content: row.get(5)?,
        sort_order: row.get(6)?,
        status,
        word_count: row.get(8)?,
        created_at: row.get(9)?,
        updated_at: row.get(10)?,
    })
}

fn map_chapter_summary(row: &rusqlite::Row<'_>) -> rusqlite::Result<ChapterSummary> {
    let status_raw: String = row.get(6)?;
    let status = parse_status(status_raw, 6)?;

    Ok(ChapterSummary {
        id: row.get(0)?,
        project_id: row.get(1)?,
        volume_id: row.get(2)?,
        parent_id: row.get(3)?,
        title: row.get(4)?,
        sort_order: row.get(5)?,
        status,
        word_count: row.get(7)?,
        created_at: row.get(8)?,
        updated_at: row.get(9)?,
    })
}

fn parse_status(status_raw: String, column: usize) -> rusqlite::Result<ChapterStatus> {
    ChapterStatus::parse(&status_raw).ok_or_else(|| {
        rusqlite::Error::FromSqlConversionFailure(
            column,
            rusqlite::types::Type::Text,
            Box::new(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                format!("invalid chapter status: {status_raw}"),
            )),
        )
    })
}
