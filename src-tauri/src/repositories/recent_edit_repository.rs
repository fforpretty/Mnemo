use rusqlite::{params, Connection};

use crate::error::AppError;
use crate::models::RecentlyEditedItem;

/// Recent chapters + knowledge entries across non-archived projects.
///
/// Ordered by `updated_at DESC`, then `id ASC` for stable ties.
pub fn list_recently_edited(
    connection: &Connection,
    limit: usize,
) -> Result<Vec<RecentlyEditedItem>, AppError> {
    if limit == 0 {
        return Ok(Vec::new());
    }

    let mut statement = connection.prepare(
        "SELECT kind, id, project_id, project_name, title, updated_at, volume_id, type_id
         FROM (
             SELECT
                 'chapter' AS kind,
                 c.id AS id,
                 c.project_id AS project_id,
                 p.name AS project_name,
                 c.title AS title,
                 c.updated_at AS updated_at,
                 c.volume_id AS volume_id,
                 NULL AS type_id
             FROM chapters c
             INNER JOIN projects p ON p.id = c.project_id
             WHERE p.status != 'archived'
             UNION ALL
             SELECT
                 'knowledge_entry' AS kind,
                 e.id AS id,
                 e.project_id AS project_id,
                 p.name AS project_name,
                 e.name AS title,
                 e.updated_at AS updated_at,
                 NULL AS volume_id,
                 e.type_id AS type_id
             FROM knowledge_entries e
             INNER JOIN projects p ON p.id = e.project_id
             WHERE p.status != 'archived'
         )
         ORDER BY updated_at DESC, id ASC
         LIMIT ?1",
    )?;

    let rows = statement.query_map(params![limit as i64], |row| {
        let kind: String = row.get(0)?;
        let id: String = row.get(1)?;
        let project_id: String = row.get(2)?;
        let project_name: String = row.get(3)?;
        let title: String = row.get(4)?;
        let updated_at: String = row.get(5)?;
        let volume_id: Option<String> = row.get(6)?;
        let type_id: Option<String> = row.get(7)?;
        Ok((
            kind,
            id,
            project_id,
            project_name,
            title,
            updated_at,
            volume_id,
            type_id,
        ))
    })?;

    let mut items = Vec::new();
    for row in rows {
        let (kind, id, project_id, project_name, title, updated_at, volume_id, type_id) = row?;
        match kind.as_str() {
            "chapter" => {
                let Some(volume_id) = volume_id else {
                    return Err(AppError::Internal(
                        "recent chapter row missing volume_id".into(),
                    ));
                };
                items.push(RecentlyEditedItem::Chapter {
                    id,
                    project_id,
                    project_name,
                    volume_id,
                    title,
                    updated_at,
                });
            }
            "knowledge_entry" => {
                let Some(type_id) = type_id else {
                    return Err(AppError::Internal(
                        "recent knowledge entry row missing type_id".into(),
                    ));
                };
                items.push(RecentlyEditedItem::KnowledgeEntry {
                    id,
                    project_id,
                    project_name,
                    type_id,
                    name: title,
                    updated_at,
                });
            }
            other => {
                return Err(AppError::Internal(format!(
                    "unknown recently-edited kind: {other}"
                )));
            }
        }
    }

    Ok(items)
}
