//! Performance measurement helpers for large-project fixtures (Phase 6.5-B2-B).
//!
//! Test-only. Does not set pass/fail latency thresholds.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use rusqlite::Connection;

use crate::db::{self, open_and_migrate, Db};
use crate::error::AppError;
use crate::services::backup_service;

use super::{FixtureProfile, FixtureReport};

pub const SAMPLE_COUNT: usize = 5;

#[derive(Debug, Clone)]
pub struct TimingStats {
    pub samples: usize,
    pub min: Duration,
    pub median: Duration,
    pub max: Duration,
    pub p95: Duration,
}

impl TimingStats {
    pub fn from_samples(mut samples: Vec<Duration>) -> Self {
        assert!(!samples.is_empty(), "timing requires at least one sample");
        samples.sort_unstable();
        let n = samples.len();
        let median = if n % 2 == 1 {
            samples[n / 2]
        } else {
            // Lower middle for even n — deterministic, no averaging.
            samples[n / 2 - 1]
        };
        let p95_index = ((n as f64) * 0.95).ceil() as usize;
        let p95 = samples[p95_index.saturating_sub(1).min(n - 1)];
        Self {
            samples: n,
            min: samples[0],
            median,
            max: samples[n - 1],
            p95,
        }
    }
}

/// Run `op` exactly `count` times; returns timing stats. Panics on first error from `op`.
pub fn measure_samples<E: std::fmt::Debug>(
    count: usize,
    mut op: impl FnMut() -> Result<(), E>,
) -> TimingStats {
    let mut samples = Vec::with_capacity(count);
    for _ in 0..count {
        let started = Instant::now();
        op().expect("perf sample op failed");
        samples.push(started.elapsed());
    }
    TimingStats::from_samples(samples)
}

/// Same as [`measure_samples`] but captures a value from the last successful op for assertions.
pub fn measure_samples_with_last<T, E: std::fmt::Debug>(
    count: usize,
    mut op: impl FnMut() -> Result<T, E>,
) -> (TimingStats, T) {
    let mut samples = Vec::with_capacity(count);
    let mut last = None;
    for _ in 0..count {
        let started = Instant::now();
        let value = op().expect("perf sample op failed");
        samples.push(started.elapsed());
        last = Some(value);
    }
    (
        TimingStats::from_samples(samples),
        last.expect("at least one sample"),
    )
}

pub fn ms(duration: Duration) -> f64 {
    duration.as_secs_f64() * 1_000.0
}

pub fn emit_perf(
    profile: &str,
    scenario: &str,
    stats: &TimingStats,
    report: &FixtureReport,
    extras: &[(&str, String)],
) {
    let mut line = format!(
        "PERF profile={profile} scenario={scenario} samples={} min_ms={:.3} median_ms={:.3} max_ms={:.3} p95_ms={:.3} db_bytes={} chapters={} knowledge={} volumes={} os={} arch={}",
        stats.samples,
        ms(stats.min),
        ms(stats.median),
        ms(stats.max),
        ms(stats.p95),
        report.db_file_bytes,
        report.chapter_count,
        report.knowledge_entry_count,
        report.volume_count,
        std::env::consts::OS,
        std::env::consts::ARCH,
    );
    for (key, value) in extras {
        line.push(' ');
        line.push_str(key);
        line.push('=');
        line.push_str(value);
    }
    eprintln!("{line}");
    if let Ok(path) = std::env::var("OPALUS_FIXTURE_REPORT") {
        let _ = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(path)
            .and_then(|mut file| {
                use std::io::Write;
                writeln!(file, "{line}")
            });
    }
}

pub fn emit_note(message: &str) {
    eprintln!("PERF_NOTE {message}");
}

/// Unique temp directory under the system temp root (never app_data).
pub fn perf_temp_dir(label: &str) -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    let dir = std::env::temp_dir().join(format!(
        "opalus-perf-{}-{}-{}",
        label,
        std::process::id(),
        nanos
    ));
    fs::create_dir_all(&dir).expect("create perf temp dir");
    assert_temp_path(&dir);
    dir
}

pub fn assert_temp_path(path: &Path) {
    let text = path.to_string_lossy().to_ascii_lowercase();
    assert!(
        !text.contains("com.opalus.app"),
        "perf path must not use production app id: {text}"
    );
    assert!(
        !text.contains("appdata\\roaming") && !text.contains("appdata/roaming"),
        "perf path must not use roaming app data: {text}"
    );
    let temp = std::env::temp_dir().to_string_lossy().to_ascii_lowercase();
    assert!(
        text.contains("opalus-perf") || text.contains("opalus-fixtures") || text.starts_with(&temp),
        "perf path should stay under temp: {text}"
    );
}

pub fn remove_sqlite_tree(path: &Path) {
    let _ = fs::remove_file(path);
    let path_str = path.to_string_lossy();
    let _ = fs::remove_file(format!("{path_str}-wal"));
    let _ = fs::remove_file(format!("{path_str}-shm"));
    let _ = fs::remove_file(format!("{path_str}-journal"));
}

pub fn remove_tree(path: &Path) {
    let _ = fs::remove_dir_all(path);
}

/// Clone a fixture DB into a clean single-file copy via the real backup VACUUM INTO path.
pub fn clone_fixture_db(source: &Path, destination: &Path) -> Result<(), AppError> {
    if let Some(parent) = destination.parent() {
        fs::create_dir_all(parent)?;
    }
    remove_sqlite_tree(destination);
    let connection = Connection::open(source).map_err(AppError::from)?;
    backup_service::backup_database(&connection, destination)?;
    drop(connection);
    Ok(())
}

pub fn open_db(path: PathBuf) -> Result<Db, AppError> {
    assert_temp_path(&path);
    let connection = open_and_migrate(&path)?;
    Ok(Db {
        connection: Mutex::new(Some(connection)),
        path,
    })
}

pub fn reopen_connection(path: &Path) -> Result<Connection, AppError> {
    open_and_migrate(path)
}

#[derive(Debug, Clone)]
pub struct ChapterAnchors {
    pub short_id: String,
    pub long_id: String,
    pub short_chars: usize,
    pub long_chars: usize,
    pub move_id: String,
}

pub fn resolve_chapter_anchors(
    connection: &Connection,
    project_id: &str,
) -> Result<ChapterAnchors, AppError> {
    let short: (String, i64) = connection.query_row(
        "SELECT id, length(content) FROM chapters
         WHERE project_id = ?1
         ORDER BY length(content) ASC, title ASC
         LIMIT 1",
        [project_id],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    let long: (String, i64) = connection.query_row(
        "SELECT id, length(content) FROM chapters
         WHERE project_id = ?1
         ORDER BY length(content) DESC, title ASC
         LIMIT 1",
        [project_id],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    // Prefer a root chapter that has an Up neighbor so move is non-no-op when possible.
    let move_id: String = connection
        .query_row(
            "SELECT id FROM chapters
             WHERE project_id = ?1 AND parent_id IS NULL AND sort_order > 0
             ORDER BY sort_order ASC, title ASC
             LIMIT 1",
            [project_id],
            |row| row.get(0),
        )
        .or_else(|_| {
            connection.query_row(
                "SELECT id FROM chapters WHERE project_id = ?1 ORDER BY title ASC LIMIT 1",
                [project_id],
                |row| row.get(0),
            )
        })?;

    Ok(ChapterAnchors {
        short_id: short.0,
        long_id: long.0,
        short_chars: short.1 as usize,
        long_chars: long.1 as usize,
        move_id,
    })
}

pub fn resolve_entry_id(connection: &Connection, project_id: &str) -> Result<String, AppError> {
    connection
        .query_row(
            "SELECT id FROM knowledge_entries
             WHERE project_id = ?1
             ORDER BY name ASC
             LIMIT 1",
            [project_id],
            |row| row.get(0),
        )
        .map_err(AppError::from)
}

pub fn foreign_key_check_clean(connection: &Connection) -> Result<(), AppError> {
    let mut statement = connection.prepare("PRAGMA foreign_key_check")?;
    let violations: Vec<()> = statement
        .query_map([], |_| Ok(()))?
        .collect::<Result<Vec<_>, _>>()?;
    if !violations.is_empty() {
        return Err(AppError::Database(format!(
            "foreign_key_check found {} violation(s)",
            violations.len()
        )));
    }
    Ok(())
}

pub fn integrity_and_fk(connection: &Connection) -> Result<(), AppError> {
    db::integrity_check(connection)?;
    foreign_key_check_clean(connection)?;
    Ok(())
}

pub fn profile_label(profile: FixtureProfile) -> &'static str {
    match profile {
        FixtureProfile::Medium => "Medium",
        FixtureProfile::Large => "Large",
        FixtureProfile::Extreme => "Extreme",
    }
}
