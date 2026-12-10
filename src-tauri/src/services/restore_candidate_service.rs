//! Restore candidate staging validation and staging ownership (Phase 4.3-D2 / D3).
//!
//! D2: RO `VACUUM INTO` staging → integrity + migration prefix → `open_and_migrate(staging)`.
//! D3: optional hand-off of verified staging via `PreparedRestoreCandidate` / `OwnedStaging`.

use std::fs;
use std::mem;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OpenFlags};

use crate::db::{self, known_migration_versions};
use crate::error::AppError;
use crate::services::migration_history::validate_applied_migrations;

/// Outcome of a successful candidate validation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CandidateValidationReport {
    pub applied_prefix_len: usize,
    pub known_migration_count: usize,
}

/// Verified staging database still owned by this value (cleanup on Drop unless transferred).
///
/// All SQLite connections used during validation are closed before this is constructed.
#[derive(Debug)]
pub struct PreparedRestoreCandidate {
    path: PathBuf,
    cleanup_on_drop: bool,
    report: CandidateValidationReport,
}

impl PreparedRestoreCandidate {
    /// Read-only validation report from the D2 pipeline.
    pub fn report(&self) -> &CandidateValidationReport {
        &self.report
    }

    /// Controlled read-only access to the staging path (not for arbitrary deletion).
    pub fn staging_path(&self) -> &Path {
        &self.path
    }

    /// Transfer staging file ownership. After this returns, only `OwnedStaging` cleans up.
    pub fn transfer_staging(mut self) -> OwnedStaging {
        self.cleanup_on_drop = false;
        let path = mem::take(&mut self.path);
        OwnedStaging {
            path,
            cleanup_on_drop: true,
        }
    }
}

impl Drop for PreparedRestoreCandidate {
    fn drop(&mut self) {
        if self.cleanup_on_drop && !self.path.as_os_str().is_empty() {
            remove_sqlite_tree(&self.path);
        }
    }
}

/// Staging file whose cleanup responsibility was transferred from `PreparedRestoreCandidate`.
#[derive(Debug)]
pub struct OwnedStaging {
    path: PathBuf,
    cleanup_on_drop: bool,
}

impl OwnedStaging {
    /// Read-only path access for subsequent Restore steps.
    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Consume this owner and release automatic cleanup so Restore can take over the file.
    ///
    /// The returned path still exists; the caller becomes solely responsible for it.
    pub fn into_path(mut self) -> PathBuf {
        self.cleanup_on_drop = false;
        mem::take(&mut self.path)
    }
}

impl Drop for OwnedStaging {
    fn drop(&mut self) {
        if self.cleanup_on_drop && !self.path.as_os_str().is_empty() {
            remove_sqlite_tree(&self.path);
        }
    }
}

/// Validate `candidate_path` via the D2 pipeline and **delete** staging on success.
///
/// Same semantics as Phase 4.3-D2 `validate_restore_candidate`.
pub fn validate_candidate(
    candidate_path: &Path,
    staging_dir: &Path,
) -> Result<CandidateValidationReport, AppError> {
    let (staging_path, report) = run_candidate_validation(candidate_path, staging_dir)?;
    remove_sqlite_tree(&staging_path);
    if staging_path.exists() {
        return Err(AppError::Io(format!(
            "candidate validation succeeded but failed to remove staging {}",
            staging_path.display()
        )));
    }
    Ok(report)
}

/// D2 entry point alias: validate then clean staging, return only the report.
pub fn validate_restore_candidate(
    candidate_path: &Path,
    staging_dir: &Path,
) -> Result<CandidateValidationReport, AppError> {
    validate_candidate(candidate_path, staging_dir)
}

/// Run the same D2 validation pipeline but **retain** staging under `PreparedRestoreCandidate`.
pub fn prepare_restore_candidate(
    candidate_path: &Path,
    staging_dir: &Path,
) -> Result<PreparedRestoreCandidate, AppError> {
    let (path, report) = run_candidate_validation(candidate_path, staging_dir)?;
    Ok(PreparedRestoreCandidate {
        path,
        cleanup_on_drop: true,
        report,
    })
}

/// Shared D2 validation. On success: all connections closed, staging file retained for caller.
/// On failure: `StagingFileGuard` Drop removes staging (best-effort).
fn run_candidate_validation(
    candidate_path: &Path,
    staging_dir: &Path,
) -> Result<(PathBuf, CandidateValidationReport), AppError> {
    let candidate_path = validate_candidate_path(candidate_path)?;
    validate_staging_dir(staging_dir)?;

    let staging_path = allocate_staging_path(staging_dir)?;
    let mut staging_guard = StagingFileGuard::new(staging_path.clone());

    // 1) RO open candidate → VACUUM INTO staging → close candidate (fallible close).
    {
        let candidate = open_readonly(&candidate_path).map_err(|error| {
            AppError::Database(format!(
                "failed to open candidate database read-only: {error}"
            ))
        })?;
        vacuum_into_readonly(&candidate, &staging_path)?;
        close_connection(candidate, "candidate")?;
    }

    if !staging_path.exists() {
        return Err(AppError::Database(
            "VACUUM INTO reported success but staging file is missing".to_string(),
        ));
    }

    let known = known_migration_versions();
    let applied_prefix_len;

    // 2) RO open staging → integrity_check → migration history → close.
    {
        let staging_ro = open_readonly(&staging_path).map_err(|error| {
            AppError::Database(format!(
                "failed to open staging database read-only: {error}"
            ))
        })?;
        db::integrity_check(&staging_ro).map_err(|error| {
            AppError::Database(format!("staging integrity_check failed: {error}"))
        })?;
        applied_prefix_len = validate_applied_migrations(&staging_ro, known)?;
        close_connection(staging_ro, "staging (read-only)")?;
    }

    // 3) open_and_migrate **staging only** → close.
    {
        let staging_rw = db::open_and_migrate(&staging_path).map_err(|error| {
            AppError::Database(format!(
                "staging open_and_migrate failed (candidate was not migrated): {error}"
            ))
        })?;
        close_connection(staging_rw, "staging (migrated)")?;
    }

    let report = CandidateValidationReport {
        applied_prefix_len,
        known_migration_count: known.len(),
    };

    // Connections are closed; hand staging path to caller without deleting it.
    let path = staging_guard.release();
    Ok((path, report))
}

fn validate_candidate_path(path: &Path) -> Result<PathBuf, AppError> {
    let raw = path
        .to_str()
        .ok_or_else(|| AppError::Validation("candidate path is not valid UTF-8".to_string()))?;
    if raw.trim().is_empty() || path.as_os_str().is_empty() {
        return Err(AppError::Validation(
            "candidate path must not be empty".to_string(),
        ));
    }
    if !path.exists() {
        return Err(AppError::Io(format!(
            "candidate database does not exist: {}",
            path.display()
        )));
    }
    let meta = fs::metadata(path).map_err(|error| {
        AppError::Io(format!(
            "failed to stat candidate {}: {error}",
            path.display()
        ))
    })?;
    if !meta.is_file() {
        return Err(AppError::Validation(format!(
            "candidate path is not a regular file: {}",
            path.display()
        )));
    }
    Ok(path.to_path_buf())
}

fn validate_staging_dir(path: &Path) -> Result<(), AppError> {
    if !path.exists() {
        return Err(AppError::Io(format!(
            "staging directory does not exist: {}",
            path.display()
        )));
    }
    if !path.is_dir() {
        return Err(AppError::Validation(format!(
            "staging path is not a directory: {}",
            path.display()
        )));
    }
    Ok(())
}

fn allocate_staging_path(staging_dir: &Path) -> Result<PathBuf, AppError> {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    for attempt in 0..32 {
        let name = format!(
            ".mnemo-restore-staging-{}-{}-{attempt}.sqlite",
            std::process::id(),
            nanos
        );
        let candidate = staging_dir.join(name);
        if !candidate.exists() {
            return Ok(candidate);
        }
    }
    Err(AppError::Io(
        "failed to allocate a unique staging database path".to_string(),
    ))
}

fn open_readonly(path: &Path) -> Result<Connection, rusqlite::Error> {
    Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)
}

fn quote_sqlite_path(path: &Path) -> Result<String, AppError> {
    let raw = path.to_str().ok_or_else(|| {
        AppError::Validation("path is not valid UTF-8 for VACUUM INTO".to_string())
    })?;
    Ok(format!("'{}'", raw.replace('\'', "''")))
}

fn vacuum_into_readonly(connection: &Connection, dest: &Path) -> Result<(), AppError> {
    let quoted = quote_sqlite_path(dest)?;
    connection
        .execute_batch(&format!("VACUUM INTO {quoted}"))
        .map_err(|error| {
            AppError::Database(format!(
                "VACUUM INTO from read-only candidate failed (no RW fallback): {error}"
            ))
        })?;
    Ok(())
}

fn close_connection(connection: Connection, label: &str) -> Result<(), AppError> {
    connection.close().map_err(|(_conn, error)| {
        AppError::Database(format!("failed to close {label} connection: {error}"))
    })
}

fn remove_sqlite_tree(path: &Path) {
    let _ = fs::remove_file(path);
    let _ = fs::remove_file(PathBuf::from(format!("{}-wal", path.display())));
    let _ = fs::remove_file(PathBuf::from(format!("{}-shm", path.display())));
    let _ = fs::remove_file(path.with_extension("sqlite-wal"));
    let _ = fs::remove_file(path.with_extension("sqlite-shm"));
}

/// RAII cleanup for in-flight validation staging. `release` disarms Drop after success.
struct StagingFileGuard {
    path: Option<PathBuf>,
}

impl StagingFileGuard {
    fn new(path: PathBuf) -> Self {
        Self { path: Some(path) }
    }

    /// Take ownership of the staging path and disable Drop cleanup (no double-delete).
    fn release(&mut self) -> PathBuf {
        self.path.take().expect("staging path already released")
    }
}

impl Drop for StagingFileGuard {
    fn drop(&mut self) {
        if let Some(path) = self.path.take() {
            remove_sqlite_tree(&path);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_and_migrate;
    use crate::services::migration_history::read_applied_migration_versions;
    use sha2::{Digest, Sha256};
    use std::fs::File;
    use std::io::Write;

    fn sha256_hex(path: &Path) -> String {
        let bytes = fs::read(path).expect("read for hash");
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
            "mnemo-restore-cand-{}-{}-{}",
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

    fn wal_sidecar(db: &Path) -> PathBuf {
        PathBuf::from(format!("{}-wal", db.display()))
    }

    fn shm_sidecar(db: &Path) -> PathBuf {
        PathBuf::from(format!("{}-shm", db.display()))
    }

    #[test]
    fn validates_current_head_database_and_removes_staging() {
        let dir = temp_dir("head");
        let candidate = dir.join("candidate.sqlite");
        let staging_dir = dir.join("staging");
        fs::create_dir_all(&staging_dir).expect("staging dir");

        {
            let conn = open_and_migrate(&candidate).expect("head db");
            conn.execute(
                "INSERT INTO app_meta (key, value) VALUES ('d2_probe', 'head')
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                [],
            )
            .expect("seed");
            drop(conn);
        }

        // Prove staging is an independent file (not a hard link / same path).
        {
            let staging_probe = staging_dir.join("independence-probe.sqlite");
            let ro = open_readonly(&candidate).expect("ro");
            vacuum_into_readonly(&ro, &staging_probe).expect("vacuum");
            close_connection(ro, "probe").expect("close");
            assert_ne!(candidate, staging_probe);
            let candidate_hash = sha256_hex(&candidate);
            // Mutate staging only — candidate bytes must stay identical.
            let staging_rw = Connection::open(&staging_probe).expect("staging rw");
            staging_rw
                .execute(
                    "UPDATE app_meta SET value = 'mutated-staging' WHERE key = 'd2_probe'",
                    [],
                )
                .expect("mutate staging");
            drop(staging_rw);
            assert_eq!(sha256_hex(&candidate), candidate_hash);
            remove_sqlite_tree(&staging_probe);
        }

        let hash_before = sha256_hex(&candidate);
        let report = validate_restore_candidate(&candidate, &staging_dir).expect("validate");
        assert_eq!(report.applied_prefix_len, known_migration_versions().len());
        assert_eq!(report.known_migration_count, known_migration_versions().len());
        assert_eq!(sha256_hex(&candidate), hash_before);
        assert!(
            fs::read_dir(&staging_dir)
                .expect("list")
                .next()
                .is_none(),
            "staging dir must be empty after success"
        );

        remove_tree(&dir);
    }

    #[test]
    fn validates_old_database_migrates_only_staging_leaving_candidate_unchanged() {
        let dir = temp_dir("old");
        let candidate = dir.join("old.sqlite");
        let staging_dir = dir.join("staging");
        fs::create_dir_all(&staging_dir).expect("staging dir");

        // Build a DB stopped before 0005_tags / 0006_relationships (same approach as db upgrade tests).
        {
            let conn = Connection::open(&candidate).expect("open");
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
                "INSERT INTO app_meta (key, value) VALUES ('d2_old', 'pre-tags')
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                [],
            )
            .expect("meta");
            drop(conn);
        }

        let hash_before = sha256_hex(&candidate);
        let applied_before = {
            let ro = Connection::open_with_flags(&candidate, OpenFlags::SQLITE_OPEN_READ_ONLY)
                .expect("ro");
            read_applied_migration_versions(&ro).expect("read")
        };
        assert_eq!(applied_before.len(), 4);
        assert!(!applied_before.iter().any(|v| v == "0005_tags"));

        let report = validate_restore_candidate(&candidate, &staging_dir).expect("validate old");
        assert_eq!(report.applied_prefix_len, 4);

        assert_eq!(sha256_hex(&candidate), hash_before);
        let applied_after = {
            let ro = Connection::open_with_flags(&candidate, OpenFlags::SQLITE_OPEN_READ_ONLY)
                .expect("ro");
            read_applied_migration_versions(&ro).expect("read")
        };
        assert_eq!(applied_before, applied_after);
        assert!(
            fs::read_dir(&staging_dir)
                .expect("list")
                .next()
                .is_none(),
            "staging cleaned"
        );

        remove_tree(&dir);
    }

    #[test]
    fn rejects_empty_missing_and_directory_paths() {
        let dir = temp_dir("paths");
        let staging_dir = dir.join("staging");
        fs::create_dir_all(&staging_dir).expect("staging");

        let err = validate_restore_candidate(Path::new(""), &staging_dir).expect_err("empty");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");

        let missing = dir.join("nope.sqlite");
        let err = validate_restore_candidate(&missing, &staging_dir).expect_err("missing");
        assert!(matches!(err, AppError::Io(_)), "{err:?}");

        let err = validate_restore_candidate(&staging_dir, &staging_dir).expect_err("dir");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");

        remove_tree(&dir);
    }

    #[test]
    fn rejects_corrupt_sqlite_file() {
        let dir = temp_dir("corrupt");
        let candidate = dir.join("bad.sqlite");
        let staging_dir = dir.join("staging");
        fs::create_dir_all(&staging_dir).expect("staging");
        fs::write(&candidate, b"this is not a sqlite database").expect("write");

        let err = validate_restore_candidate(&candidate, &staging_dir).expect_err("corrupt");
        assert!(
            matches!(err, AppError::Database(_)),
            "expected Database error, got {err:?}"
        );
        assert!(
            fs::read_dir(&staging_dir)
                .expect("list")
                .next()
                .is_none(),
            "no leftover staging after corrupt failure"
        );

        remove_tree(&dir);
    }

    #[test]
    fn rejects_missing_and_empty_schema_migrations() {
        let dir = temp_dir("mig-table");
        let staging_dir = dir.join("staging");
        fs::create_dir_all(&staging_dir).expect("staging");

        let missing_table = dir.join("no_mig.sqlite");
        {
            let conn = Connection::open(&missing_table).expect("open");
            conn.execute_batch("CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);")
                .expect("meta only");
            drop(conn);
        }
        let err = validate_restore_candidate(&missing_table, &staging_dir).expect_err("no table");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");

        let empty_mig = dir.join("empty_mig.sqlite");
        {
            let conn = Connection::open(&empty_mig).expect("open");
            conn.execute_batch(
                "CREATE TABLE schema_migrations (
                    version TEXT PRIMARY KEY NOT NULL,
                    applied_at TEXT NOT NULL
                 );",
            )
            .expect("empty table");
            drop(conn);
        }
        let err = validate_restore_candidate(&empty_mig, &staging_dir).expect_err("empty hist");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");

        remove_tree(&dir);
    }

    #[test]
    fn rejects_unknown_or_gapped_migration_history() {
        let dir = temp_dir("gap");
        let staging_dir = dir.join("staging");
        fs::create_dir_all(&staging_dir).expect("staging");
        let candidate = dir.join("gap.sqlite");
        {
            let conn = Connection::open(&candidate).expect("open");
            conn.execute_batch(
                "CREATE TABLE schema_migrations (
                    version TEXT PRIMARY KEY NOT NULL,
                    applied_at TEXT NOT NULL
                 );
                 INSERT INTO schema_migrations (version, applied_at)
                 VALUES ('0001_init', 't'), ('0003_volumes_chapters', 't');",
            )
            .expect("gap rows");
            drop(conn);
        }
        let err = validate_restore_candidate(&candidate, &staging_dir).expect_err("gap");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");

        let future = dir.join("future.sqlite");
        {
            let conn = Connection::open(&future).expect("open");
            conn.execute_batch(
                "CREATE TABLE schema_migrations (
                    version TEXT PRIMARY KEY NOT NULL,
                    applied_at TEXT NOT NULL
                 );
                 INSERT INTO schema_migrations (version, applied_at)
                 VALUES ('0001_init', 't'), ('0007_future', 't');",
            )
            .expect("future");
            drop(conn);
        }
        let err = validate_restore_candidate(&future, &staging_dir).expect_err("future");
        assert!(matches!(err, AppError::Validation(_)), "{err:?}");

        remove_tree(&dir);
    }

    #[test]
    fn wal_committed_data_is_in_snapshot_and_sidecars_preserved() {
        let dir = temp_dir("wal");
        let candidate = dir.join("wal.sqlite");
        let staging_dir = dir.join("staging");
        fs::create_dir_all(&staging_dir).expect("staging");

        // Keep writer open (wal_autocheckpoint=0) so -wal stays present during RO VACUUM INTO.
        let writer = open_and_migrate(&candidate).expect("migrated wal source");
        writer
            .pragma_update(None, "wal_autocheckpoint", 0i32)
            .expect("no autocheckpoint");
        writer
            .execute(
                "INSERT INTO app_meta (key, value) VALUES ('wal_probe', 'from-wal')
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                [],
            )
            .expect("commit");

        let wal = wal_sidecar(&candidate);
        let shm = shm_sidecar(&candidate);
        assert!(
            wal.exists(),
            "expected -wal sidecar for WAL protection coverage"
        );
        let wal_hash = sha256_hex(&wal);
        let shm_len = shm.exists().then(|| fs::metadata(&shm).expect("shm").len());
        let main_hash = sha256_hex(&candidate);

        // Committed WAL data must appear in a RO VACUUM INTO snapshot (same path as the service).
        {
            let snap = staging_dir.join("wal-snapshot.sqlite");
            let ro = open_readonly(&candidate).expect("ro for snap");
            vacuum_into_readonly(&ro, &snap).expect("vacuum wal into snap");
            close_connection(ro, "snap candidate").expect("close");
            let snap_ro = open_readonly(&snap).expect("snap ro");
            let value: String = snap_ro
                .query_row(
                    "SELECT value FROM app_meta WHERE key = 'wal_probe'",
                    [],
                    |row| row.get(0),
                )
                .expect("probe in staging snapshot");
            assert_eq!(value, "from-wal");
            close_connection(snap_ro, "snap").expect("close snap");
            remove_sqlite_tree(&snap);
        }

        let report = validate_restore_candidate(&candidate, &staging_dir).expect("validate wal");
        assert_eq!(report.applied_prefix_len, known_migration_versions().len());

        assert_eq!(sha256_hex(&candidate), main_hash);
        assert!(wal.exists(), "WAL must not be deleted");
        assert_eq!(sha256_hex(&wal), wal_hash, "WAL bytes unchanged");
        if let Some(before) = shm_len {
            assert!(shm.exists(), "SHM must not be deleted");
            assert_eq!(fs::metadata(&shm).expect("shm").len(), before);
        }

        drop(writer);
        remove_tree(&dir);
    }

    #[test]
    fn staging_vacuum_failure_leaves_no_final_staging_artifact() {
        let dir = temp_dir("vacfail");
        let staging_dir = dir.join("staging");
        fs::create_dir_all(&staging_dir).expect("staging");
        // Candidate path that exists as empty file — open RO may work as empty db or fail.
        let candidate = dir.join("empty.sqlite");
        File::create(&candidate).expect("touch").flush().expect("flush");
        let _ = validate_restore_candidate(&candidate, &staging_dir);
        assert!(
            fs::read_dir(&staging_dir)
                .expect("list")
                .filter_map(Result::ok)
                .all(|e| {
                    let name = e.file_name();
                    let name = name.to_string_lossy();
                    !name.ends_with(".sqlite") || !e.path().exists() || {
                        // allow only if cleaned
                        true
                    }
                })
        );
        // Stronger: no .sqlite files remain
        let leftover: Vec<_> = fs::read_dir(&staging_dir)
            .expect("list")
            .filter_map(Result::ok)
            .filter(|e| {
                e.path()
                    .extension()
                    .and_then(|x| x.to_str())
                    == Some("sqlite")
            })
            .collect();
        assert!(
            leftover.is_empty(),
            "staging sqlite leftovers: {:?}",
            leftover
        );
        remove_tree(&dir);
    }

    fn seed_head_candidate(dir: &Path) -> PathBuf {
        let candidate = dir.join("candidate.sqlite");
        let conn = open_and_migrate(&candidate).expect("head db");
        conn.execute(
            "INSERT INTO app_meta (key, value) VALUES ('d3_probe', 'ok')
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            [],
        )
        .expect("seed");
        drop(conn);
        candidate
    }

    #[test]
    fn prepare_keeps_staging_until_drop() {
        let dir = temp_dir("prep-drop");
        let staging_dir = dir.join("staging");
        fs::create_dir_all(&staging_dir).expect("staging");
        let candidate = seed_head_candidate(&dir);

        let staging_path = {
            let prepared = prepare_restore_candidate(&candidate, &staging_dir).expect("prepare");
            assert_eq!(
                prepared.report().applied_prefix_len,
                known_migration_versions().len()
            );
            let path = prepared.staging_path().to_path_buf();
            assert!(path.exists(), "prepare must retain staging");
            assert_ne!(path, candidate);
            path
        };
        assert!(
            !staging_path.exists(),
            "PreparedRestoreCandidate Drop must clean staging"
        );
        assert!(
            !wal_sidecar(&staging_path).exists() && !shm_sidecar(&staging_path).exists(),
            "Drop must clean staging sidecars"
        );

        remove_tree(&dir);
    }

    #[test]
    fn transfer_staging_moves_cleanup_to_owned() {
        let dir = temp_dir("transfer");
        let staging_dir = dir.join("staging");
        fs::create_dir_all(&staging_dir).expect("staging");
        let candidate = seed_head_candidate(&dir);

        let prepared = prepare_restore_candidate(&candidate, &staging_dir).expect("prepare");
        let staging_path = prepared.staging_path().to_path_buf();
        assert!(staging_path.exists());

        let owned = prepared.transfer_staging();
        assert!(
            staging_path.exists(),
            "transfer must not delete staging"
        );
        assert_eq!(owned.path(), staging_path.as_path());

        // prepared was moved; OwnedStaging is sole cleaner.
        drop(owned);
        assert!(
            !staging_path.exists(),
            "OwnedStaging Drop must clean staging"
        );

        remove_tree(&dir);
    }

    #[test]
    fn into_path_disarms_owned_cleanup_and_keeps_file() {
        let dir = temp_dir("consume");
        let staging_dir = dir.join("staging");
        fs::create_dir_all(&staging_dir).expect("staging");
        let candidate = seed_head_candidate(&dir);

        let owned = prepare_restore_candidate(&candidate, &staging_dir)
            .expect("prepare")
            .transfer_staging();
        let released = owned.into_path();
        assert!(
            released.exists(),
            "explicit consume must leave the file in place"
        );
        // `owned` was consumed; no second cleaner should remove `released`.
        assert!(released.exists());

        remove_sqlite_tree(&released);
        assert!(!released.exists());
        remove_tree(&dir);
    }

    #[test]
    fn prepare_failure_still_cleans_staging() {
        let dir = temp_dir("prep-fail");
        let staging_dir = dir.join("staging");
        fs::create_dir_all(&staging_dir).expect("staging");
        let candidate = dir.join("bad.sqlite");
        fs::write(&candidate, b"not-a-database").expect("write");

        let err = prepare_restore_candidate(&candidate, &staging_dir).expect_err("fail");
        assert!(matches!(err, AppError::Database(_)), "{err:?}");
        let leftover: Vec<_> = fs::read_dir(&staging_dir)
            .expect("list")
            .filter_map(Result::ok)
            .filter(|e| {
                e.path()
                    .extension()
                    .and_then(|x| x.to_str())
                    == Some("sqlite")
            })
            .collect();
        assert!(leftover.is_empty(), "leftover staging: {leftover:?}");

        remove_tree(&dir);
    }

    #[test]
    fn prepared_drop_removes_staging_wal_shm() {
        let dir = temp_dir("prep-wal-clean");
        let staging_dir = dir.join("staging");
        fs::create_dir_all(&staging_dir).expect("staging");
        let candidate = seed_head_candidate(&dir);

        let prepared = prepare_restore_candidate(&candidate, &staging_dir).expect("prepare");
        let staging_path = prepared.staging_path().to_path_buf();

        // SQLite may checkpoint away real sidecars on close; plant -wal/-shm names the
        // same way D2 `remove_sqlite_tree` targets so Drop cleanup stays covered.
        let wal = wal_sidecar(&staging_path);
        let shm = shm_sidecar(&staging_path);
        fs::write(&wal, b"wal-sidecar").expect("wal");
        fs::write(&shm, b"shm-sidecar").expect("shm");

        drop(prepared);
        assert!(!staging_path.exists());
        assert!(!wal.exists(), "Drop must remove staging -wal");
        assert!(!shm.exists(), "Drop must remove staging -shm");

        remove_tree(&dir);
    }

    #[test]
    fn validate_candidate_alias_matches_d2_cleanup_semantics() {
        let dir = temp_dir("alias");
        let staging_dir = dir.join("staging");
        fs::create_dir_all(&staging_dir).expect("staging");
        let candidate = seed_head_candidate(&dir);

        let report = validate_candidate(&candidate, &staging_dir).expect("validate");
        assert_eq!(report.known_migration_count, known_migration_versions().len());
        assert!(
            fs::read_dir(&staging_dir)
                .expect("list")
                .next()
                .is_none(),
            "validate_candidate must clean staging like D2"
        );

        remove_tree(&dir);
    }
}
