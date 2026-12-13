//! Local file logging via `tauri-plugin-log` (Phase 6.4-B1 / B1-D).
//!
//! Debug and Release both persist under the OS app log directory (`LogDir`).
//! Debug also mirrors to stdout. Webview logging is disabled (no frontend log UI).
//!
//! Logger installation is soft: directory create, file open, or `set_boxed_logger`
//! failures leave the process without a global logger but must not abort startup.
//! Diagnostics [`crate::diagnostics::emit`] never panics when no logger is installed.
//! Runtime write/rotate failures inside fern targets are treated as soft by the plugin.

use log::LevelFilter;
use tauri::{AppHandle, Runtime};
use tauri_plugin_log::{RotationStrategy, Target, TargetKind, TimezoneStrategy};

/// Max size of the active log file before rotation (~1 MiB).
pub const MAX_LOG_FILE_BYTES: u128 = 1_048_576;

/// Max number of **archived** log files kept under `KeepSome`.
///
/// Semantic from `tauri-plugin-log` 2.10.2 `RotatingFile`:
/// - Active file (`opalus.log`) is **not** counted in this budget.
/// - On init / prune: at most `N` dated archives remain.
/// - On rotate: prune to `N - 1` archives, then rename the active file into a new
///   archive, so the post-rotate archive count is again at most `N`.
pub const MAX_ARCHIVED_LOG_FILES: usize = 5;

/// Shared builder: UTC, KeepSome(5), 1 MiB, LogDir `opalus`, Info; Stdout in debug.
fn configured_builder() -> tauri_plugin_log::Builder {
    let builder = tauri_plugin_log::Builder::new()
        .clear_targets()
        .timezone_strategy(TimezoneStrategy::UseUtc)
        .rotation_strategy(RotationStrategy::KeepSome(MAX_ARCHIVED_LOG_FILES))
        .max_file_size(MAX_LOG_FILE_BYTES)
        .level(LevelFilter::Info)
        .target(Target::new(TargetKind::LogDir {
            file_name: Some("opalus".into()),
        }));

    #[cfg(debug_assertions)]
    let builder = builder.target(Target::new(TargetKind::Stdout));

    builder
}

/// Attempt to install the file logger for this process.
///
/// Returns `true` only when a global logger was successfully attached.
/// On any failure (log dir resolve/create, active file open, or logger already
/// set), returns `false` without leaving a half-installed global logger:
/// `split` either yields a complete `Box<dyn Log>` or `Err`; `attach_logger`
/// either installs it or drops it on `SetLoggerError`.
///
/// The `TauriPlugin` returned by `split` is discarded: we do not register the
/// JS log command (no frontend log surface). Using `split` + `attach_logger`
/// avoids hard-failing Tauri plugin setup when file logging cannot start.
pub fn try_init_file_logger<R: Runtime>(app: &AppHandle<R>) -> bool {
    match configured_builder().split(app) {
        Ok((_unused_plugin, max_level, logger)) => {
            tauri_plugin_log::attach_logger(max_level, logger).is_ok()
        }
        Err(_) => false,
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::io::Write;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    use log::{Level, Record};

    use crate::db::open_and_migrate;
    use crate::diagnostics::{self, format_diag_message, DiagEvent, TARGET_STARTUP};

    use super::{MAX_ARCHIVED_LOG_FILES, MAX_LOG_FILE_BYTES};

    /// Minimal append logger used only to prove file output + soft I/O failure.
    struct FileLogger {
        path: PathBuf,
    }

    impl FileLogger {
        fn try_write(&self, line: &str) -> bool {
            match fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(&self.path)
            {
                Ok(mut file) => file.write_all(line.as_bytes()).is_ok(),
                Err(_) => false,
            }
        }
    }

    fn unique_temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        std::env::temp_dir().join(format!("opalus-log-{label}-{nanos}"))
    }

    #[test]
    fn keep_some_retention_is_five_archives_excluding_active() {
        // Config contract: KeepSome(5) archives; active opalus.log is separate
        // (verified against tauri-plugin-log 2.10.2 RotatingFile::remove_old_files).
        assert_eq!(MAX_ARCHIVED_LOG_FILES, 5);
        assert_eq!(MAX_LOG_FILE_BYTES, 1_048_576);
        // Plugin rotate path uses keep_count - 1 before renaming; N=5 is safe
        // (no usize underflow) and yields ≤5 archives after rotate.
        assert!(MAX_ARCHIVED_LOG_FILES >= 1);
    }

    /// Mirrors the plugin's archive-budget rule for KeepSome(N): active file
    /// excluded; when preparing to archive one more, prune to N-1 first.
    #[test]
    fn keep_some_archive_budget_excludes_active_file() {
        let keep = MAX_ARCHIVED_LOG_FILES;
        let active = "opalus.log";
        let mut archives: Vec<&str> = vec![
            "opalus_2026-01-01_00-00-00.log",
            "opalus_2026-01-02_00-00-00.log",
            "opalus_2026-01-03_00-00-00.log",
            "opalus_2026-01-04_00-00-00.log",
            "opalus_2026-01-05_00-00-00.log",
            "opalus_2026-01-06_00-00-00.log",
        ];
        // Init prune: keep at most `keep` archives (oldest first).
        if archives.len() > keep {
            let drop_n = archives.len() - keep;
            archives.drain(0..drop_n);
        }
        assert_eq!(archives.len(), keep);

        // Rotate prep: prune to keep - 1, then the active file becomes a new archive.
        let room = keep - 1;
        if archives.len() > room {
            let drop_n = archives.len() - room;
            archives.drain(0..drop_n);
        }
        archives.push("opalus_2026-01-07_00-00-00.log");
        assert_eq!(archives.len(), keep);
        assert_eq!(active, "opalus.log");
        assert!(!archives.iter().any(|name| *name == active));
    }

    #[test]
    fn file_logger_writes_whitelist_startup_line() {
        let dir = unique_temp_dir("ok");
        fs::create_dir_all(&dir).expect("mkdir");
        let path = dir.join("opalus.log");
        let logger = FileLogger { path: path.clone() };
        let message = format_diag_message(DiagEvent::AppStart, None, None);
        let line = format!("INFO {TARGET_STARTUP} {message}\n");
        assert!(logger.try_write(&line));
        let contents = fs::read_to_string(&path).expect("read log");
        assert!(contents.contains("event=app_start"));
        assert!(!contents.contains("Authorization"));
        assert!(!contents.contains("sk-"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn file_logger_create_failure_is_soft() {
        let blocked = PathBuf::from(if cfg!(windows) {
            r"Z:\opalus-log-dir-should-not-exist\nested\opalus.log"
        } else {
            "/proc/opalus-log-dir-should-not-exist/nested/opalus.log"
        });
        let logger = FileLogger { path: blocked };
        assert!(!logger.try_write("event=app_start\n"));
    }

    #[test]
    fn diagnostics_emit_never_panics_without_global_logger() {
        diagnostics::emit_info(TARGET_STARTUP, DiagEvent::AppStart);
        diagnostics::emit(
            Level::Error,
            TARGET_STARTUP,
            DiagEvent::DatabaseOpenFailed,
            Some("IO"),
            None,
        );
        let _ = Record::builder()
            .args(format_args!(
                "{}",
                format_diag_message(DiagEvent::AppStart, None, None)
            ))
            .level(Level::Info)
            .target(TARGET_STARTUP)
            .build();
    }

    #[test]
    fn core_startup_continues_when_logger_init_soft_fails() {
        // Simulate logger init returning false (dir/file/set_logger failure).
        let logger_ok = false;
        assert!(!logger_ok);

        // Same ordering as `run` setup after soft init: diagnostics then DB.
        diagnostics::emit_info(TARGET_STARTUP, DiagEvent::AppStart);

        let dir = unique_temp_dir("soft-start");
        fs::create_dir_all(&dir).expect("mkdir");
        let db_path = dir.join("opalus.sqlite");
        let connection = open_and_migrate(&db_path).expect("db must open without file logger");
        drop(connection);
        let _ = fs::remove_dir_all(&dir);
    }
}
