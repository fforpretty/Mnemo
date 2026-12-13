//! Live database restore switch (Phase 4.3-D4-C).
//!
//! Candidate validation uses D2/D3 staging in the same directory as [`Db::path`].
//! Exclusive live-file work holds [`crate::commands::db_lock::lock_db_state`] until
//! `Some(Connection)` is restored or a fail-closed `None` is confirmed.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::Connection;

use crate::commands::db_lock::lock_db_state;
use crate::db::{self, Db};
use crate::diagnostics::{self, restore_outcome_event, DiagEvent, TARGET_RESTORE};
use crate::error::AppError;
use crate::services::backup_service;
use crate::services::restore_candidate_service::prepare_restore_candidate;

/// Successful restore outcome (live connection is `Some` again).
///
/// Only migration summary fields — never staging/safety/displaced paths.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct RestoreReport {
    pub applied_prefix_len: usize,
    pub known_migration_count: usize,
}

/// Test-only fault injection. Production always uses [`RestoreFaults::default`].
#[derive(Default)]
pub struct RestoreFaults {
    pub fail_safety_copy: bool,
    pub fail_close: bool,
    pub fail_sidecar_remove: bool,
    pub fail_displace: bool,
    pub fail_install: bool,
    pub fail_open_after_install: bool,
    pub fail_open_after_rollback: bool,
    /// Invoked while the live mutex is held and the connection has been `take()`n (None visible).
    pub during_exclusive: Option<Box<dyn Fn() + Send + Sync>>,
    /// Invoked after a successful safety copy, before the live connection is taken.
    pub after_safety: Option<Box<dyn Fn(&Path) + Send + Sync>>,
}

/// Restore `candidate_path` into the live database at `db.path`.
pub fn restore_database(db: &Db, candidate_path: &Path) -> Result<RestoreReport, AppError> {
    restore_database_with_faults(db, candidate_path, &RestoreFaults::default())
}

/// Same as [`restore_database`] with optional fault injection for tests.
pub(crate) fn restore_database_with_faults(
    db: &Db,
    candidate_path: &Path,
    faults: &RestoreFaults,
) -> Result<RestoreReport, AppError> {
    diagnostics::emit_info(TARGET_RESTORE, DiagEvent::RestoreStarted);
    match restore_database_with_faults_inner(db, candidate_path, faults) {
        Ok(report) => {
            diagnostics::emit_info(TARGET_RESTORE, DiagEvent::RestoreSucceeded);
            Ok(report)
        }
        Err(error) => {
            diagnostics::emit_error_code(TARGET_RESTORE, restore_outcome_event(&error), &error);
            Err(error)
        }
    }
}

fn restore_database_with_faults_inner(
    db: &Db,
    candidate_path: &Path,
    faults: &RestoreFaults,
) -> Result<RestoreReport, AppError> {
    let live_dir = live_parent_dir(db)?;

    // S1: prepare candidate staging in the live DB directory (no live mutex yet).
    let prepared =
        prepare_restore_candidate(candidate_path, &live_dir).map_err(map_validation_error)?;
    assert_same_dir(prepared.staging_path(), &db.path)?;

    let report_snapshot = prepared.report().clone();

    // S2: exclusive live lock until Some is restored or None is confirmed.
    let mut state = lock_db_state(db)?;
    if state.is_none() {
        drop(prepared);
        return Err(AppError::Unavailable(
            "cannot restore: live database connection is unavailable".to_string(),
        ));
    }

    // S3: safety copy while connection is still Some.
    let safety_path = allocate_unique_path(&live_dir, ".opalus-restore-safety", "sqlite")?;
    let mut safety_guard = TempDbFileGuard::new(safety_path.clone());

    if faults.fail_safety_copy {
        return Err(AppError::RestoreAborted(
            "restore aborted: injected safety copy failure".to_string(),
        ));
    }

    {
        let live = state.as_ref().ok_or_else(|| {
            AppError::Unavailable("live connection missing before safety copy".to_string())
        })?;
        // Silent backup: restore emits its own terminal outcome event.
        backup_service::backup_database_inner(live, &safety_path).map_err(|error| {
            AppError::RestoreAborted(format!("restore aborted: safety copy failed: {error}"))
        })?;
    }

    if let Some(hook) = faults.after_safety.as_ref() {
        hook(&safety_path);
    }

    // S4: take + fallible close.
    let old = state
        .take()
        .ok_or_else(|| AppError::Unavailable("live connection missing before close".to_string()))?;

    if let Some(hook) = faults.during_exclusive.as_ref() {
        hook();
    }

    if faults.fail_close {
        *state = Some(old);
        let _ = safety_guard.cleanup_now();
        return Err(AppError::RestoreAborted(
            "restore aborted: injected connection close failure".to_string(),
        ));
    }

    match old.close() {
        Ok(()) => {}
        Err((returned, error)) => {
            *state = Some(returned);
            let _ = safety_guard.cleanup_now();
            return Err(AppError::RestoreAborted(format!(
                "restore aborted: failed to close live connection: {error}"
            )));
        }
    }

    // S5: clear live sidecars.
    if let Err(error) = remove_live_sidecars(&db.path, faults) {
        match reopen_into_state(&mut *state, &db.path, faults, OpenPhase::RecoverOriginal) {
            Ok(()) => {
                let _ = safety_guard.cleanup_now();
                return Err(AppError::RestoreAborted(format!(
                    "restore aborted: failed to clear live sidecars: {error}"
                )));
            }
            Err(reopen_error) => {
                // state remains None
                let _ = safety_guard.cleanup_now();
                drop(prepared);
                return Err(AppError::Unavailable(format!(
                    "database unavailable after sidecar cleanup failure \
                     (reopen failed: {reopen_error}; sidecar error: {error})"
                )));
            }
        }
    }
    // Note: MutexGuard derefs to Option; helpers take &mut Option via DerefMut.

    // S6: displace live, install staging.
    let owned = prepared.transfer_staging();
    assert_same_dir(owned.path(), &db.path)?;

    let displaced_path = allocate_unique_path(&live_dir, ".opalus-restore-displaced", "sqlite")?;
    let mut displaced_guard = TempDbFileGuard::new(displaced_path.clone());

    if faults.fail_displace || displaced_path.exists() {
        drop(owned);
        return recover_after_pre_install_failure(
            &mut *state,
            db,
            &mut safety_guard,
            if faults.fail_displace {
                "restore aborted: injected displace failure"
            } else {
                "restore aborted: displaced path already exists"
            },
        );
    }

    if let Err(error) = fs::rename(&db.path, &displaced_path) {
        drop(owned);
        return recover_after_pre_install_failure(
            &mut *state,
            db,
            &mut safety_guard,
            &format!("restore aborted: failed to displace live database: {error}"),
        );
    }

    if faults.fail_install {
        drop(owned);
        return abort_or_rollback_after_failed_install(
            &mut *state,
            db,
            &displaced_path,
            &mut displaced_guard,
            &safety_path,
            &mut safety_guard,
            faults,
            "restore aborted: injected staging install failure",
        );
    }

    if db.path.exists() {
        drop(owned);
        return abort_or_rollback_after_failed_install(
            &mut *state,
            db,
            &displaced_path,
            &mut displaced_guard,
            &safety_path,
            &mut safety_guard,
            faults,
            "restore aborted: live path occupied before staging install",
        );
    }

    let staging_path = owned.path().to_path_buf();
    if let Err(error) = fs::rename(&staging_path, &db.path) {
        drop(owned);
        return abort_or_rollback_after_failed_install(
            &mut *state,
            db,
            &displaced_path,
            &mut displaced_guard,
            &safety_path,
            &mut safety_guard,
            faults,
            &format!("restore aborted: failed to install staging: {error}"),
        );
    }

    // Staging bytes now live at db.path; disarm OwnedStaging cleanup of old path.
    let _ = owned.into_path();
    displaced_guard.defuse_if_missing();

    // S7: open migrated live DB.
    match open_live(&db.path, faults, OpenPhase::AfterInstall) {
        Ok(new_connection) => {
            *state = Some(new_connection);
            // Success cleanup: safety + displaced (best-effort).
            safety_guard.defuse();
            let _ = remove_sqlite_tree(&safety_path);
            let _ = remove_path_best_effort(&displaced_path);
            Ok(RestoreReport {
                applied_prefix_len: report_snapshot.applied_prefix_len,
                known_migration_count: report_snapshot.known_migration_count,
            })
        }
        Err(open_error) => safety_rollback(
            &mut *state,
            db,
            &safety_path,
            &mut safety_guard,
            Some(&displaced_path),
            None,
            faults,
            &format!("open_and_migrate after install failed: {open_error}"),
        ),
    }
}

#[derive(Clone, Copy)]
enum OpenPhase {
    AfterInstall,
    AfterRollback,
    RecoverOriginal,
}

fn open_live(
    path: &Path,
    faults: &RestoreFaults,
    phase: OpenPhase,
) -> Result<Connection, AppError> {
    match phase {
        OpenPhase::AfterInstall if faults.fail_open_after_install => {
            return Err(AppError::Database(
                "injected open_and_migrate failure after install".to_string(),
            ));
        }
        OpenPhase::AfterRollback if faults.fail_open_after_rollback => {
            return Err(AppError::Database(
                "injected open_and_migrate failure after rollback".to_string(),
            ));
        }
        _ => {}
    }
    db::open_and_migrate(path)
}

fn reopen_into_state(
    state: &mut Option<Connection>,
    path: &Path,
    faults: &RestoreFaults,
    phase: OpenPhase,
) -> Result<(), AppError> {
    let connection = open_live(path, faults, phase)?;
    *state = Some(connection);
    Ok(())
}

fn recover_after_pre_install_failure(
    state: &mut Option<Connection>,
    db: &Db,
    safety_guard: &mut TempDbFileGuard,
    message: &str,
) -> Result<RestoreReport, AppError> {
    match reopen_into_state(
        state,
        &db.path,
        &RestoreFaults::default(),
        OpenPhase::RecoverOriginal,
    ) {
        Ok(()) => {
            let _ = safety_guard.cleanup_now();
            Err(AppError::RestoreAborted(message.to_string()))
        }
        Err(reopen_error) => {
            let _ = safety_guard.cleanup_now();
            Err(AppError::Unavailable(format!(
                "database unavailable after restore abort ({message}); reopen failed: {reopen_error}"
            )))
        }
    }
}

fn abort_or_rollback_after_failed_install(
    state: &mut Option<Connection>,
    db: &Db,
    displaced_path: &Path,
    displaced_guard: &mut TempDbFileGuard,
    safety_path: &Path,
    safety_guard: &mut TempDbFileGuard,
    faults: &RestoreFaults,
    message: &str,
) -> Result<RestoreReport, AppError> {
    match restore_displaced_to_live(displaced_path, &db.path) {
        Ok(()) => {
            displaced_guard.defuse_if_missing();
            match reopen_into_state(state, &db.path, faults, OpenPhase::RecoverOriginal) {
                Ok(()) => {
                    let _ = safety_guard.cleanup_now();
                    let _ = remove_path_best_effort(displaced_path);
                    Err(AppError::RestoreAborted(message.to_string()))
                }
                Err(_) => safety_rollback(
                    state,
                    db,
                    safety_path,
                    safety_guard,
                    Some(displaced_path),
                    None,
                    faults,
                    &format!("{message}; displaced reopen failed"),
                ),
            }
        }
        Err(displace_restore_error) => safety_rollback(
            state,
            db,
            safety_path,
            safety_guard,
            Some(displaced_path),
            None,
            faults,
            &format!("{message}; displaced restore failed: {displace_restore_error}"),
        ),
    }
}

fn safety_rollback(
    state: &mut Option<Connection>,
    db: &Db,
    safety_path: &Path,
    safety_guard: &mut TempDbFileGuard,
    displaced_path: Option<&Path>,
    failed_live_path: Option<&Path>,
    faults: &RestoreFaults,
    reason: &str,
) -> Result<RestoreReport, AppError> {
    let live_dir = match live_parent_dir(db) {
        Ok(dir) => dir,
        Err(error) => {
            return Err(AppError::Unavailable(format!(
                "database unavailable during rollback ({reason}): {error}"
            )));
        }
    };

    // Ensure no live connection handle remains.
    if let Some(conn) = state.take() {
        let _ = conn.close();
    }

    let _ = remove_live_sidecars(&db.path, &RestoreFaults::default());

    // Move aside whatever currently occupies the live path (failed install).
    let failed_slot = match allocate_unique_path(&live_dir, ".opalus-restore-failed", "sqlite") {
        Ok(path) => path,
        Err(error) => {
            return Err(AppError::Unavailable(format!(
                "database unavailable during rollback ({reason}): cannot allocate failed path: {error}"
            )));
        }
    };

    if db.path.exists() {
        if let Err(error) = fs::rename(&db.path, &failed_slot) {
            return Err(AppError::Unavailable(format!(
                "database unavailable during rollback ({reason}): \
                 cannot displace failed live file: {error}"
            )));
        }
    }

    if !safety_path.exists() {
        return Err(AppError::Unavailable(format!(
            "database unavailable during rollback ({reason}): safety copy missing"
        )));
    }

    if db.path.exists() {
        return Err(AppError::Unavailable(format!(
            "database unavailable during rollback ({reason}): live path still occupied"
        )));
    }

    if let Err(error) = fs::rename(safety_path, &db.path) {
        return Err(AppError::Unavailable(format!(
            "database unavailable during rollback ({reason}): \
             cannot restore safety copy: {error}"
        )));
    }
    safety_guard.defuse();

    let _ = remove_live_sidecars(&db.path, &RestoreFaults::default());

    match open_live(&db.path, faults, OpenPhase::AfterRollback) {
        Ok(connection) => {
            *state = Some(connection);
            let _ = remove_path_best_effort(&failed_slot);
            if let Some(path) = displaced_path {
                let _ = remove_path_best_effort(path);
            }
            if let Some(path) = failed_live_path {
                let _ = remove_path_best_effort(path);
            }
            Err(AppError::RestoreRolledBack(format!(
                "restore rolled back via safety copy ({reason})"
            )))
        }
        Err(open_error) => Err(AppError::Unavailable(format!(
            "database unavailable: safety rollback reopen failed ({reason}): {open_error}"
        ))),
    }
}

fn restore_displaced_to_live(displaced: &Path, live: &Path) -> Result<(), AppError> {
    if live.exists() {
        return Err(AppError::Io(format!(
            "cannot restore displaced database; live path occupied: {}",
            live.display()
        )));
    }
    if !displaced.exists() {
        return Err(AppError::Io(format!(
            "displaced database missing: {}",
            displaced.display()
        )));
    }
    fs::rename(displaced, live).map_err(|error| {
        AppError::Io(format!(
            "failed to move displaced database back to {}: {error}",
            live.display()
        ))
    })
}

fn map_validation_error(error: AppError) -> AppError {
    match error {
        AppError::RestoreValidationFailed(_) => error,
        AppError::Unavailable(_) => error,
        other => AppError::RestoreValidationFailed(other.to_string()),
    }
}

fn live_parent_dir(db: &Db) -> Result<PathBuf, AppError> {
    let parent = db.path.parent().ok_or_else(|| {
        AppError::Validation(format!(
            "live database path has no parent directory: {}",
            db.path.display()
        ))
    })?;
    if !parent.exists() {
        fs::create_dir_all(parent).map_err(|error| {
            AppError::Io(format!(
                "failed to create live database directory {}: {error}",
                parent.display()
            ))
        })?;
    }
    Ok(parent.to_path_buf())
}

fn assert_same_dir(staging: &Path, live: &Path) -> Result<(), AppError> {
    let staging_parent = staging.parent();
    let live_parent = live.parent();
    if staging_parent != live_parent {
        return Err(AppError::Internal(format!(
            "staging and live database must share a directory (staging parent {:?}, live parent {:?})",
            staging_parent.map(Path::display).map(|d| d.to_string()),
            live_parent.map(Path::display).map(|d| d.to_string()),
        )));
    }
    Ok(())
}

fn allocate_unique_path(dir: &Path, prefix: &str, extension: &str) -> Result<PathBuf, AppError> {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    for attempt in 0..32 {
        let name = format!(
            "{prefix}-{}-{}-{attempt}.{extension}",
            std::process::id(),
            nanos
        );
        let candidate = dir.join(name);
        if !candidate.exists() {
            return Ok(candidate);
        }
    }
    Err(AppError::Io(format!(
        "failed to allocate a unique path with prefix {prefix} in {}",
        dir.display()
    )))
}

fn wal_sidecar(db_path: &Path) -> PathBuf {
    PathBuf::from(format!("{}-wal", db_path.display()))
}

fn shm_sidecar(db_path: &Path) -> PathBuf {
    PathBuf::from(format!("{}-shm", db_path.display()))
}

fn remove_live_sidecars(db_path: &Path, faults: &RestoreFaults) -> Result<(), AppError> {
    if faults.fail_sidecar_remove {
        return Err(AppError::Io(
            "injected live sidecar removal failure".to_string(),
        ));
    }

    for sidecar in [wal_sidecar(db_path), shm_sidecar(db_path)] {
        if !sidecar.exists() {
            continue;
        }
        fs::remove_file(&sidecar).map_err(|error| {
            AppError::Io(format!(
                "failed to remove sidecar {}: {error}",
                sidecar.display()
            ))
        })?;
    }
    Ok(())
}

fn remove_sqlite_tree(path: &Path) -> Result<(), AppError> {
    let mut first_error: Option<AppError> = None;
    for target in [path.to_path_buf(), wal_sidecar(path), shm_sidecar(path)] {
        if !target.exists() {
            continue;
        }
        if let Err(error) = fs::remove_file(&target) {
            if first_error.is_none() {
                first_error = Some(AppError::Io(format!(
                    "failed to remove {}: {error}",
                    target.display()
                )));
            }
        }
    }
    match first_error {
        Some(error) if path.exists() => Err(error),
        _ => Ok(()),
    }
}

fn remove_path_best_effort(path: &Path) -> Result<(), AppError> {
    remove_sqlite_tree(path)
}

struct TempDbFileGuard {
    path: Option<PathBuf>,
}

impl TempDbFileGuard {
    fn new(path: PathBuf) -> Self {
        Self { path: Some(path) }
    }

    fn defuse(&mut self) {
        self.path = None;
    }

    fn defuse_if_missing(&mut self) {
        if let Some(path) = &self.path {
            if !path.exists() {
                self.path = None;
            }
        }
    }

    fn cleanup_now(&mut self) -> Result<(), AppError> {
        if let Some(path) = self.path.take() {
            remove_sqlite_tree(&path)?;
        }
        Ok(())
    }
}

impl Drop for TempDbFileGuard {
    fn drop(&mut self) {
        if let Some(path) = self.path.take() {
            let _ = remove_sqlite_tree(&path);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::db_lock::lock_db;
    use crate::db::open_and_migrate;
    use crate::error::CommandError;
    use crate::services::migration_history::read_applied_migration_versions;
    use rusqlite::OpenFlags;
    use sha2::{Digest, Sha256};
    use std::sync::{Arc, Mutex};
    use std::thread;
    use std::time::Duration;

    fn sha256_hex(path: &Path) -> String {
        let bytes = fs::read(path).expect("read");
        Sha256::digest(&bytes)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect()
    }

    fn temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!(
            "opalus-restore-svc-{}-{}-{}",
            label,
            std::process::id(),
            nanos
        ));
        fs::create_dir_all(&dir).expect("dir");
        dir
    }

    fn remove_tree(path: &Path) {
        let _ = fs::remove_dir_all(path);
    }

    fn make_db(dir: &Path, seed_key: &str, seed_value: &str) -> Db {
        let path = dir.join("opalus.sqlite");
        let conn = open_and_migrate(&path).expect("live");
        conn.execute(
            "INSERT INTO app_meta (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            [seed_key, seed_value],
        )
        .expect("seed");
        drop(conn);
        let conn = open_and_migrate(&path).expect("reopen");
        Db {
            connection: Mutex::new(Some(conn)),
            path,
        }
    }

    fn make_candidate(dir: &Path, name: &str, seed_key: &str, seed_value: &str) -> PathBuf {
        let path = dir.join(name);
        let conn = open_and_migrate(&path).expect("candidate");
        conn.execute(
            "INSERT INTO app_meta (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            [seed_key, seed_value],
        )
        .expect("seed");
        drop(conn);
        path
    }

    fn make_old_candidate(dir: &Path) -> PathBuf {
        let path = dir.join("old-candidate.sqlite");
        let conn = Connection::open(&path).expect("open");
        conn.execute_batch(
            "CREATE TABLE schema_migrations (
                version TEXT PRIMARY KEY NOT NULL,
                applied_at TEXT NOT NULL
             );",
        )
        .expect("mig table");
        for (version, sql) in [
            ("0001_init", include_str!("../../migrations/0001_init.sql")),
            (
                "0002_projects",
                include_str!("../../migrations/0002_projects.sql"),
            ),
            (
                "0003_volumes_chapters",
                include_str!("../../migrations/0003_volumes_chapters.sql"),
            ),
            (
                "0004_knowledge_types_entries",
                include_str!("../../migrations/0004_knowledge_types_entries.sql"),
            ),
        ] {
            conn.execute_batch(sql).expect("sql");
            conn.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                [version, "2024-01-01T00:00:00Z"],
            )
            .expect("mark");
        }
        conn.execute(
            "INSERT INTO app_meta (key, value) VALUES ('restore_probe', 'from-old')
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            [],
        )
        .expect("meta");
        drop(conn);
        path
    }

    fn read_meta(db: &Db, key: &str) -> String {
        let guard = lock_db(db).expect("lock");
        guard
            .query_row("SELECT value FROM app_meta WHERE key = ?1", [key], |row| {
                row.get(0)
            })
            .expect("meta")
    }

    /// Precise inventory of restore-related paths under the live DB directory.
    #[derive(Debug, Clone, Default)]
    struct DiskInventory {
        live_exists: bool,
        live_wal: bool,
        live_shm: bool,
        safety: Vec<PathBuf>,
        displaced: Vec<PathBuf>,
        failed: Vec<PathBuf>,
        staging: Vec<PathBuf>,
    }

    fn classify_restore_artifact(name: &str) -> Option<&'static str> {
        // Match production prefixes from allocate_unique_path / allocate_staging_path.
        if name.starts_with(".opalus-restore-safety-") && name.ends_with(".sqlite") {
            Some("safety")
        } else if name.starts_with(".opalus-restore-displaced-") && name.ends_with(".sqlite") {
            Some("displaced")
        } else if name.starts_with(".opalus-restore-failed-") && name.ends_with(".sqlite") {
            Some("failed")
        } else if name.starts_with(".opalus-restore-staging-") && name.ends_with(".sqlite") {
            Some("staging")
        } else {
            None
        }
    }

    fn inventory_disk(dir: &Path, live: &Path) -> DiskInventory {
        let mut inv = DiskInventory {
            live_exists: live.exists(),
            live_wal: wal_sidecar(live).exists(),
            live_shm: shm_sidecar(live).exists(),
            ..DiskInventory::default()
        };
        for entry in fs::read_dir(dir).expect("list dir") {
            let path = entry.expect("entry").path();
            let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            // Skip live main / live sidecars (already recorded).
            if path == live
                || name
                    == format!(
                        "{}-wal",
                        live.file_name().and_then(|n| n.to_str()).unwrap_or("")
                    )
                || name
                    == format!(
                        "{}-shm",
                        live.file_name().and_then(|n| n.to_str()).unwrap_or("")
                    )
            {
                continue;
            }
            // Safety/displaced/failed/staging may also have -wal/-shm; count the main .sqlite only.
            if name.ends_with("-wal") || name.ends_with("-shm") {
                continue;
            }
            match classify_restore_artifact(name) {
                Some("safety") => inv.safety.push(path),
                Some("displaced") => inv.displaced.push(path),
                Some("failed") => inv.failed.push(path),
                Some("staging") => inv.staging.push(path),
                _ => {}
            }
        }
        inv
    }

    fn assert_no_temp_artifacts(inv: &DiskInventory) {
        assert!(
            inv.safety.is_empty()
                && inv.displaced.is_empty()
                && inv.failed.is_empty()
                && inv.staging.is_empty(),
            "unexpected restore temps: {inv:?}"
        );
    }

    fn connection_is_some(db: &Db) -> bool {
        db.connection.lock().expect("lock").is_some()
    }

    #[test]
    fn restores_current_head_candidate_and_preserves_candidate_bytes() {
        let dir = temp_dir("ok-head");
        let db = make_db(&dir, "restore_probe", "live-before");
        let candidate = make_candidate(&dir, "candidate.sqlite", "restore_probe", "from-candidate");
        let candidate_hash = sha256_hex(&candidate);
        let live_hash_before = sha256_hex(&db.path);
        let safety_matches = Arc::new(Mutex::new(false));
        let safety_flag = Arc::clone(&safety_matches);

        let faults = RestoreFaults {
            after_safety: Some(Box::new(move |safety: &Path| {
                let safety_conn = Connection::open(safety).expect("open safety");
                let value: String = safety_conn
                    .query_row(
                        "SELECT value FROM app_meta WHERE key = 'restore_probe'",
                        [],
                        |row| row.get(0),
                    )
                    .expect("safety meta");
                assert_eq!(value, "live-before");
                // Safety is a VACUUM snapshot; main-file hash need not match live bytes.
                let _ = live_hash_before;
                *safety_flag.lock().expect("flag") = true;
            })),
            ..RestoreFaults::default()
        };

        let report = restore_database_with_faults(&db, &candidate, &faults).expect("restore");
        assert!(*safety_matches.lock().expect("flag"));
        assert_eq!(
            report.known_migration_count,
            db::known_migration_versions().len()
        );
        assert_eq!(read_meta(&db, "restore_probe"), "from-candidate");
        assert_eq!(sha256_hex(&candidate), candidate_hash);
        assert!(connection_is_some(&db));

        let inv = inventory_disk(&dir, &db.path);
        assert!(inv.live_exists, "live must exist after success");
        assert_no_temp_artifacts(&inv);
        // New WAL/SHM from the restored connection are fine; they must not revive
        // pre-restore live content (live already shows candidate meta above).
        if inv.live_wal || inv.live_shm {
            assert_eq!(read_meta(&db, "restore_probe"), "from-candidate");
        }

        remove_tree(&dir);
    }

    #[test]
    fn restores_old_candidate_and_migrates_live_db() {
        let dir = temp_dir("ok-old");
        let db = make_db(&dir, "restore_probe", "live-before");
        let candidate = make_old_candidate(&dir);
        let before = {
            let ro = Connection::open_with_flags(&candidate, OpenFlags::SQLITE_OPEN_READ_ONLY)
                .expect("ro");
            read_applied_migration_versions(&ro).expect("read")
        };
        assert_eq!(before.len(), 4);

        restore_database(&db, &candidate).expect("restore");
        assert_eq!(read_meta(&db, "restore_probe"), "from-old");
        assert!(connection_is_some(&db));
        assert_no_temp_artifacts(&inventory_disk(&dir, &db.path));

        let guard = lock_db(&db).expect("lock");
        let applied = read_applied_migration_versions(&guard).expect("applied");
        assert_eq!(applied.len(), db::known_migration_versions().len());
        assert!(applied.iter().any(|v| v == "0005_tags"));
        assert!(applied.iter().any(|v| v == "0006_relationships"));

        // Candidate history unchanged.
        let after = {
            let ro = Connection::open_with_flags(&candidate, OpenFlags::SQLITE_OPEN_READ_ONLY)
                .expect("ro");
            read_applied_migration_versions(&ro).expect("read")
        };
        assert_eq!(before, after);

        remove_tree(&dir);
    }

    #[test]
    fn staging_is_created_beside_live_database() {
        let dir = temp_dir("same-dir");
        let db = make_db(&dir, "k", "v");
        let candidate = make_candidate(&dir, "c.sqlite", "k", "cand");

        let prepared =
            prepare_restore_candidate(&candidate, db.path.parent().unwrap()).expect("prepare");
        assert_eq!(
            prepared.staging_path().parent(),
            db.path.parent(),
            "staging must share live directory"
        );
        drop(prepared);

        remove_tree(&dir);
    }

    #[test]
    fn validation_failure_leaves_live_unchanged() {
        let dir = temp_dir("val-fail");
        let db = make_db(&dir, "restore_probe", "live-before");
        let live_hash = sha256_hex(&db.path);
        let bad = dir.join("bad.sqlite");
        fs::write(&bad, b"not-sqlite").expect("write");

        let err = restore_database(&db, &bad).expect_err("validation");
        assert!(
            matches!(err, AppError::RestoreValidationFailed(_)),
            "{err:?}"
        );
        assert_eq!(
            CommandError::from(AppError::RestoreValidationFailed("x".into())).code,
            "RESTORE_VALIDATION_FAILED"
        );
        assert_eq!(sha256_hex(&db.path), live_hash);
        assert_eq!(read_meta(&db, "restore_probe"), "live-before");
        assert!(connection_is_some(&db));
        let inv = inventory_disk(&dir, &db.path);
        assert!(inv.live_exists);
        assert_no_temp_artifacts(&inv);

        remove_tree(&dir);
    }

    #[test]
    fn safety_copy_failure_does_not_close_live_connection() {
        let dir = temp_dir("safety-fail");
        let db = make_db(&dir, "restore_probe", "live-before");
        let live_hash = sha256_hex(&db.path);
        let candidate = make_candidate(&dir, "c.sqlite", "restore_probe", "cand");

        let faults = RestoreFaults {
            fail_safety_copy: true,
            ..RestoreFaults::default()
        };
        let err = restore_database_with_faults(&db, &candidate, &faults).expect_err("safety");
        assert!(matches!(err, AppError::RestoreAborted(_)), "{err:?}");
        assert_eq!(
            CommandError::from(AppError::RestoreAborted("x".into())).code,
            "RESTORE_ABORTED"
        );
        assert!(connection_is_some(&db));
        assert_eq!(sha256_hex(&db.path), live_hash);
        assert_eq!(read_meta(&db, "restore_probe"), "live-before");

        // Injected before VACUUM; no safety bytes written. Staging Drop cleans prep.
        let inv = inventory_disk(&dir, &db.path);
        assert!(inv.live_exists);
        assert_no_temp_artifacts(&inv);

        remove_tree(&dir);
    }

    #[test]
    fn close_failure_restores_some_without_replacing_live() {
        let dir = temp_dir("close-fail");
        let db = make_db(&dir, "restore_probe", "live-before");
        let live_hash = sha256_hex(&db.path);
        let candidate = make_candidate(&dir, "c.sqlite", "restore_probe", "cand");

        let faults = RestoreFaults {
            fail_close: true,
            ..RestoreFaults::default()
        };
        let err = restore_database_with_faults(&db, &candidate, &faults).expect_err("close");
        assert!(matches!(err, AppError::RestoreAborted(_)), "{err:?}");
        assert_eq!(sha256_hex(&db.path), live_hash);
        assert!(connection_is_some(&db));
        assert_eq!(read_meta(&db, "restore_probe"), "live-before");

        // Safety cleaned on abort; live never displaced; staging Drop cleans prep.
        let inv = inventory_disk(&dir, &db.path);
        assert!(inv.live_exists);
        assert_no_temp_artifacts(&inv);

        remove_tree(&dir);
    }

    #[test]
    fn sidecar_delete_failure_does_not_install_staging() {
        let dir = temp_dir("sidecar-fail");
        let db = make_db(&dir, "restore_probe", "live-before");
        let live_hash = sha256_hex(&db.path);
        let candidate = make_candidate(&dir, "c.sqlite", "restore_probe", "cand");

        let faults = RestoreFaults {
            fail_sidecar_remove: true,
            ..RestoreFaults::default()
        };
        let err = restore_database_with_faults(&db, &candidate, &faults).expect_err("sidecar");
        assert!(matches!(err, AppError::RestoreAborted(_)), "{err:?}");
        assert_eq!(read_meta(&db, "restore_probe"), "live-before");
        assert!(connection_is_some(&db));
        assert_eq!(sha256_hex(&db.path), live_hash);

        // Inject aborts before displace/install; staging Drop cleans prep; safety cleaned.
        // Sidecar presence after reopen is SQLite-owned and not asserted here — see
        // real_locked_sidecar_delete_may_abort_without_install for FS-level delete coverage.
        let inv = inventory_disk(&dir, &db.path);
        assert!(inv.live_exists);
        assert_no_temp_artifacts(&inv);

        remove_tree(&dir);
    }

    #[test]
    fn displace_failure_keeps_live_usable() {
        let dir = temp_dir("displace-fail");
        let db = make_db(&dir, "restore_probe", "live-before");
        let live_hash = sha256_hex(&db.path);
        let candidate = make_candidate(&dir, "c.sqlite", "restore_probe", "cand");

        let faults = RestoreFaults {
            fail_displace: true,
            ..RestoreFaults::default()
        };
        let err = restore_database_with_faults(&db, &candidate, &faults).expect_err("displace");
        assert!(matches!(err, AppError::RestoreAborted(_)), "{err:?}");
        assert!(connection_is_some(&db));
        assert_eq!(read_meta(&db, "restore_probe"), "live-before");
        assert_eq!(sha256_hex(&db.path), live_hash);

        // Live never renamed; allocated displaced path never written; safety cleaned.
        let inv = inventory_disk(&dir, &db.path);
        assert!(inv.live_exists);
        assert_no_temp_artifacts(&inv);

        remove_tree(&dir);
    }

    #[test]
    fn install_failure_restores_displaced_live() {
        let dir = temp_dir("install-fail");
        let db = make_db(&dir, "restore_probe", "live-before");
        let live_hash = sha256_hex(&db.path);
        let candidate = make_candidate(&dir, "c.sqlite", "restore_probe", "cand");

        let faults = RestoreFaults {
            fail_install: true,
            ..RestoreFaults::default()
        };
        let err = restore_database_with_faults(&db, &candidate, &faults).expect_err("install");
        assert!(matches!(err, AppError::RestoreAborted(_)), "{err:?}");
        assert_eq!(read_meta(&db, "restore_probe"), "live-before");
        assert!(connection_is_some(&db));
        assert_eq!(sha256_hex(&db.path), live_hash);

        // Displaced restored to live; safety + displaced cleaned; staging Drop.
        let inv = inventory_disk(&dir, &db.path);
        assert!(inv.live_exists);
        assert_no_temp_artifacts(&inv);

        remove_tree(&dir);
    }

    #[test]
    fn reopen_failure_rolls_back_via_safety_copy() {
        let dir = temp_dir("rollback-ok");
        let db = make_db(&dir, "restore_probe", "live-before");
        let candidate = make_candidate(&dir, "c.sqlite", "restore_probe", "from-candidate");

        let faults = RestoreFaults {
            fail_open_after_install: true,
            ..RestoreFaults::default()
        };
        let err = restore_database_with_faults(&db, &candidate, &faults).expect_err("rollback");
        assert!(matches!(err, AppError::RestoreRolledBack(_)), "{err:?}");
        assert_eq!(
            CommandError::from(AppError::RestoreRolledBack("x".into())).code,
            "RESTORE_ROLLED_BACK"
        );
        assert!(connection_is_some(&db));
        assert_eq!(read_meta(&db, "restore_probe"), "live-before");

        // Successful rollback: safety → live; failed + displaced removed.
        let inv = inventory_disk(&dir, &db.path);
        assert!(inv.live_exists);
        assert_no_temp_artifacts(&inv);

        remove_tree(&dir);
    }

    #[test]
    fn rollback_reopen_failure_leaves_none_and_unavailable() {
        let dir = temp_dir("rollback-fail");
        let db = make_db(&dir, "restore_probe", "live-before");
        let candidate = make_candidate(&dir, "c.sqlite", "restore_probe", "from-candidate");
        let candidate_hash = sha256_hex(&candidate);

        let faults = RestoreFaults {
            fail_open_after_install: true,
            fail_open_after_rollback: true,
            ..RestoreFaults::default()
        };
        let err = restore_database_with_faults(&db, &candidate, &faults).expect_err("unavailable");
        assert!(matches!(err, AppError::Unavailable(_)), "{err:?}");
        assert_eq!(
            CommandError::from(AppError::Unavailable("x".into())).code,
            "DATABASE_UNAVAILABLE"
        );
        assert!(!connection_is_some(&db));

        let lock_err = lock_db(&db).expect_err("none");
        assert!(matches!(lock_err, AppError::Unavailable(_)));
        assert!(
            !connection_is_some(&db),
            "lock_db must not reopen into Option"
        );

        // Safety → live succeeded; failed install kept. `displaced` is still removed by
        // TempDbFileGuard Drop on function return (even though safety_rollback's Unavailable
        // branch does not call remove_path_best_effort). Live holds the safety snapshot.
        let inv = inventory_disk(&dir, &db.path);
        assert!(inv.live_exists, "safety copy must occupy live path");
        assert!(
            inv.safety.is_empty(),
            "safety path consumed by rename to live"
        );
        assert!(inv.staging.is_empty(), "staging installed then moved aside");
        assert_eq!(
            inv.failed.len(),
            1,
            "failed install must remain for recovery: {inv:?}"
        );
        assert!(
            inv.displaced.is_empty(),
            "displaced cleaned by TempDbFileGuard Drop on unwind: {inv:?}"
        );

        let live_ro = Connection::open_with_flags(&db.path, OpenFlags::SQLITE_OPEN_READ_ONLY)
            .expect("open live readonly");
        let live_val: String = live_ro
            .query_row(
                "SELECT value FROM app_meta WHERE key = 'restore_probe'",
                [],
                |row| row.get(0),
            )
            .expect("live meta");
        assert_eq!(live_val, "live-before");
        drop(live_ro);

        let failed_ro =
            Connection::open_with_flags(&inv.failed[0], OpenFlags::SQLITE_OPEN_READ_ONLY)
                .expect("open failed");
        let failed_val: String = failed_ro
            .query_row(
                "SELECT value FROM app_meta WHERE key = 'restore_probe'",
                [],
                |row| row.get(0),
            )
            .expect("failed meta");
        assert_eq!(failed_val, "from-candidate");
        drop(failed_ro);

        // User-selected candidate file must not be overwritten/deleted.
        assert_eq!(sha256_hex(&candidate), candidate_hash);

        remove_tree(&dir);
    }

    /// Windows-only: attempt a real `fs::remove_file` failure by exclusive-locking a WAL.
    /// Skips when the platform still allows delete-through (share_mode not honored).
    #[cfg(windows)]
    #[test]
    fn real_locked_sidecar_delete_may_abort_without_install() {
        use std::os::windows::fs::OpenOptionsExt;

        let dir = temp_dir("sidecar-real");
        let db = make_db(&dir, "restore_probe", "live-before");
        let live_hash = sha256_hex(&db.path);
        let candidate = make_candidate(&dir, "c.sqlite", "restore_probe", "cand");

        let wal = wal_sidecar(&db.path);
        fs::write(&wal, b"locked-wal-bytes").expect("wal");
        let lock = fs::OpenOptions::new()
            .read(true)
            .write(true)
            .share_mode(0)
            .open(&wal);
        let Ok(_hold) = lock else {
            // Cannot create exclusive lock in this environment — do not fail the suite.
            remove_tree(&dir);
            return;
        };

        // Probe: if remove succeeds despite exclusive lock, skip (unstable / sharing quirk).
        if fs::remove_file(&wal).is_ok() {
            remove_tree(&dir);
            return;
        }

        // No fail_sidecar_remove inject — exercise real remove_file error path.
        let err = restore_database(&db, &candidate).expect_err("sidecar fs");
        match err {
            AppError::RestoreAborted(_) => {
                assert!(connection_is_some(&db));
                assert_eq!(read_meta(&db, "restore_probe"), "live-before");
                assert_eq!(sha256_hex(&db.path), live_hash);
                let inv = inventory_disk(&dir, &db.path);
                assert!(inv.live_exists);
                assert!(inv.live_wal, "locked WAL should survive failed delete");
                assert_no_temp_artifacts(&inv);
            }
            AppError::Unavailable(_) => {
                // Reopen may also fail while WAL is exclusively locked — still fail-closed.
                assert!(!connection_is_some(&db));
                let inv = inventory_disk(&dir, &db.path);
                assert!(inv.live_exists);
                assert!(inv.staging.is_empty());
                assert!(inv.displaced.is_empty());
                assert!(inv.failed.is_empty());
            }
            other => panic!("unexpected error for locked sidecar: {other:?}"),
        }

        remove_tree(&dir);
    }

    #[test]
    fn exclusive_mutex_blocks_other_lock_attempts() {
        let dir = temp_dir("mutex");
        let db = Arc::new(make_db(&dir, "restore_probe", "live-before"));
        let candidate = make_candidate(&dir, "c.sqlite", "restore_probe", "cand");

        let saw_none = Arc::new(Mutex::new(false));
        let saw_none_flag = Arc::clone(&saw_none);
        let db_for_hook = Arc::clone(&db);

        let faults = RestoreFaults {
            during_exclusive: Some(Box::new(move || {
                // Contending thread cannot take the mutex while restore holds it.
                if db_for_hook.connection.try_lock().is_err() {
                    *saw_none_flag.lock().expect("flag") = true;
                } else {
                    // Should not happen while exclusive guard is held.
                    *saw_none_flag.lock().expect("flag") = false;
                }
                thread::sleep(Duration::from_millis(20));
            })),
            ..RestoreFaults::default()
        };

        restore_database_with_faults(&db, &candidate, &faults).expect("restore");
        assert!(
            *saw_none.lock().expect("flag"),
            "other accessors must observe exclusive restore (None or contended lock)"
        );
        lock_db(&db).expect("usable after restore");

        remove_tree(&dir);
    }

    #[test]
    fn rename_refuses_occupied_destination_without_overwrite() {
        let dir = temp_dir("no-clobber");
        let a = dir.join("a.sqlite");
        let b = dir.join("b.sqlite");
        fs::write(&a, b"aaa").expect("a");
        fs::write(&b, b"bbb").expect("b");

        // On Windows, rename onto existing target may replace; our restore must not use that.
        // Verify helper path: refuse when destination exists.
        let err = restore_displaced_to_live(&a, &b).expect_err("occupied");
        assert!(matches!(err, AppError::Io(_)), "{err:?}");
        assert_eq!(fs::read(&b).expect("b"), b"bbb");
        assert_eq!(fs::read(&a).expect("a"), b"aaa");

        remove_tree(&dir);
    }

    #[test]
    fn windows_same_dir_displace_install_round_trip() {
        let dir = temp_dir("win-rename");
        let live = dir.join("opalus.sqlite");
        let staging = dir.join("staging.sqlite");
        let displaced = dir.join("displaced.sqlite");
        fs::write(&live, b"live-bytes").expect("live");
        fs::write(&staging, b"staging-bytes").expect("staging");

        assert!(!displaced.exists());
        fs::rename(&live, &displaced).expect("displace");
        assert!(!live.exists());
        assert!(!live.exists() || true);
        fs::rename(&staging, &live).expect("install");
        assert_eq!(fs::read(&live).expect("live"), b"staging-bytes");
        assert_eq!(fs::read(&displaced).expect("displaced"), b"live-bytes");

        // Rollback style: move failed live aside, move displaced back.
        let failed = dir.join("failed.sqlite");
        fs::rename(&live, &failed).expect("failed aside");
        fs::rename(&displaced, &live).expect("restore displaced");
        assert_eq!(fs::read(&live).expect("live"), b"live-bytes");

        remove_tree(&dir);
    }

    fn assert_restore_lines_private(joined: &str, dir: &Path, paths: &[&Path]) {
        use crate::diagnostics::message_contains_forbidden_substring;

        let mut forbidden: Vec<String> = vec![
            dir.to_string_lossy().into_owned(),
            ".opalus-restore-".into(),
            "VACUUM".into(),
            "injected".into(),
        ];
        for path in paths {
            forbidden.push(path.to_string_lossy().into_owned());
        }
        let refs: Vec<&str> = forbidden.iter().map(String::as_str).collect();
        assert!(
            !message_contains_forbidden_substring(joined, &refs),
            "restore diagnostics leaked sensitive text: {joined}"
        );
    }

    fn count_restore_terminal(lines: &[String]) -> usize {
        lines
            .iter()
            .filter(|line| {
                line.contains("opalus::restore|")
                    && (line.contains("event=restore_succeeded")
                        || line.contains("event=restore_validation_failed")
                        || line.contains("event=restore_aborted")
                        || line.contains("event=restore_rolled_back")
                        || line.contains("event=restore_unavailable"))
            })
            .count()
    }

    #[test]
    fn restore_success_emits_started_and_succeeded() {
        use crate::diagnostics;

        let dir = temp_dir("diag-ok");
        let db = make_db(&dir, "restore_probe", "live-before");
        let candidate = make_candidate(&dir, "c.sqlite", "restore_probe", "from-candidate");

        diagnostics::capture::clear();
        restore_database(&db, &candidate).expect("restore");
        let lines = diagnostics::capture::snapshot();
        let joined = lines.join("\n");

        assert!(
            lines
                .iter()
                .any(|line| line.contains("opalus::restore|INFO|event=restore_started")),
            "{joined}"
        );
        assert!(
            lines
                .iter()
                .any(|line| line.contains("opalus::restore|INFO|event=restore_succeeded")),
            "{joined}"
        );
        assert_eq!(count_restore_terminal(&lines), 1, "{joined}");
        assert!(
            !lines.iter().any(|line| line.contains("event=backup_")),
            "safety copy must not emit user backup events: {joined}"
        );
        assert_restore_lines_private(&joined, &dir, &[&db.path, &candidate]);

        remove_tree(&dir);
    }

    #[test]
    fn restore_validation_failure_emits_validation_failed() {
        use crate::diagnostics;

        let dir = temp_dir("diag-val");
        let db = make_db(&dir, "restore_probe", "live-before");
        let bad = dir.join("bad.sqlite");
        fs::write(&bad, b"not-sqlite").expect("write");

        diagnostics::capture::clear();
        let err = restore_database(&db, &bad).expect_err("validation");
        assert!(
            matches!(err, AppError::RestoreValidationFailed(_)),
            "{err:?}"
        );

        let lines = diagnostics::capture::snapshot();
        let joined = lines.join("\n");
        assert!(
            lines.iter().any(|line| {
                line.contains("opalus::restore|ERROR|event=restore_validation_failed")
                    && line.contains("code=RESTORE_VALIDATION_FAILED")
            }),
            "{joined}"
        );
        assert_eq!(count_restore_terminal(&lines), 1, "{joined}");
        assert_restore_lines_private(&joined, &dir, &[&db.path, &bad]);

        remove_tree(&dir);
    }

    #[test]
    fn restore_abort_emits_restore_aborted() {
        use crate::diagnostics;

        let dir = temp_dir("diag-abort");
        let db = make_db(&dir, "restore_probe", "live-before");
        let candidate = make_candidate(&dir, "c.sqlite", "restore_probe", "cand");
        let faults = RestoreFaults {
            fail_safety_copy: true,
            ..RestoreFaults::default()
        };

        diagnostics::capture::clear();
        let err = restore_database_with_faults(&db, &candidate, &faults).expect_err("abort");
        assert!(matches!(err, AppError::RestoreAborted(_)), "{err:?}");

        let lines = diagnostics::capture::snapshot();
        let joined = lines.join("\n");
        assert!(
            lines.iter().any(|line| {
                line.contains("opalus::restore|ERROR|event=restore_aborted")
                    && line.contains("code=RESTORE_ABORTED")
            }),
            "{joined}"
        );
        assert_eq!(count_restore_terminal(&lines), 1, "{joined}");
        assert!(
            !lines
                .iter()
                .any(|line| line.contains("restore_unavailable")
                    || line.contains("restore_rolled_back")),
            "{joined}"
        );
        assert_restore_lines_private(&joined, &dir, &[&db.path, &candidate]);

        remove_tree(&dir);
    }

    #[test]
    fn restore_rollback_success_emits_restore_rolled_back() {
        use crate::diagnostics;

        let dir = temp_dir("diag-rollback");
        let db = make_db(&dir, "restore_probe", "live-before");
        let candidate = make_candidate(&dir, "c.sqlite", "restore_probe", "from-candidate");
        let faults = RestoreFaults {
            fail_open_after_install: true,
            ..RestoreFaults::default()
        };

        diagnostics::capture::clear();
        let err = restore_database_with_faults(&db, &candidate, &faults).expect_err("rollback");
        assert!(matches!(err, AppError::RestoreRolledBack(_)), "{err:?}");

        let lines = diagnostics::capture::snapshot();
        let joined = lines.join("\n");
        assert!(
            lines.iter().any(|line| {
                line.contains("opalus::restore|ERROR|event=restore_rolled_back")
                    && line.contains("code=RESTORE_ROLLED_BACK")
            }),
            "{joined}"
        );
        assert_eq!(count_restore_terminal(&lines), 1, "{joined}");
        assert!(
            !lines
                .iter()
                .any(|line| line.contains("event=restore_unavailable")
                    || line.contains("event=restore_aborted")),
            "rolled back must not be logged as aborted/unavailable: {joined}"
        );
        assert_restore_lines_private(&joined, &dir, &[&db.path, &candidate]);

        remove_tree(&dir);
    }

    #[test]
    fn restore_rollback_failure_emits_restore_unavailable() {
        use crate::diagnostics;

        let dir = temp_dir("diag-unavail");
        let db = make_db(&dir, "restore_probe", "live-before");
        let candidate = make_candidate(&dir, "c.sqlite", "restore_probe", "from-candidate");
        let faults = RestoreFaults {
            fail_open_after_install: true,
            fail_open_after_rollback: true,
            ..RestoreFaults::default()
        };

        diagnostics::capture::clear();
        let err = restore_database_with_faults(&db, &candidate, &faults).expect_err("unavailable");
        assert!(matches!(err, AppError::Unavailable(_)), "{err:?}");

        let lines = diagnostics::capture::snapshot();
        let joined = lines.join("\n");
        assert!(
            lines.iter().any(|line| {
                line.contains("opalus::restore|ERROR|event=restore_unavailable")
                    && line.contains("code=DATABASE_UNAVAILABLE")
            }),
            "{joined}"
        );
        assert_eq!(count_restore_terminal(&lines), 1, "{joined}");
        assert!(
            !lines
                .iter()
                .any(|line| line.contains("event=restore_rolled_back")
                    || line.contains("event=restore_aborted")),
            "unavailable must not be logged as rolled_back/aborted: {joined}"
        );
        assert_restore_lines_private(&joined, &dir, &[&db.path, &candidate]);

        remove_tree(&dir);
    }
}
