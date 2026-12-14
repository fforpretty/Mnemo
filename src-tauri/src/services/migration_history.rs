//! Migration history read/validate helpers for restore candidate checks (Phase 4.3-D1-B).
//!
//! Does not open staging, migrate candidates, or touch the live Db connection.

use std::collections::HashSet;

use rusqlite::{types::Value, Connection};

use crate::error::AppError;

/// Assert that `applied` is exactly a non-empty continuous prefix of `known`
/// (order defined by `known`, not by string sort).
///
/// Returns the prefix length on success.
pub(crate) fn assert_migration_prefix(
    applied: &[String],
    known: &[&str],
) -> Result<usize, AppError> {
    if known.is_empty() {
        return Err(AppError::Validation(
            "known migration list must not be empty".to_string(),
        ));
    }

    if applied.is_empty() {
        return Err(AppError::Validation(
            "applied migrations must not be empty; at least the first migration is required"
                .to_string(),
        ));
    }

    for version in applied {
        if version.trim().is_empty() {
            return Err(AppError::Validation(
                "migration version must not be empty or whitespace-only".to_string(),
            ));
        }
    }

    let mut seen = HashSet::with_capacity(applied.len());
    for version in applied {
        if !seen.insert(version.as_str()) {
            return Err(AppError::Validation(format!(
                "duplicate migration version: {version}"
            )));
        }
    }

    let mut indices = Vec::with_capacity(applied.len());
    for version in applied {
        match known
            .iter()
            .position(|known_version| known_version == version)
        {
            Some(index) => indices.push(index),
            None => {
                return Err(AppError::Validation(format!(
                    "unknown or future migration version: {version}"
                )));
            }
        }
    }

    indices.sort_unstable();
    let expected: Vec<usize> = (0..applied.len()).collect();
    if indices != expected {
        return Err(AppError::Validation(
            "applied migrations must form a continuous prefix of known migrations \
             (no gaps, no out-of-order-only subsets)"
                .to_string(),
        ));
    }

    Ok(applied.len())
}

/// Read applied migration versions from an already-open connection (prefer READ_ONLY).
///
/// - Requires `schema_migrations` to already exist (does not CREATE).
/// - Does not call `configure_connection`, `apply_migrations`, or `open_and_migrate`.
/// - Rejects NULL / non-TEXT version cells.
pub(crate) fn read_applied_migration_versions(
    connection: &Connection,
) -> Result<Vec<String>, AppError> {
    let table_exists: bool = connection.query_row(
        "SELECT EXISTS(
            SELECT 1 FROM sqlite_master
            WHERE type = 'table' AND name = 'schema_migrations'
         )",
        [],
        |row| row.get(0),
    )?;

    if !table_exists {
        return Err(AppError::Validation(
            "schema_migrations table is missing".to_string(),
        ));
    }

    let mut statement = connection.prepare("SELECT version FROM schema_migrations")?;
    let rows = statement.query_map([], |row| row.get::<_, Value>(0))?;

    let mut versions = Vec::new();
    for row in rows {
        let value = row.map_err(AppError::from)?;
        match value {
            Value::Text(version) => versions.push(version),
            Value::Null => {
                return Err(AppError::Validation(
                    "schema_migrations.version must not be NULL".to_string(),
                ));
            }
            other => {
                return Err(AppError::Validation(format!(
                    "schema_migrations.version has unexpected type: {other:?}"
                )));
            }
        }
    }

    Ok(versions)
}

/// Convenience: read applied versions then assert continuous prefix against `known`.
pub(crate) fn validate_applied_migrations(
    connection: &Connection,
    known: &[&str],
) -> Result<usize, AppError> {
    let applied = read_applied_migration_versions(connection)?;
    assert_migration_prefix(&applied, known)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{known_migration_versions, open_and_migrate, open_memory_migrated};
    use rusqlite::OpenFlags;
    use std::fs;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn s(versions: &[&str]) -> Vec<String> {
        versions.iter().map(|v| (*v).to_string()).collect()
    }

    fn known() -> &'static [&'static str] {
        known_migration_versions()
    }

    #[test]
    fn known_migration_versions_matches_migrations_order_and_count() {
        let versions = known();
        assert!(!versions.is_empty(), "known migrations must not be empty");
        assert_eq!(versions[0], "0001_init");
        assert_eq!(*versions.last().expect("last"), "0010_agent_chat_sessions");
        assert_eq!(versions.len(), 10);
        // Strictly increasing versions, no duplicates.
        for pair in versions.windows(2) {
            assert!(pair[0] < pair[1], "versions must be ordered: {pair:?}");
        }
        // Stable across calls; same slice contents.
        assert_eq!(known_migration_versions(), versions);
    }

    #[test]
    fn prefix_accepts_full_and_short_continuous_histories() {
        let known = known();
        assert_eq!(
            assert_migration_prefix(&s(&[known[0]]), known).expect("0001"),
            1
        );
        assert_eq!(
            assert_migration_prefix(&s(&known[..2]), known).expect("0001-0002"),
            2
        );
        assert_eq!(
            assert_migration_prefix(&s(known), known).expect("full"),
            known.len()
        );
    }

    #[test]
    fn prefix_rejects_empty_applied() {
        let err = assert_migration_prefix(&[], known()).expect_err("empty");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");
    }

    #[test]
    fn prefix_rejects_empty_known() {
        let err = assert_migration_prefix(&s(&["0001_init"]), &[]).expect_err("known empty");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");
    }

    #[test]
    fn prefix_rejects_gap_and_latest_only() {
        let known = known();
        let gap = s(&[known[0], known[2]]);
        let err = assert_migration_prefix(&gap, known).expect_err("gap");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");

        let latest_only = s(&[known[known.len() - 1]]);
        let err = assert_migration_prefix(&latest_only, known).expect_err("latest only");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");
    }

    #[test]
    fn prefix_rejects_unknown_and_future_versions() {
        let known = known();
        let with_future = {
            let mut v = s(&known[..2]);
            v.push("0007_future".to_string());
            v
        };
        let err = assert_migration_prefix(&with_future, known).expect_err("future");
        match err {
            AppError::Validation(message) => {
                assert!(message.contains("0007_future"), "{message}");
            }
            other => panic!("expected Validation, got {other:?}"),
        }

        let unknown = s(&[known[0], "not_a_real_migration"]);
        let err = assert_migration_prefix(&unknown, known).expect_err("unknown");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");
    }

    #[test]
    fn prefix_rejects_duplicates_and_blank_versions() {
        let known = known();
        let dup = s(&[known[0], known[0]]);
        let err = assert_migration_prefix(&dup, known).expect_err("dup");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");

        let blank = vec![known[0].to_string(), "   ".to_string()];
        let err = assert_migration_prefix(&blank, known).expect_err("blank");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");

        let empty = vec![String::new()];
        let err = assert_migration_prefix(&empty, known).expect_err("empty string");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");
    }

    fn temp_db(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        std::env::temp_dir().join(format!(
            "opalus-mig-hist-{}-{}-{}.sqlite",
            label,
            std::process::id(),
            nanos
        ))
    }

    #[test]
    fn read_versions_from_normal_migrated_database_readonly() {
        let path = temp_db("normal");
        let _ = fs::remove_file(&path);
        {
            let _conn = open_and_migrate(&path).expect("migrate");
        }

        let hash_before = fs::read(&path).expect("bytes before");
        let ro =
            Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY).expect("readonly");
        let applied = read_applied_migration_versions(&ro).expect("read");
        let len = assert_migration_prefix(&applied, known()).expect("prefix");
        assert_eq!(len, known().len());
        drop(ro);

        let hash_after = fs::read(&path).expect("bytes after");
        assert_eq!(
            hash_before, hash_after,
            "readonly read must not modify file"
        );
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn read_versions_rejects_missing_schema_migrations_table() {
        let conn = Connection::open_in_memory().expect("memory");
        conn.execute_batch("CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);")
            .expect("unrelated table");
        let err = read_applied_migration_versions(&conn).expect_err("missing table");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");
    }

    #[test]
    fn read_versions_allows_empty_table_but_prefix_rejects() {
        let conn = Connection::open_in_memory().expect("memory");
        conn.execute_batch(
            "CREATE TABLE schema_migrations (
                version TEXT PRIMARY KEY NOT NULL,
                applied_at TEXT NOT NULL
             );",
        )
        .expect("empty mig table");
        let applied = read_applied_migration_versions(&conn).expect("read empty");
        assert!(applied.is_empty());
        let err = assert_migration_prefix(&applied, known()).expect_err("empty applied");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");
    }

    #[test]
    fn read_versions_rejects_null_version() {
        let conn = Connection::open_in_memory().expect("memory");
        // Nullable column to allow NULL test rows (production schema is NOT NULL).
        conn.execute_batch(
            "CREATE TABLE schema_migrations (
                version TEXT,
                applied_at TEXT
             );
             INSERT INTO schema_migrations (version, applied_at) VALUES (NULL, 't');",
        )
        .expect("null row");
        let err = read_applied_migration_versions(&conn).expect_err("null");
        match err {
            AppError::Validation(message) => assert!(message.contains("NULL"), "{message}"),
            other => panic!("expected Validation, got {other:?}"),
        }
    }

    #[test]
    fn read_versions_rejects_non_text_version() {
        let conn = Connection::open_in_memory().expect("memory");
        conn.execute_batch(
            "CREATE TABLE schema_migrations (
                version INTEGER,
                applied_at TEXT
             );
             INSERT INTO schema_migrations (version, applied_at) VALUES (1, 't');",
        )
        .expect("int version");
        let err = read_applied_migration_versions(&conn).expect_err("non-text");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");
    }

    #[test]
    fn duplicate_versions_detected_even_without_primary_key() {
        let conn = Connection::open_in_memory().expect("memory");
        conn.execute_batch(
            "CREATE TABLE schema_migrations (
                version TEXT,
                applied_at TEXT
             );
             INSERT INTO schema_migrations (version, applied_at) VALUES ('0001_init', 'a');
             INSERT INTO schema_migrations (version, applied_at) VALUES ('0001_init', 'b');",
        )
        .expect("dup rows");
        let applied = read_applied_migration_versions(&conn).expect("read dups");
        assert_eq!(applied.len(), 2);
        let err = assert_migration_prefix(&applied, known()).expect_err("dup prefix");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");
    }

    #[test]
    fn validate_applied_migrations_on_memory_head() {
        let conn = open_memory_migrated().expect("memory head");
        let len = validate_applied_migrations(&conn, known()).expect("validate");
        assert_eq!(len, known().len());
    }
}
