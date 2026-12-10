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
    }
}
