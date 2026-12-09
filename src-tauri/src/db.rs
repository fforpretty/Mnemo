use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::Connection;

use crate::error::AppError;

pub struct Db {
    pub connection: Mutex<Connection>,
    pub path: PathBuf,
}

const MIGRATIONS: &[(&str, &str)] = &[(
    "0001_init",
    include_str!("../migrations/0001_init.sql"),
)];

pub fn open_and_migrate(path: &Path) -> Result<Connection, AppError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }

    let connection = Connection::open(path)?;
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
            [*version, &unix_now()],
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
    use rusqlite::Connection;

    #[test]
    fn applies_init_migration_and_round_trips_meta() {
        let connection = Connection::open_in_memory().expect("in-memory sqlite");
        apply_migrations(&connection).expect("migrations");
        let written = write_health_check(&connection).expect("write");
        let read = read_meta(&connection, "phase0_health").expect("read");
        assert_eq!(read, Some(written));
    }
}
