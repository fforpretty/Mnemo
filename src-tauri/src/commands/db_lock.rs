//! Shared database mutex helpers (Phase 4.3-D4-B).
//!
//! - [`lock_db`]: business commands — requires `Some(Connection)`.
//! - [`lock_db_state`]: restore lifecycle — raw `Option` for take/close/replace (not for normal commands).

use std::ops::Deref;
use std::sync::{MutexGuard, PoisonError};

use rusqlite::Connection;

use crate::db::Db;
use crate::error::AppError;

const UNAVAILABLE_MESSAGE: &str =
    "database connection is unavailable; restore may be in progress or fail-back did not reopen";

/// Guard that holds the Db mutex and exposes `&Connection` for business commands.
pub struct DbConnectionGuard<'a> {
    guard: MutexGuard<'a, Option<Connection>>,
}

impl std::fmt::Debug for DbConnectionGuard<'_> {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("DbConnectionGuard")
            .field("connected", &self.guard.is_some())
            .finish()
    }
}

impl Deref for DbConnectionGuard<'_> {
    type Target = Connection;

    fn deref(&self) -> &Self::Target {
        // Invariant: constructed only after confirming `Some` in [`lock_db`].
        match self.guard.as_ref() {
            Some(connection) => connection,
            None => unreachable!(
                "DbConnectionGuard must only be created when the live connection is Some"
            ),
        }
    }
}

fn map_poison(
    error: PoisonError<MutexGuard<'_, Option<Connection>>>,
) -> AppError {
    AppError::Database(format!("database lock poisoned: {error}"))
}

/// Restore-oriented lock: returns the raw `Option<Connection>` mutex guard.
///
/// Normal business commands must use [`lock_db`] instead.
#[cfg_attr(not(test), allow(dead_code))]
pub fn lock_db_state(db: &Db) -> Result<MutexGuard<'_, Option<Connection>>, AppError> {
    db.connection.lock().map_err(map_poison)
}

/// Business-command lock: fails with [`AppError::Unavailable`] when the connection is `None`.
///
/// Does not open `db.path` when `None`.
pub fn lock_db(db: &Db) -> Result<DbConnectionGuard<'_>, AppError> {
    let guard = lock_db_state(db)?;
    if guard.is_none() {
        return Err(AppError::Unavailable(UNAVAILABLE_MESSAGE.to_string()));
    }
    Ok(DbConnectionGuard { guard })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_memory_migrated;
    use crate::error::CommandError;
    use std::path::PathBuf;
    use std::sync::Mutex;

    fn test_db(connection: Option<Connection>) -> Db {
        Db {
            connection: Mutex::new(connection),
            path: PathBuf::from("test-unavailable-path.sqlite"),
        }
    }

    #[test]
    fn lock_db_some_allows_query() {
        let conn = open_memory_migrated().expect("memory");
        let db = test_db(Some(conn));
        let guard = lock_db(&db).expect("Some");
        let value: i64 = guard
            .query_row("SELECT 1", [], |row| row.get(0))
            .expect("query");
        assert_eq!(value, 1);
        drop(guard);

        // Mutex can be acquired again after guard drop.
        let again = lock_db(&db).expect("reacquire");
        let value: i64 = again
            .query_row("SELECT 2", [], |row| row.get(0))
            .expect("query");
        assert_eq!(value, 2);
    }

    #[test]
    fn lock_db_none_returns_unavailable_without_reopening_path() {
        let db = test_db(None);
        let path_before = db.path.clone();
        assert!(!path_before.exists(), "fixture path must not exist");

        let err = lock_db(&db).expect_err("None");
        assert!(
            matches!(err, AppError::Unavailable(_)),
            "expected Unavailable, got {err:?}"
        );
        let command = CommandError::from(err);
        assert_eq!(command.code, "DATABASE_UNAVAILABLE");

        assert!(
            !path_before.exists(),
            "None must not create or open db.path"
        );
        assert!(
            db.connection.lock().expect("lock").is_none(),
            "None must remain None"
        );
    }

    #[test]
    fn lock_db_state_allows_take_and_restore_some() {
        let conn = open_memory_migrated().expect("memory");
        let db = test_db(Some(conn));

        {
            let mut state = lock_db_state(&db).expect("state");
            let taken = state.take();
            assert!(taken.is_some());
            assert!(state.is_none());
        }

        let err = lock_db(&db).expect_err("after take");
        assert!(matches!(err, AppError::Unavailable(_)));

        {
            let mut state = lock_db_state(&db).expect("state");
            *state = Some(open_memory_migrated().expect("replace"));
        }

        lock_db(&db).expect("restored Some");
    }

    #[test]
    fn poisoned_mutex_maps_to_database_not_unavailable() {
        let db = test_db(Some(open_memory_migrated().expect("memory")));

        let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let _guard = db.connection.lock().expect("lock for poison");
            panic!("intentional poison");
        }));

        let err = lock_db(&db).expect_err("poisoned");
        match &err {
            AppError::Database(message) => {
                assert!(
                    message.contains("poisoned"),
                    "poison message retained: {message}"
                );
            }
            other => panic!("expected Database for poison, got {other:?}"),
        }
        let command = CommandError::from(err);
        assert_eq!(command.code, "DATABASE");
        assert_ne!(command.code, "DATABASE_UNAVAILABLE");
    }

    #[test]
    fn unavailable_command_error_code_is_exact() {
        let err = AppError::Unavailable("test unavailable".to_string());
        let command = CommandError::from(err);
        assert_eq!(command.code, "DATABASE_UNAVAILABLE");
        assert_eq!(command.message, "test unavailable");
    }
}
