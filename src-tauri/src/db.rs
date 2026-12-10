use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::Connection;

use crate::error::AppError;
use crate::time_util::utc_now_iso;

pub struct Db {
    pub connection: Mutex<Connection>,
    pub path: PathBuf,
}

const MIGRATIONS: &[(&str, &str)] = &[
    ("0001_init", include_str!("../migrations/0001_init.sql")),
    (
        "0002_projects",
        include_str!("../migrations/0002_projects.sql"),
    ),
    (
        "0003_volumes_chapters",
        include_str!("../migrations/0003_volumes_chapters.sql"),
    ),
    (
        "0004_knowledge_types_entries",
        include_str!("../migrations/0004_knowledge_types_entries.sql"),
    ),
    ("0005_tags", include_str!("../migrations/0005_tags.sql")),
    (
        "0006_relationships",
        include_str!("../migrations/0006_relationships.sql"),
    ),
];

pub fn open_and_migrate(path: &Path) -> Result<Connection, AppError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }

    let connection = Connection::open(path)?;
    connection.pragma_update(None, "foreign_keys", "ON")?;
    apply_migrations(&connection)?;
    Ok(connection)
}

#[cfg(test)]
pub fn open_memory_migrated() -> Result<Connection, AppError> {
    let connection = Connection::open_in_memory()?;
    connection.pragma_update(None, "foreign_keys", "ON")?;
    apply_migrations(&connection)?;
    Ok(connection)
}

fn apply_migrations(connection: &Connection) -> Result<(), AppError> {
    connection.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version TEXT PRIMARY KEY NOT NULL,
            applied_at TEXT NOT NULL
        );",
    )?;

    for (version, sql) in MIGRATIONS {
        let already_applied: bool = connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = ?1)",
            [version],
            |row| row.get(0),
        )?;

        if already_applied {
            continue;
        }

        connection.execute_batch(sql)?;
        connection.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
            [*version, &utc_now_iso()],
        )?;
    }

    Ok(())
}

pub fn write_health_check(connection: &Connection) -> Result<String, AppError> {
    let value = unix_now();
    connection.execute(
        "INSERT INTO app_meta (key, value) VALUES ('phase0_health', ?1)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [&value],
    )?;
    Ok(value)
}

pub fn read_meta(connection: &Connection, key: &str) -> Result<Option<String>, AppError> {
    let mut statement =
        connection.prepare("SELECT value FROM app_meta WHERE key = ?1")?;
    let mut rows = statement.query([key])?;
    match rows.next()? {
        Some(row) => Ok(Some(row.get(0)?)),
        None => Ok(None),
    }
}

fn unix_now() -> String {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs().to_string())
        .unwrap_or_else(|_| "0".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn applies_init_projects_and_structure_migrations() {
        let connection = open_memory_migrated().expect("migrated");
        let enabled: i64 = connection
            .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
            .expect("pragma");
        assert_eq!(enabled, 1);

        let written = write_health_check(&connection).expect("write");
        let read = read_meta(&connection, "phase0_health").expect("read");
        assert_eq!(read, Some(written));

        connection
            .execute_batch(
                "INSERT INTO projects (id, name, description, status, created_at, updated_at)
                 VALUES ('1', 'Test', '', 'active', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');
                 INSERT INTO volumes (id, project_id, title, description, sort_order, created_at, updated_at)
                 VALUES ('v1', '1', 'Vol', '', 0, '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');
                 INSERT INTO chapters (
                    id, project_id, volume_id, parent_id, title, content, sort_order, status,
                    word_count, created_at, updated_at
                 ) VALUES ('c1', '1', 'v1', NULL, 'Ch', '', 0, 'draft', 0, '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');",
            )
            .expect("seed structure");
        let count: i64 = connection
            .query_row("SELECT COUNT(*) FROM chapters", [], |row| row.get(0))
            .expect("count");
        assert_eq!(count, 1);

        let builtins: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM knowledge_types WHERE is_builtin = 1",
                [],
                |row| row.get(0),
            )
            .expect("builtin count");
        assert_eq!(builtins, 6);

        assert_table_exists(&connection, "tags");
        assert_table_exists(&connection, "knowledge_entry_tags");
        assert_table_exists(&connection, "relationships");
    }

    #[test]
    fn upgrades_from_0005_preserves_data_and_enforces_relationship_constraints() {
        let path = std::env::temp_dir().join(format!(
            "mnemo-rel-upgrade-{}-{}.sqlite",
            std::process::id(),
            unix_now()
        ));
        let _ = fs::remove_file(&path);

        {
            let connection = Connection::open(&path).expect("create 0005 db file");
            connection
                .pragma_update(None, "foreign_keys", "ON")
                .expect("fk on");
            connection
                .execute_batch(
                    "CREATE TABLE IF NOT EXISTS schema_migrations (
                        version TEXT PRIMARY KEY NOT NULL,
                        applied_at TEXT NOT NULL
                    );",
                )
                .expect("schema_migrations");

            for (version, sql) in MIGRATIONS
                .iter()
                .take_while(|(v, _)| *v != "0006_relationships")
            {
                connection.execute_batch(sql).expect("apply through 0005");
                connection
                    .execute(
                        "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                        [*version, "2024-01-01T00:00:00Z"],
                    )
                    .expect("record migration");
            }

            connection
                .execute_batch(
                    "INSERT INTO projects (id, name, description, status, created_at, updated_at)
                     VALUES
                       ('p1', 'Project One', '', 'active', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');
                     INSERT INTO volumes (id, project_id, title, description, sort_order, created_at, updated_at)
                     VALUES ('v1', 'p1', 'Vol', '', 0, '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');
                     INSERT INTO chapters (
                        id, project_id, volume_id, parent_id, title, content, sort_order, status,
                        word_count, created_at, updated_at
                     ) VALUES (
                        'c1', 'p1', 'v1', NULL, 'Ch', 'body', 0, 'draft', 4,
                        '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'
                     );
                     INSERT INTO knowledge_entries (
                        id, project_id, type_id, name, summary, content, custom_fields,
                        created_at, updated_at
                     ) VALUES (
                        'e1', 'p1', '11111111-1111-4111-8111-111111111101',
                        'Hero', 's', 'c', '{}',
                        '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'
                     );
                     INSERT INTO tags (id, project_id, name, created_at)
                     VALUES ('t1', 'p1', 'faction', '2024-01-01T00:00:00Z');
                     INSERT INTO knowledge_entry_tags (entry_id, tag_id, project_id, created_at)
                     VALUES ('e1', 't1', 'p1', '2024-01-01T00:00:00Z');",
                )
                .expect("seed pre-0006 data");
        }

        let connection = open_and_migrate(&path).expect("upgrade file db to 0006");
        let _ = fs::remove_file(&path);

        let enabled: i64 = connection
            .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
            .expect("pragma");
        assert_eq!(enabled, 1);

        let rel_migration: i64 = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = '0006_relationships')",
                [],
                |row| row.get(0),
            )
            .expect("0006 recorded");
        assert_eq!(rel_migration, 1);

        assert_table_exists(&connection, "relationships");

        let chapter_body: String = connection
            .query_row(
                "SELECT content FROM chapters WHERE id = 'c1'",
                [],
                |row| row.get(0),
            )
            .expect("chapter");
        assert_eq!(chapter_body, "body");

        let tag_links: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM knowledge_entry_tags WHERE entry_id = 'e1'",
                [],
                |row| row.get(0),
            )
            .expect("tag links");
        assert_eq!(tag_links, 1);

        connection
            .execute(
                "INSERT INTO relationships (
                    id, project_id, source_type, source_id, target_type, target_id,
                    relationship_type, description, created_at
                 ) VALUES (
                    'r1', 'p1', 'chapter', 'c1', 'knowledge_entry', 'e1',
                    'mentions', '', '2024-01-01T00:00:00Z'
                 )",
                [],
            )
            .expect("chapter -> entry");

        connection
            .execute(
                "INSERT INTO relationships (
                    id, project_id, source_type, source_id, target_type, target_id,
                    relationship_type, description, created_at
                 ) VALUES (
                    'r2', 'p1', 'knowledge_entry', 'e1', 'chapter', 'c1',
                    'appears_in', '', '2024-01-01T00:00:00Z'
                 )",
                [],
            )
            .expect("entry -> chapter");

        connection
            .execute(
                "INSERT INTO relationships (
                    id, project_id, source_type, source_id, target_type, target_id,
                    relationship_type, description, created_at
                 ) VALUES (
                    'r3', 'p1', 'chapter', 'c1', 'knowledge_entry', 'e1',
                    'takes_place_in', '', '2024-01-01T00:00:00Z'
                 )",
                [],
            )
            .expect("same endpoints different type");

        let duplicate = connection.execute(
            "INSERT INTO relationships (
                id, project_id, source_type, source_id, target_type, target_id,
                relationship_type, description, created_at
             ) VALUES (
                'r4', 'p1', 'chapter', 'c1', 'knowledge_entry', 'e1',
                'mentions', 'dup', '2024-01-01T00:00:00Z'
             )",
            [],
        );
        assert!(duplicate.is_err(), "duplicate relationship must fail");

        let bad_source_type = connection.execute(
            "INSERT INTO relationships (
                id, project_id, source_type, source_id, target_type, target_id,
                relationship_type, description, created_at
             ) VALUES (
                'r5', 'p1', 'volume', 'c1', 'knowledge_entry', 'e1',
                'mentions', '', '2024-01-01T00:00:00Z'
             )",
            [],
        );
        assert!(bad_source_type.is_err(), "illegal source_type must fail");

        let bad_target_type = connection.execute(
            "INSERT INTO relationships (
                id, project_id, source_type, source_id, target_type, target_id,
                relationship_type, description, created_at
             ) VALUES (
                'r6', 'p1', 'chapter', 'c1', 'tag', 'e1',
                'mentions', '', '2024-01-01T00:00:00Z'
             )",
            [],
        );
        assert!(bad_target_type.is_err(), "illegal target_type must fail");

        let self_link = connection.execute(
            "INSERT INTO relationships (
                id, project_id, source_type, source_id, target_type, target_id,
                relationship_type, description, created_at
             ) VALUES (
                'r7', 'p1', 'knowledge_entry', 'e1', 'knowledge_entry', 'e1',
                'related_to', '', '2024-01-01T00:00:00Z'
             )",
            [],
        );
        assert!(self_link.is_err(), "self relationship must fail");

        let empty_type = connection.execute(
            "INSERT INTO relationships (
                id, project_id, source_type, source_id, target_type, target_id,
                relationship_type, description, created_at
             ) VALUES (
                'r8', 'p1', 'chapter', 'c1', 'knowledge_entry', 'e1',
                '   ', '', '2024-01-01T00:00:00Z'
             )",
            [],
        );
        assert!(empty_type.is_err(), "blank relationship_type must fail");

        let missing_project = connection.execute(
            "INSERT INTO relationships (
                id, project_id, source_type, source_id, target_type, target_id,
                relationship_type, description, created_at
             ) VALUES (
                'r9', 'missing', 'chapter', 'c1', 'knowledge_entry', 'e1',
                'mentions', '', '2024-01-01T00:00:00Z'
             )",
            [],
        );
        assert!(
            missing_project.is_err(),
            "project_id foreign key must reject missing project"
        );

        let rel_count: i64 = connection
            .query_row("SELECT COUNT(*) FROM relationships", [], |row| row.get(0))
            .expect("rel count");
        assert_eq!(rel_count, 3);
    }

    #[test]
    fn upgrades_from_0004_preserves_data_and_enforces_tag_fks() {
        let path = std::env::temp_dir().join(format!(
            "mnemo-tag-upgrade-{}-{}.sqlite",
            std::process::id(),
            unix_now()
        ));
        let _ = fs::remove_file(&path);

        {
            let connection = Connection::open(&path).expect("create 0004 db file");
            connection
                .pragma_update(None, "foreign_keys", "ON")
                .expect("fk on");
            connection
                .execute_batch(
                    "CREATE TABLE IF NOT EXISTS schema_migrations (
                        version TEXT PRIMARY KEY NOT NULL,
                        applied_at TEXT NOT NULL
                    );",
                )
                .expect("schema_migrations");

            for (version, sql) in MIGRATIONS.iter().take_while(|(v, _)| *v != "0005_tags") {
                connection.execute_batch(sql).expect("apply through 0004");
                connection
                    .execute(
                        "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                        [*version, "2024-01-01T00:00:00Z"],
                    )
                    .expect("record migration");
            }

            connection
                .execute_batch(
                    "INSERT INTO projects (id, name, description, status, created_at, updated_at)
                     VALUES
                       ('p1', 'Project One', '', 'active', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'),
                       ('p2', 'Project Two', '', 'active', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');
                     INSERT INTO volumes (id, project_id, title, description, sort_order, created_at, updated_at)
                     VALUES ('v1', 'p1', 'Vol', '', 0, '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');
                     INSERT INTO chapters (
                        id, project_id, volume_id, parent_id, title, content, sort_order, status,
                        word_count, created_at, updated_at
                     ) VALUES (
                        'c1', 'p1', 'v1', NULL, 'Ch', 'body', 0, 'draft', 4,
                        '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'
                     );
                     INSERT INTO knowledge_types (
                        id, project_id, name, description, is_builtin, schema, created_at
                     ) VALUES (
                        'kt-custom', 'p1', 'Custom', '', 0, '{}', '2024-01-01T00:00:00Z'
                     );
                     INSERT INTO knowledge_entries (
                        id, project_id, type_id, name, summary, content, custom_fields,
                        created_at, updated_at
                     ) VALUES
                       (
                         'e1', 'p1', '11111111-1111-4111-8111-111111111101',
                         'Hero', 's', 'c', '{}',
                         '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'
                       ),
                       (
                         'e2', 'p2', '11111111-1111-4111-8111-111111111101',
                         'Other', 's', 'c', '{}',
                         '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'
                       );",
                )
                .expect("seed pre-0005 data");
        }

        let connection = open_and_migrate(&path).expect("upgrade file db to 0005");
        let _ = fs::remove_file(&path);

        let tag_migration: i64 = connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version = '0005_tags')",
                [],
                |row| row.get(0),
            )
            .expect("0005 recorded");
        assert_eq!(tag_migration, 1);

        let chapter_body: String = connection
            .query_row(
                "SELECT content FROM chapters WHERE id = 'c1'",
                [],
                |row| row.get(0),
            )
            .expect("chapter");
        assert_eq!(chapter_body, "body");

        let custom_types: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM knowledge_types WHERE id = 'kt-custom'",
                [],
                |row| row.get(0),
            )
            .expect("custom type");
        assert_eq!(custom_types, 1);

        let entries: i64 = connection
            .query_row("SELECT COUNT(*) FROM knowledge_entries", [], |row| row.get(0))
            .expect("entries");
        assert_eq!(entries, 2);

        connection
            .execute(
                "INSERT INTO tags (id, project_id, name, created_at)
                 VALUES ('t1', 'p1', 'faction', '2024-01-01T00:00:00Z')",
                [],
            )
            .expect("create tag");
        connection
            .execute(
                "INSERT INTO knowledge_entry_tags (entry_id, tag_id, project_id, created_at)
                 VALUES ('e1', 't1', 'p1', '2024-01-01T00:00:00Z')",
                [],
            )
            .expect("same-project link");

        let cross_project = connection.execute(
            "INSERT INTO knowledge_entry_tags (entry_id, tag_id, project_id, created_at)
             VALUES ('e2', 't1', 'p1', '2024-01-01T00:00:00Z')",
            [],
        );
        assert!(
            cross_project.is_err(),
            "cross-project entry/tag link must fail"
        );

        let cross_project_mismatched_project_id = connection.execute(
            "INSERT INTO knowledge_entry_tags (entry_id, tag_id, project_id, created_at)
             VALUES ('e2', 't1', 'p2', '2024-01-01T00:00:00Z')",
            [],
        );
        assert!(
            cross_project_mismatched_project_id.is_err(),
            "tag/entry from different projects must fail even with entry project_id"
        );

        connection
            .execute("DELETE FROM tags WHERE id = 't1'", [])
            .expect("delete tag");
        let links_after_tag_delete: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM knowledge_entry_tags WHERE tag_id = 't1'",
                [],
                |row| row.get(0),
            )
            .expect("links after tag delete");
        assert_eq!(links_after_tag_delete, 0);

        connection
            .execute(
                "INSERT INTO tags (id, project_id, name, created_at)
                 VALUES ('t2', 'p1', 'faction', '2024-01-01T00:00:00Z')",
                [],
            )
            .expect("recreate tag");
        connection
            .execute(
                "INSERT INTO knowledge_entry_tags (entry_id, tag_id, project_id, created_at)
                 VALUES ('e1', 't2', 'p1', '2024-01-01T00:00:00Z')",
                [],
            )
            .expect("relink");
        connection
            .execute("DELETE FROM knowledge_entries WHERE id = 'e1'", [])
            .expect("delete entry");
        let links_after_entry_delete: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM knowledge_entry_tags WHERE entry_id = 'e1'",
                [],
                |row| row.get(0),
            )
            .expect("links after entry delete");
        assert_eq!(links_after_entry_delete, 0);

        let remaining_tag: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM tags WHERE id = 't2'",
                [],
                |row| row.get(0),
            )
            .expect("tag remains");
        assert_eq!(remaining_tag, 1);
    }

    fn assert_table_exists(connection: &Connection, name: &str) {
        let exists: i64 = connection
            .query_row(
                "SELECT EXISTS(
                    SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1
                 )",
                [name],
                |row| row.get(0),
            )
            .unwrap_or_else(|_| panic!("table lookup failed: {name}"));
        assert_eq!(exists, 1, "expected table {name}");
    }
}
