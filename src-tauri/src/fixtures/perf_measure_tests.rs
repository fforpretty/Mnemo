//! Large-project performance measurement matrix (Phase 6.5-B2-B).
//!
//! Latency numbers are recorded only — they never fail the test.
//! Correctness assertions (counts, integrity, truncation) still apply.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use rusqlite::Connection;

use crate::commands::backup::backup_database_inner;
use crate::commands::db_lock::lock_db;
use crate::db::Db;
use crate::error::AppError;
use crate::fixtures::perf_measure::{
    assert_temp_path, clone_fixture_db, emit_note, emit_perf, foreign_key_check_clean,
    integrity_and_fk, measure_samples, measure_samples_with_last, ms, open_db, perf_temp_dir,
    profile_label, remove_sqlite_tree, remove_tree, reopen_connection, resolve_chapter_anchors,
    resolve_entry_id, ChapterAnchors, TimingStats, SAMPLE_COUNT,
};
use crate::fixtures::{generate_fixture, FixtureProfile, FixtureReport, GeneratedFixture};
use crate::models::{MoveDirection, SaveChapterContentInput};
use crate::services::{
    backup_service, chapter_service, knowledge_entry_service, relationship_service,
    restore_candidate_service, restore_service, search_service, tag_service,
};

struct PerfHarness {
    fixture: GeneratedFixture,
    connection: Connection,
    anchors: ChapterAnchors,
    entry_id: String,
    work_dir: PathBuf,
    profile: FixtureProfile,
}

impl PerfHarness {
    fn setup(profile: FixtureProfile) -> Self {
        emit_note(
            "cold/hot: OS page cache is not flushed; cold = first open/call after generate, not guaranteed disk-cold.",
        );
        let fixture = generate_fixture(profile).expect("generate fixture");
        assert_temp_path(&fixture.path);
        let work_dir = perf_temp_dir(&format!("{}-work", profile.as_str()));

        let open_started = Instant::now();
        let connection = reopen_connection(&fixture.path).expect("open fixture");
        emit_note(&format!(
            "fixture_open_ms={:.3} (excluded from business samples)",
            ms(open_started.elapsed())
        ));

        let anchors =
            resolve_chapter_anchors(&connection, &fixture.report.project_id).expect("anchors");
        let entry_id = resolve_entry_id(&connection, &fixture.report.project_id).expect("entry id");
        assert!(anchors.short_chars < anchors.long_chars);

        Self {
            fixture,
            connection,
            anchors,
            entry_id,
            work_dir,
            profile,
        }
    }

    fn report(&self) -> &FixtureReport {
        &self.fixture.report
    }

    fn profile_name(&self) -> &'static str {
        profile_label(self.profile)
    }
}

impl Drop for PerfHarness {
    fn drop(&mut self) {
        remove_tree(&self.work_dir);
    }
}

fn run_core_matrix(harness: &PerfHarness) {
    let profile = harness.profile_name();
    let project_id = &harness.report().project_id;
    let conn = &harness.connection;

    // Cold list (single sample), then hot repeats.
    {
        let started = Instant::now();
        let chapters = chapter_service::list_chapters(conn, project_id).expect("cold list");
        assert_eq!(chapters.len() as u32, harness.report().chapter_count);
        emit_perf(
            profile,
            "list_chapters_cold",
            &TimingStats::from_samples(vec![started.elapsed()]),
            harness.report(),
            &[("hit_count", chapters.len().to_string())],
        );
    }
    {
        let (stats, chapters) = measure_samples_with_last(SAMPLE_COUNT, || {
            chapter_service::list_chapters(conn, project_id)
        });
        assert_eq!(chapters.len() as u32, harness.report().chapter_count);
        emit_perf(
            profile,
            "list_chapters_hot",
            &stats,
            harness.report(),
            &[("hit_count", chapters.len().to_string())],
        );
    }

    {
        let (stats, chapter) = measure_samples_with_last(SAMPLE_COUNT, || {
            chapter_service::get_chapter(conn, &harness.anchors.short_id)
        });
        assert_eq!(chapter.content.chars().count(), harness.anchors.short_chars);
        emit_perf(
            profile,
            "get_chapter_short_hot",
            &stats,
            harness.report(),
            &[("content_chars", harness.anchors.short_chars.to_string())],
        );
    }
    {
        let (stats, chapter) = measure_samples_with_last(SAMPLE_COUNT, || {
            chapter_service::get_chapter(conn, &harness.anchors.long_id)
        });
        assert_eq!(chapter.content.chars().count(), harness.anchors.long_chars);
        emit_perf(
            profile,
            "get_chapter_long_hot",
            &stats,
            harness.report(),
            &[("content_chars", harness.anchors.long_chars.to_string())],
        );
    }

    // Identical content each save — stable workload.
    {
        let original = chapter_service::get_chapter(conn, &harness.anchors.short_id)
            .expect("load for save")
            .content;
        let stats = measure_samples(SAMPLE_COUNT, || {
            chapter_service::save_chapter_content(
                conn,
                SaveChapterContentInput {
                    id: harness.anchors.short_id.clone(),
                    content: original.clone(),
                },
            )
            .map(|_| ())
        });
        let after = chapter_service::get_chapter(conn, &harness.anchors.short_id).expect("verify");
        assert_eq!(after.content, original);
        emit_perf(
            profile,
            "save_chapter_content_hot",
            &stats,
            harness.report(),
            &[],
        );
    }

    // move_chapter alone: Up+Down restores order (list_sibling_sort_rows, no content).
    {
        let stats = measure_samples(SAMPLE_COUNT, || {
            chapter_service::move_chapter(conn, &harness.anchors.move_id, MoveDirection::Up)?;
            chapter_service::move_chapter(conn, &harness.anchors.move_id, MoveDirection::Down)?;
            Ok::<(), AppError>(())
        });
        emit_perf(
            profile,
            "move_chapter_up_down_pair_hot",
            &stats,
            harness.report(),
            &[("note", "uses_list_sibling_sort_rows_no_content".to_string())],
        );
    }

    {
        let (stats, entries) = measure_samples_with_last(SAMPLE_COUNT, || {
            knowledge_entry_service::list_knowledge_entries(conn, project_id, None, None)
        });
        assert_eq!(entries.len() as u32, harness.report().knowledge_entry_count);
        emit_perf(
            profile,
            "knowledge_list_hot",
            &stats,
            harness.report(),
            &[("hit_count", entries.len().to_string())],
        );
    }
    {
        let (stats, (entry, tags, entry_rels, chapter_rels)) =
            measure_samples_with_last(SAMPLE_COUNT, || {
                let entry = knowledge_entry_service::get_knowledge_entry(conn, &harness.entry_id)?;
                let tags = tag_service::list_entry_tags(conn, &harness.entry_id)?;
                let entry_rels =
                    relationship_service::list_entry_relationships(conn, &harness.entry_id)?;
                let chapter_rels = relationship_service::list_entry_chapter_relationships(
                    conn,
                    &harness.entry_id,
                )?;
                Ok::<_, AppError>((entry, tags, entry_rels, chapter_rels))
            });
        assert_eq!(entry.id, harness.entry_id);
        emit_perf(
            profile,
            "knowledge_detail_bundle_hot",
            &stats,
            harness.report(),
            &[
                ("tag_count", tags.len().to_string()),
                ("entry_rel_count", entry_rels.len().to_string()),
                ("chapter_rel_count", chapter_rels.len().to_string()),
            ],
        );
    }

    measure_search(harness, "search_no_hit", "ZZ_NO_HIT_OPALUS_9f3a", |n| {
        assert_eq!(n, 0);
    });
    measure_search(harness, "search_few_hit", "SEARCH_HIT_CHAPTER_0001", |n| {
        assert!((1..=100).contains(&n), "few hit count {n}")
    });
    measure_search(harness, "search_many_hit", "SEARCH_HIT", |n| {
        assert_eq!(n, 100, "many-hit must truncate to 100, got {n}");
        emit_note(
            "search_many_hit: 100 after Rust truncate; SQL still scans LIKE matches before cap.",
        );
    });
    measure_search(harness, "search_short_keyword", "Fixture", |n| {
        assert!(n <= 100);
    });
    measure_search(
        harness,
        "search_long_keyword",
        "SEARCH_HIT_CHAPTER_0001",
        |n| assert!((1..=100).contains(&n)),
    );

    run_backup_measure(harness);
    integrity_and_fk(conn).expect("integrity after matrix");
}

fn measure_search(harness: &PerfHarness, scenario: &str, query: &str, assert_hits: impl Fn(usize)) {
    let project_id = &harness.report().project_id;
    let conn = &harness.connection;
    let (stats, hits) = measure_samples_with_last(SAMPLE_COUNT, || {
        search_service::search_project(conn, project_id, query, None, None)
    });
    assert_hits(hits.len());
    emit_perf(
        harness.profile_name(),
        scenario,
        &stats,
        harness.report(),
        &[
            ("hit_count", hits.len().to_string()),
            ("query_chars", query.chars().count().to_string()),
        ],
    );
}

fn run_backup_measure(harness: &PerfHarness) {
    let dest_dir = harness.work_dir.join("backup-out");
    fs::create_dir_all(&dest_dir).expect("backup out dir");
    assert_temp_path(&dest_dir);

    let live_copy = dest_dir.join("live-for-backup.sqlite");
    clone_fixture_db(&harness.fixture.path, &live_copy).expect("clone for backup");
    let db = open_db(live_copy).expect("open live for backup");

    let mut totals = Vec::with_capacity(SAMPLE_COUNT);
    let mut output_bytes = 0u64;
    for index in 0..SAMPLE_COUNT {
        let dest = dest_dir.join(format!("backup-{index}.sqlite"));
        remove_sqlite_tree(&dest);
        let started = Instant::now();
        backup_database_inner(&db, dest.to_str().expect("utf8 dest")).expect("backup");
        totals.push(started.elapsed());
        output_bytes = fs::metadata(&dest).map(|meta| meta.len()).unwrap_or(0);
        let verify = reopen_connection(&dest).expect("reopen backup");
        integrity_and_fk(&verify).expect("backup integrity");
        drop(verify);
        remove_sqlite_tree(&dest);
    }
    emit_perf(
        harness.profile_name(),
        "backup_total",
        &TimingStats::from_samples(totals),
        harness.report(),
        &[
            ("output_bytes", output_bytes.to_string()),
            (
                "note",
                "total_approx_equals_lock_hold_via_backup_database_inner".to_string(),
            ),
        ],
    );
    {
        let mut state = db.connection.lock().expect("lock");
        *state = None;
    }
}

fn run_restore_measure(harness: &PerfHarness) {
    let restore_dir = harness.work_dir.join("restore");
    fs::create_dir_all(&restore_dir).expect("restore dir");
    assert_temp_path(&restore_dir);

    let candidate = restore_dir.join("candidate.sqlite");
    clone_fixture_db(&harness.fixture.path, &candidate).expect("candidate");

    let mut prepare_samples = Vec::with_capacity(SAMPLE_COUNT);
    for _ in 0..SAMPLE_COUNT {
        let started = Instant::now();
        let prepared =
            restore_candidate_service::prepare_restore_candidate(&candidate, &restore_dir)
                .expect("prepare");
        prepare_samples.push(started.elapsed());
        drop(prepared);
    }
    let prepare_stats = TimingStats::from_samples(prepare_samples);
    emit_perf(
        harness.profile_name(),
        "restore_prepare_s1",
        &prepare_stats,
        harness.report(),
        &[],
    );

    let mut total_samples = Vec::with_capacity(SAMPLE_COUNT);
    let mut exclusive_approx = Vec::with_capacity(SAMPLE_COUNT);
    for index in 0..SAMPLE_COUNT {
        let live_path = restore_dir.join(format!("live-{index}.sqlite"));
        clone_fixture_db(&harness.fixture.path, &live_path).expect("live clone");
        let db = open_db(live_path.clone()).expect("open live");
        assert_temp_path(&db.path);

        let cand = restore_dir.join(format!("cand-{index}.sqlite"));
        clone_fixture_db(&harness.fixture.path, &cand).expect("cand");

        let started = Instant::now();
        let report = restore_service::restore_database(&db, &cand).expect("restore");
        let total = started.elapsed();
        total_samples.push(total);
        exclusive_approx.push(total.saturating_sub(prepare_stats.median));

        assert!(report.known_migration_count > 0);
        {
            let guard = lock_db(&db).expect("lock after restore");
            integrity_and_fk(&guard).expect("post-restore integrity");
            let chapters = chapter_service::list_chapters(&guard, &harness.report().project_id)
                .expect("chapters after restore");
            assert_eq!(chapters.len() as u32, harness.report().chapter_count);
            foreign_key_check_clean(&guard).expect("fk");
        }

        {
            let mut state = db.connection.lock().expect("lock");
            *state = None;
        }
        remove_sqlite_tree(&live_path);
        remove_sqlite_tree(&cand);
        sweep_restore_sidecars(&restore_dir);
    }

    emit_perf(
        harness.profile_name(),
        "restore_total",
        &TimingStats::from_samples(total_samples),
        harness.report(),
        &[],
    );
    emit_perf(
        harness.profile_name(),
        "restore_exclusive_approx",
        &TimingStats::from_samples(exclusive_approx),
        harness.report(),
        &[(
            "note",
            "approx_total_minus_standalone_prepare_median;_prepare_re_runs_inside_restore"
                .to_string(),
        )],
    );
    emit_note(
        "restore exclusive phase is not separately instrumented; exclusive_approx = total - standalone prepare median.",
    );
}

fn sweep_restore_sidecars(dir: &Path) {
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.contains(".opalus-restore")
                || name.contains(".opalus-backup")
                || name.contains("staging")
                || name.ends_with("-wal")
                || name.ends_with("-shm")
            {
                let path = entry.path();
                if path.is_dir() {
                    let _ = fs::remove_dir_all(&path);
                } else {
                    remove_sqlite_tree(&path);
                    let _ = fs::remove_file(&path);
                }
            }
        }
    }
}

/// Backup holds lock first (command shape); Search measures lock_wait then operation.
fn run_contention_backup_vs_search(harness: &PerfHarness) {
    let work = harness.work_dir.join("contend-backup");
    fs::create_dir_all(&work).expect("contend dir");

    let live = work.join("live.sqlite");
    clone_fixture_db(&harness.fixture.path, &live).expect("clone");
    let db = Arc::new(open_db(live).expect("db"));
    let project_id = harness.report().project_id.clone();
    let dest = work.join("out.sqlite");
    remove_sqlite_tree(&dest);

    let (held_tx, held_rx) = mpsc::sync_channel::<()>(0);
    let (backup_tx, backup_rx) = mpsc::sync_channel::<Duration>(1);
    let (search_tx, search_rx) = mpsc::sync_channel::<(Duration, Duration)>(1);
    let ok = Arc::new(AtomicBool::new(true));

    let db_a = Arc::clone(&db);
    let dest_a = dest.clone();
    let ok_a = Arc::clone(&ok);
    let backup_thread = thread::spawn(move || {
        let result = (|| -> Result<(), AppError> {
            let connection = lock_db(&db_a)?;
            held_tx
                .send(())
                .map_err(|error| AppError::Database(format!("held signal: {error}")))?;
            let started = Instant::now();
            backup_service::backup_database(&connection, &dest_a)?;
            backup_tx
                .send(started.elapsed())
                .map_err(|error| AppError::Database(format!("backup timing: {error}")))?;
            Ok(())
        })();
        if result.is_err() {
            ok_a.store(false, Ordering::SeqCst);
        }
    });

    let db_b = Arc::clone(&db);
    let ok_b = Arc::clone(&ok);
    let search_thread = thread::spawn(move || {
        let result = (|| -> Result<(), AppError> {
            held_rx
                .recv()
                .map_err(|error| AppError::Database(format!("held recv: {error}")))?;
            let wait_started = Instant::now();
            let connection = lock_db(&db_b)?;
            let lock_wait = wait_started.elapsed();
            let op_started = Instant::now();
            let hits = search_service::search_project(
                &connection,
                &project_id,
                "SEARCH_HIT_CHAPTER_0001",
                None,
                None,
            )?;
            assert!(!hits.is_empty());
            search_tx
                .send((lock_wait, op_started.elapsed()))
                .map_err(|error| AppError::Database(format!("search timing: {error}")))?;
            Ok(())
        })();
        if result.is_err() {
            ok_b.store(false, Ordering::SeqCst);
        }
    });

    backup_thread.join().expect("backup join");
    search_thread.join().expect("search join");
    assert!(
        ok.load(Ordering::SeqCst),
        "backup vs search contention failed"
    );

    let backup_total = backup_rx.recv().expect("backup ms");
    let (lock_wait, operation) = search_rx.recv().expect("search ms");
    let output_bytes = fs::metadata(&dest).map(|meta| meta.len()).unwrap_or(0);

    emit_perf(
        harness.profile_name(),
        "contend_backup_vs_search",
        &TimingStats::from_samples(vec![backup_total]),
        harness.report(),
        &[
            ("lock_wait_ms", format!("{:.3}", ms(lock_wait))),
            ("operation_ms", format!("{:.3}", ms(operation))),
            ("total_ms", format!("{:.3}", ms(lock_wait + operation))),
            ("backup_total_ms", format!("{:.3}", ms(backup_total))),
            ("output_bytes", output_bytes.to_string()),
            ("note", "not_ui_autosave;_mutex_queue_only".to_string()),
        ],
    );

    remove_sqlite_tree(&dest);
    {
        let mut state = db.connection.lock().expect("lock");
        *state = None;
    }
}

/// Controlled order: first acquirer signals before releasing; waiter times lock_wait.
fn run_contention_search_vs_save(harness: &PerfHarness) {
    let work = harness.work_dir.join("contend-save");
    fs::create_dir_all(&work).expect("dir");
    let live = work.join("live.sqlite");
    clone_fixture_db(&harness.fixture.path, &live).expect("clone");
    let db = Arc::new(open_db(live).expect("db"));
    let project_id = harness.report().project_id.clone();
    let chapter_id = harness.anchors.short_id.clone();

    let original = {
        let connection = lock_db(&db).expect("load");
        chapter_service::get_chapter(&connection, &chapter_id)
            .expect("chapter")
            .content
    };

    let search_first = contend_search_and_save(&db, &project_id, &chapter_id, &original, true);
    emit_perf(
        harness.profile_name(),
        "contend_search_first_vs_save",
        &TimingStats::from_samples(vec![search_first.search_op]),
        harness.report(),
        &[
            (
                "search_lock_wait_ms",
                format!("{:.3}", ms(search_first.search_wait)),
            ),
            (
                "search_operation_ms",
                format!("{:.3}", ms(search_first.search_op)),
            ),
            (
                "save_lock_wait_ms",
                format!("{:.3}", ms(search_first.save_wait)),
            ),
            (
                "save_operation_ms",
                format!("{:.3}", ms(search_first.save_op)),
            ),
            ("note", "not_ui_autosave;_search_acquired_first".to_string()),
        ],
    );

    let save_first = contend_search_and_save(&db, &project_id, &chapter_id, &original, false);
    emit_perf(
        harness.profile_name(),
        "contend_save_first_vs_search",
        &TimingStats::from_samples(vec![save_first.save_op]),
        harness.report(),
        &[
            (
                "search_lock_wait_ms",
                format!("{:.3}", ms(save_first.search_wait)),
            ),
            (
                "search_operation_ms",
                format!("{:.3}", ms(save_first.search_op)),
            ),
            (
                "save_lock_wait_ms",
                format!("{:.3}", ms(save_first.save_wait)),
            ),
            (
                "save_operation_ms",
                format!("{:.3}", ms(save_first.save_op)),
            ),
            ("note", "not_ui_autosave;_save_acquired_first".to_string()),
        ],
    );

    {
        let connection = lock_db(&db).expect("verify");
        let after = chapter_service::get_chapter(&connection, &chapter_id).expect("after");
        assert_eq!(after.content, original);
    }
    {
        let mut state = db.connection.lock().expect("lock");
        *state = None;
    }
}

struct ContendTimings {
    search_wait: Duration,
    search_op: Duration,
    save_wait: Duration,
    save_op: Duration,
}

fn contend_search_and_save(
    db: &Arc<Db>,
    project_id: &str,
    chapter_id: &str,
    content: &str,
    search_first: bool,
) -> ContendTimings {
    let (held_tx, held_rx) = mpsc::sync_channel::<()>(0);
    let (search_tx, search_rx) = mpsc::sync_channel::<(Duration, Duration)>(1);
    let (save_tx, save_rx) = mpsc::sync_channel::<(Duration, Duration)>(1);
    let ok = Arc::new(AtomicBool::new(true));

    if search_first {
        let db_s = Arc::clone(db);
        let pid = project_id.to_string();
        let ok_s = Arc::clone(&ok);
        let search = thread::spawn(move || {
            let result = (|| -> Result<(), AppError> {
                let connection = lock_db(&db_s)?;
                held_tx
                    .send(())
                    .map_err(|error| AppError::Database(format!("held: {error}")))?;
                let op_at = Instant::now();
                let hits = search_service::search_project(
                    &connection,
                    &pid,
                    "SEARCH_HIT_CHAPTER_0001",
                    None,
                    None,
                )?;
                assert!(!hits.is_empty());
                let op = op_at.elapsed();
                // Hold after timing so the waiter observes a non-trivial lock_wait.
                thread::sleep(Duration::from_millis(25));
                search_tx
                    .send((Duration::ZERO, op))
                    .map_err(|error| AppError::Database(format!("search tx: {error}")))?;
                Ok(())
            })();
            if result.is_err() {
                ok_s.store(false, Ordering::SeqCst);
            }
        });

        let db_w = Arc::clone(db);
        let cid = chapter_id.to_string();
        let body = content.to_string();
        let ok_w = Arc::clone(&ok);
        let save = thread::spawn(move || {
            let result = (|| -> Result<(), AppError> {
                held_rx
                    .recv()
                    .map_err(|error| AppError::Database(format!("held recv: {error}")))?;
                let wait_at = Instant::now();
                let connection = lock_db(&db_w)?;
                let wait = wait_at.elapsed();
                let op_at = Instant::now();
                chapter_service::save_chapter_content(
                    &connection,
                    SaveChapterContentInput {
                        id: cid,
                        content: body,
                    },
                )?;
                save_tx
                    .send((wait, op_at.elapsed()))
                    .map_err(|error| AppError::Database(format!("save tx: {error}")))?;
                Ok(())
            })();
            if result.is_err() {
                ok_w.store(false, Ordering::SeqCst);
            }
        });

        search.join().expect("search join");
        save.join().expect("save join");
    } else {
        let db_w = Arc::clone(db);
        let cid = chapter_id.to_string();
        let body = content.to_string();
        let ok_w = Arc::clone(&ok);
        let save = thread::spawn(move || {
            let result = (|| -> Result<(), AppError> {
                let connection = lock_db(&db_w)?;
                held_tx
                    .send(())
                    .map_err(|error| AppError::Database(format!("held: {error}")))?;
                let op_at = Instant::now();
                chapter_service::save_chapter_content(
                    &connection,
                    SaveChapterContentInput {
                        id: cid,
                        content: body,
                    },
                )?;
                let op = op_at.elapsed();
                thread::sleep(Duration::from_millis(25));
                save_tx
                    .send((Duration::ZERO, op))
                    .map_err(|error| AppError::Database(format!("save tx: {error}")))?;
                Ok(())
            })();
            if result.is_err() {
                ok_w.store(false, Ordering::SeqCst);
            }
        });

        let db_s = Arc::clone(db);
        let pid = project_id.to_string();
        let ok_s = Arc::clone(&ok);
        let search = thread::spawn(move || {
            let result = (|| -> Result<(), AppError> {
                held_rx
                    .recv()
                    .map_err(|error| AppError::Database(format!("held recv: {error}")))?;
                let wait_at = Instant::now();
                let connection = lock_db(&db_s)?;
                let wait = wait_at.elapsed();
                let op_at = Instant::now();
                let hits = search_service::search_project(
                    &connection,
                    &pid,
                    "SEARCH_HIT_CHAPTER_0001",
                    None,
                    None,
                )?;
                assert!(!hits.is_empty());
                search_tx
                    .send((wait, op_at.elapsed()))
                    .map_err(|error| AppError::Database(format!("search tx: {error}")))?;
                Ok(())
            })();
            if result.is_err() {
                ok_s.store(false, Ordering::SeqCst);
            }
        });

        save.join().expect("save join");
        search.join().expect("search join");
    }

    assert!(
        ok.load(Ordering::SeqCst),
        "search vs save contention failed"
    );
    let (search_wait, search_op) = search_rx.recv().expect("search timings");
    let (save_wait, save_op) = save_rx.recv().expect("save timings");
    ContendTimings {
        search_wait,
        search_op,
        save_wait,
        save_op,
    }
}

fn run_full_suite(profile: FixtureProfile) {
    let harness = PerfHarness::setup(profile);
    run_core_matrix(&harness);
    run_restore_measure(&harness);
    run_contention_backup_vs_search(&harness);
    run_contention_search_vs_save(&harness);
}

#[test]
fn medium_performance_matrix() {
    run_full_suite(FixtureProfile::Medium);
}

#[test]
#[ignore = "opt-in Large perf; set OPALUS_FIXTURE_LARGE=1 and run with --ignored"]
fn large_performance_matrix() {
    if std::env::var("OPALUS_FIXTURE_LARGE").ok().as_deref() != Some("1") {
        eprintln!("skip: set OPALUS_FIXTURE_LARGE=1 to run");
        return;
    }
    run_full_suite(FixtureProfile::Large);
}
