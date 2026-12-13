//! Phase 4.3-D1-A probes: does rusqlite *bundled* SQLite allow
//! `VACUUM INTO` from a `SQLITE_OPEN_READ_ONLY` connection?
//!
//! These tests must not alter production open/migrate/backup paths.
//! If RO + VACUUM INTO fails, tests fail loudly — no RW fallback.

#![cfg(test)]

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OpenFlags};

use crate::db;

fn probe_dir(label: &str) -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dir = std::env::temp_dir().join(format!(
        "opalus-vacuum-ro-{}-{}-{}",
        label,
        std::process::id(),
        nanos
    ));
    fs::create_dir_all(&dir).expect("probe dir");
    dir
}

fn remove_tree(path: &Path) {
    let _ = fs::remove_dir_all(path);
}

fn wal_path(db: &Path) -> PathBuf {
    PathBuf::from(format!("{}-wal", db.display()))
}

fn shm_path(db: &Path) -> PathBuf {
    PathBuf::from(format!("{}-shm", db.display()))
}

fn sha256_hex(path: &Path) -> String {
    use sha2::{Digest, Sha256};
    let bytes = fs::read(path).unwrap_or_else(|e| panic!("read {}: {e}", path.display()));
    let digest = Sha256::digest(&bytes);
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

fn quote_sqlite_path(path: &Path) -> String {
    let raw = path.to_str().expect("utf-8 path");
    format!("'{}'", raw.replace('\'', "''"))
}

fn open_readonly(path: &Path) -> Result<Connection, rusqlite::Error> {
    Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)
}

fn vacuum_into(connection: &Connection, dest: &Path) -> Result<(), rusqlite::Error> {
    let sql = format!("VACUUM INTO {}", quote_sqlite_path(dest));
    connection.execute_batch(&sql)
}

#[test]
fn reports_bundled_sqlite_version() {
    let version = rusqlite::version();
    let number = rusqlite::version_number();
    eprintln!("bundled SQLite version string: {version}");
    eprintln!("bundled SQLite version_number: {number}");
    assert!(
        !version.is_empty(),
        "rusqlite::version() must return bundled SQLite version"
    );
    assert!(number > 0, "rusqlite::version_number() must be positive");
}

#[test]
fn readonly_vacuum_into_plain_database_preserves_source_bytes() {
    let dir = probe_dir("plain");
    let source = dir.join("source.sqlite");
    let staging = dir.join("staging.sqlite");

    {
        let conn = Connection::open(&source).expect("create source");
        // Intentionally do NOT call db::configure_connection / open_and_migrate.
        conn.execute_batch(
            "CREATE TABLE probe (id INTEGER PRIMARY KEY, note TEXT NOT NULL);
             INSERT INTO probe (id, note) VALUES (1, 'plain-ro-vacuum');",
        )
        .expect("seed");
    }

    let hash_before = sha256_hex(&source);

    {
        let ro = match open_readonly(&source) {
            Ok(c) => c,
            Err(error) => {
                remove_tree(&dir);
                panic!("failed to open source READ_ONLY: {error}");
            }
        };

        if let Err(error) = vacuum_into(&ro, &staging) {
            remove_tree(&dir);
            panic!(
                "bundled SQLite refused VACUUM INTO from SQLITE_OPEN_READ_ONLY: {error:?} \
                 (do not RW-fallback; redesign required)"
            );
        }
        // Drop RO connection before hashing source again / opening staging.
    }

    assert!(staging.exists(), "staging must be created");
    assert_ne!(
        source.canonicalize().expect("source canon"),
        staging.canonicalize().expect("staging canon"),
        "staging path must differ from source"
    );
    let hash_after = sha256_hex(&source);
    assert_eq!(
        hash_before, hash_after,
        "source SHA256 must be unchanged after RO VACUUM INTO"
    );

    {
        let staged = Connection::open(&staging).expect("open staging");
        db::integrity_check(&staged).expect("staging integrity_check");
        let note: String = staged
            .query_row("SELECT note FROM probe WHERE id = 1", [], |row| row.get(0))
            .expect("row in staging");
        assert_eq!(note, "plain-ro-vacuum");
        staged
            .execute(
                "INSERT INTO probe (id, note) VALUES (2, 'staging-only')",
                [],
            )
            .expect("mutate staging only");
    }

    assert_eq!(
        hash_before,
        sha256_hex(&source),
        "mutating staging must not change source bytes (independent file / inode)"
    );

    remove_tree(&dir);
}

#[test]
fn readonly_vacuum_into_wal_database_includes_committed_data() {
    let dir = probe_dir("wal");
    let source = dir.join("source.sqlite");
    let staging = dir.join("staging.sqlite");

    // Keep the writer connection alive so SQLite does not checkpoint-on-close
    // before we snapshot. wal_autocheckpoint=0 reduces background checkpoints.
    let writer = Connection::open(&source).expect("create wal source");
    // Do NOT call configure_connection / apply_migrations.
    writer
        .query_row("PRAGMA journal_mode = WAL", [], |row| {
            row.get::<_, String>(0)
        })
        .expect("enable wal");
    writer
        .pragma_update(None, "wal_autocheckpoint", 0i32)
        .expect("disable autocheckpoint");
    writer
        .execute_batch(
            "CREATE TABLE probe (id INTEGER PRIMARY KEY, note TEXT NOT NULL);
             INSERT INTO probe (id, note) VALUES (1, 'committed-in-wal');",
        )
        .expect("commit while WAL active");

    let mode: String = writer
        .query_row("PRAGMA journal_mode", [], |row| row.get(0))
        .expect("journal_mode");
    assert!(
        mode.eq_ignore_ascii_case("wal"),
        "expected wal mode, got {mode}"
    );

    let wal = wal_path(&source);
    let shm = shm_path(&source);
    let wal_existed_before = wal.exists();
    let shm_existed_before = shm.exists();
    let wal_hash_before = if wal_existed_before {
        Some(sha256_hex(&wal))
    } else {
        None
    };
    let shm_len_before = if shm_existed_before {
        Some(fs::metadata(&shm).expect("shm meta").len())
    } else {
        None
    };
    let source_hash_before = sha256_hex(&source);

    println!(
        "WAL probe sidecars before RO VACUUM INTO: wal_exists={wal_existed_before} shm_exists={shm_existed_before}"
    );
    assert!(
        wal_existed_before,
        "could not retain a -wal sidecar under wal_autocheckpoint=0 with writer open; \
         WAL-sidecar protection is not covered in this environment"
    );

    {
        let ro = match open_readonly(&source) {
            Ok(c) => c,
            Err(error) => {
                drop(writer);
                remove_tree(&dir);
                panic!("failed to open WAL source READ_ONLY (writer still open): {error}");
            }
        };

        if let Err(error) = vacuum_into(&ro, &staging) {
            drop(ro);
            drop(writer);
            remove_tree(&dir);
            panic!(
                "bundled SQLite refused VACUUM INTO from READ_ONLY on WAL db: {error:?} \
                 (do not RW-fallback; redesign required)"
            );
        }
    }

    assert!(staging.exists(), "staging must exist");

    let source_hash_after = sha256_hex(&source);
    assert_eq!(
        source_hash_before, source_hash_after,
        "main source file SHA256 must be unchanged"
    );

    if wal_existed_before {
        assert!(
            wal.exists(),
            "existing WAL sidecar must not be deleted by RO VACUUM INTO"
        );
        assert_eq!(
            wal_hash_before.as_ref().map(String::as_str),
            Some(sha256_hex(&wal)).as_deref(),
            "WAL file bytes must be unchanged"
        );
    }
    if shm_existed_before {
        assert!(
            shm.exists(),
            "existing SHM sidecar must not be deleted by RO VACUUM INTO"
        );
        let shm_len_after = fs::metadata(&shm).expect("shm meta after").len();
        assert_eq!(
            shm_len_before,
            Some(shm_len_after),
            "SHM size should remain stable under RO snapshot"
        );
    }

    {
        let staged = Connection::open(&staging).expect("open staging");
        db::integrity_check(&staged).expect("staging integrity");
        let note: String = staged
            .query_row("SELECT note FROM probe WHERE id = 1", [], |row| row.get(0))
            .expect("committed row must appear in staging");
        assert_eq!(note, "committed-in-wal");
        staged
            .execute(
                "INSERT INTO probe (id, note) VALUES (2, 'staging-only-wal')",
                [],
            )
            .expect("mutate staging");
    }
    assert_eq!(
        source_hash_before,
        sha256_hex(&source),
        "mutating staging must not change source main file"
    );

    drop(writer);
    remove_tree(&dir);
}
