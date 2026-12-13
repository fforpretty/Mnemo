//! Deterministic large-project fixture generator for capacity measurement.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection, Transaction};

use crate::db::{self, open_and_migrate};
use crate::error::AppError;
use crate::models::{
    BUILTIN_CHARACTER_ID, BUILTIN_EVENT_ID, BUILTIN_LOCATION_ID, BUILTIN_OBJECT_ID,
    BUILTIN_ORGANIZATION_ID, BUILTIN_WORLD_RULE_ID,
};
use crate::repositories::{
    chapter_repository, knowledge_entry_repository, project_repository, volume_repository,
};
use crate::services::search_service;

/// Fixed seed documented in reports; content algorithms are pure functions of
/// `(seed, entity_index)` so repeats are bit-stable for the same profile.
pub const FIXED_SEED: u64 = 0x4F_50_41_4C_55_53_36_35; // "OPALUS65"

const TIMESTAMP: &str = "2026-06-15T12:00:00Z";

const CUSTOM_TYPE_SCHEMA: &str = r#"{"fields":[{"key":"codename","label":"Codename","type":"text"},{"key":"notes","label":"Notes","type":"textarea"},{"key":"rank","label":"Rank","type":"number"},{"key":"active","label":"Active","type":"boolean"}]}"#;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FixtureProfile {
    /// ~200 chapters / ~300 knowledge — default automated correctness.
    Medium,
    /// ~1.5k chapters with long bodies / ~1k knowledge — opt-in stress.
    Large,
    /// ~5k chapters / ~5k knowledge — opt-in extreme exploration.
    Extreme,
}

impl FixtureProfile {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Medium => "medium",
            Self::Large => "large",
            Self::Extreme => "extreme",
        }
    }

    fn spec(self) -> ProfileSpec {
        match self {
            Self::Medium => ProfileSpec {
                volumes: 4,
                chapters: 200,
                knowledge_entries: 300,
                tags: 24,
                chapter_entry_rels: 120,
                entry_entry_rels: 60,
                short_chars: 2_000,
                medium_chars: 5_000,
                long_chars: 8_000,
                // ~15% short, ~75% medium, ~10% long
                short_every: 7,
                long_every: 10,
            },
            Self::Large => ProfileSpec {
                volumes: 10,
                chapters: 1_500,
                knowledge_entries: 1_000,
                tags: 40,
                chapter_entry_rels: 400,
                entry_entry_rels: 200,
                short_chars: 20_000,
                medium_chars: 30_000,
                long_chars: 50_000,
                short_every: 5,
                long_every: 8,
            },
            Self::Extreme => ProfileSpec {
                volumes: 20,
                chapters: 5_000,
                knowledge_entries: 5_000,
                tags: 80,
                chapter_entry_rels: 1_000,
                entry_entry_rels: 500,
                short_chars: 8_000,
                medium_chars: 25_000,
                long_chars: 80_000,
                short_every: 6,
                long_every: 12,
            },
        }
    }
}

#[derive(Debug, Clone, Copy)]
struct ProfileSpec {
    volumes: u32,
    chapters: u32,
    knowledge_entries: u32,
    tags: u32,
    chapter_entry_rels: u32,
    entry_entry_rels: u32,
    short_chars: usize,
    medium_chars: usize,
    long_chars: usize,
    short_every: u32,
    long_every: u32,
}

#[derive(Debug, Clone)]
#[allow(dead_code)] // consumed by Phase 6.5 measurement harnesses
pub struct FixtureReport {
    pub profile: String,
    pub seed: u64,
    pub project_id: String,
    pub volume_count: u32,
    pub chapter_count: u32,
    pub knowledge_entry_count: u32,
    pub tag_count: u32,
    pub entry_tag_link_count: u32,
    pub relationship_count: u32,
    pub custom_type_id: String,
    pub chapter_char_counts: ChapterLengthStats,
    pub db_path: PathBuf,
    pub db_file_bytes: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ChapterLengthStats {
    pub min_chars: usize,
    pub max_chars: usize,
    pub mean_chars: usize,
}

/// Owned fixture DB; removes SQLite + WAL/SHM on drop unless `keep` is set.
pub struct GeneratedFixture {
    pub path: PathBuf,
    pub report: FixtureReport,
    keep: bool,
}

impl Drop for GeneratedFixture {
    fn drop(&mut self) {
        if self.keep {
            return;
        }
        remove_sqlite_tree(&self.path);
    }
}

/// Generate into a unique temp path. Cleanup on drop unless `OPALUS_FIXTURE_KEEP=1`.
pub fn generate_fixture(profile: FixtureProfile) -> Result<GeneratedFixture, AppError> {
    let keep = std::env::var("OPALUS_FIXTURE_KEEP")
        .map(|value| value == "1" || value.eq_ignore_ascii_case("true"))
        .unwrap_or(false);
    let dir = fixture_temp_dir(profile, keep)?;
    let path = dir.join(format!("opalus-fixture-{}.sqlite", profile.as_str()));
    let report = generate_fixture_at(profile, &path)?;
    Ok(GeneratedFixture { path, report, keep })
}

/// Generate at an explicit path (caller owns cleanup). Uses real migrations.
pub fn generate_fixture_at(
    profile: FixtureProfile,
    path: &Path,
) -> Result<FixtureReport, AppError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    remove_sqlite_tree(path);

    let mut connection = open_and_migrate(path)?;
    let report = {
        let tx = connection
            .transaction()
            .map_err(|error| AppError::Database(error.to_string()))?;
        let report = populate_tx(&tx, profile)?;
        tx.commit()
            .map_err(|error| AppError::Database(error.to_string()))?;
        report
    };

    // Fresh connection path: reopen validates durability of written bytes.
    drop(connection);
    let reopened = open_and_migrate(path)?;
    verify_counts(&reopened, &report)?;
    db::integrity_check(&reopened)?;
    drop(reopened);

    let mut final_report = report;
    final_report.db_path = path.to_path_buf();
    final_report.db_file_bytes = fs::metadata(path).map(|meta| meta.len()).unwrap_or(0);
    Ok(final_report)
}

fn populate_tx(tx: &Transaction<'_>, profile: FixtureProfile) -> Result<FixtureReport, AppError> {
    let spec = profile.spec();
    let project_id = id_for("proj", 1);
    let custom_type_id = id_for("ktyp", 1);

    tx.execute(
        "INSERT INTO projects (id, name, description, status, created_at, updated_at)
         VALUES (?1, ?2, ?3, 'active', ?4, ?4)",
        params![
            project_id,
            format!("Fixture {} Seed {FIXED_SEED}", profile.as_str()),
            format!(
                "Deterministic {} writing-project fixture (seed={FIXED_SEED}).",
                profile.as_str()
            ),
            TIMESTAMP,
        ],
    )?;

    tx.execute(
        "INSERT INTO knowledge_types
         (id, project_id, name, description, is_builtin, schema, created_at)
         VALUES (?1, ?2, 'Fixture Custom Type', 'Custom type for capacity fixtures', 0, ?3, ?4)",
        params![custom_type_id, project_id, CUSTOM_TYPE_SCHEMA, TIMESTAMP],
    )?;

    let mut volume_ids = Vec::with_capacity(spec.volumes as usize);
    for volume_index in 0..spec.volumes {
        let volume_id = id_for("vol", volume_index + 1);
        tx.execute(
            "INSERT INTO volumes
             (id, project_id, title, description, sort_order, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
            params![
                volume_id,
                project_id,
                format!("Volume {:02}", volume_index + 1),
                format!("Fixture volume {}", volume_index + 1),
                volume_index as i64,
                TIMESTAMP,
            ],
        )?;
        volume_ids.push(volume_id);
    }

    let mut chapter_char_total = 0usize;
    let mut chapter_char_min = usize::MAX;
    let mut chapter_char_max = 0usize;
    let mut chapter_ids = Vec::with_capacity(spec.chapters as usize);

    for chapter_index in 0..spec.chapters {
        let chapter_id = id_for("chap", chapter_index + 1);
        let volume_id = &volume_ids[(chapter_index as usize) % volume_ids.len()];
        let target_chars = chapter_target_chars(spec, chapter_index);
        let content = chapter_markdown(chapter_index, target_chars);
        let char_count = content.chars().count();
        chapter_char_total += char_count;
        chapter_char_min = chapter_char_min.min(char_count);
        chapter_char_max = chapter_char_max.max(char_count);

        let sort_order = (chapter_index / spec.volumes) as i64;
        tx.execute(
            "INSERT INTO chapters
             (id, project_id, volume_id, parent_id, title, content, sort_order, status,
              word_count, created_at, updated_at)
             VALUES (?1, ?2, ?3, NULL, ?4, ?5, ?6, 'draft', ?7, ?8, ?8)",
            params![
                chapter_id,
                project_id,
                volume_id,
                format!("Chapter {:04} — Fixture Title", chapter_index + 1),
                content,
                sort_order,
                char_count as i64,
                TIMESTAMP,
            ],
        )?;
        chapter_ids.push(chapter_id);
    }

    let mut tag_ids = Vec::with_capacity(spec.tags as usize);
    for tag_index in 0..spec.tags {
        let tag_id = id_for("tag", tag_index + 1);
        tx.execute(
            "INSERT INTO tags (id, project_id, name, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![
                tag_id,
                project_id,
                format!("fixture-tag-{:02}", tag_index + 1),
                TIMESTAMP,
            ],
        )?;
        tag_ids.push(tag_id);
    }

    let builtin_types = [
        BUILTIN_CHARACTER_ID,
        BUILTIN_LOCATION_ID,
        BUILTIN_EVENT_ID,
        BUILTIN_OBJECT_ID,
        BUILTIN_ORGANIZATION_ID,
        BUILTIN_WORLD_RULE_ID,
        custom_type_id.as_str(),
    ];

    let mut entry_ids = Vec::with_capacity(spec.knowledge_entries as usize);
    let mut entry_tag_links = 0u32;
    for entry_index in 0..spec.knowledge_entries {
        let entry_id = id_for("kent", entry_index + 1);
        let type_id = builtin_types[(entry_index as usize) % builtin_types.len()];
        let custom_fields = if type_id == custom_type_id {
            format!(
                r#"{{"codename":"CODE-{entry_index:04}","notes":"Fixture notes for entry {entry_index}","rank":{rank},"active":{active}}}"#,
                rank = (entry_index % 100) + 1,
                active = if entry_index % 2 == 0 {
                    "true"
                } else {
                    "false"
                },
            )
        } else {
            "{}".to_string()
        };

        let content = knowledge_markdown(entry_index);
        tx.execute(
            "INSERT INTO knowledge_entries
             (id, project_id, type_id, name, summary, content, custom_fields, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)",
            params![
                entry_id,
                project_id,
                type_id,
                format!("Knowledge Entry {:04}", entry_index + 1),
                format!("Summary for SEARCH_HIT_ENTRY_{:04}", entry_index + 1),
                content,
                custom_fields,
                TIMESTAMP,
            ],
        )?;

        // Attach 1–2 tags per entry (deterministic).
        let tag_a = &tag_ids[(entry_index as usize) % tag_ids.len()];
        tx.execute(
            "INSERT INTO knowledge_entry_tags (entry_id, tag_id, project_id, created_at)
             VALUES (?1, ?2, ?3, ?4)",
            params![entry_id, tag_a, project_id, TIMESTAMP],
        )?;
        entry_tag_links += 1;
        if entry_index % 3 == 0 {
            let tag_b = &tag_ids[((entry_index as usize) + 1) % tag_ids.len()];
            if tag_b != tag_a {
                tx.execute(
                    "INSERT INTO knowledge_entry_tags (entry_id, tag_id, project_id, created_at)
                     VALUES (?1, ?2, ?3, ?4)",
                    params![entry_id, tag_b, project_id, TIMESTAMP],
                )?;
                entry_tag_links += 1;
            }
        }
        entry_ids.push(entry_id);
    }

    let mut relationship_count = 0u32;
    for rel_index in 0..spec.chapter_entry_rels {
        let chapter_id = &chapter_ids[(rel_index as usize) % chapter_ids.len()];
        let entry_id = &entry_ids[(rel_index as usize) % entry_ids.len()];
        let rel_id = id_for("relc", rel_index + 1);
        tx.execute(
            "INSERT INTO relationships
             (id, project_id, source_type, source_id, target_type, target_id,
              relationship_type, description, created_at)
             VALUES (?1, ?2, 'chapter', ?3, 'knowledge_entry', ?4, 'mentions', ?5, ?6)",
            params![
                rel_id,
                project_id,
                chapter_id,
                entry_id,
                format!("Chapter mentions entry {rel_index}"),
                TIMESTAMP,
            ],
        )?;
        relationship_count += 1;
    }

    for rel_index in 0..spec.entry_entry_rels {
        let source = (rel_index as usize) % entry_ids.len();
        let target = (source + 1 + (rel_index as usize % 7)) % entry_ids.len();
        if source == target {
            continue;
        }
        let rel_id = id_for("rele", rel_index + 1);
        tx.execute(
            "INSERT INTO relationships
             (id, project_id, source_type, source_id, target_type, target_id,
              relationship_type, description, created_at)
             VALUES (?1, ?2, 'knowledge_entry', ?3, 'knowledge_entry', ?4, 'related_to', ?5, ?6)",
            params![
                rel_id,
                project_id,
                entry_ids[source],
                entry_ids[target],
                format!("Entry related_to {rel_index}"),
                TIMESTAMP,
            ],
        )?;
        relationship_count += 1;
    }

    let mean_chars = if spec.chapters == 0 {
        0
    } else {
        chapter_char_total / spec.chapters as usize
    };

    Ok(FixtureReport {
        profile: profile.as_str().to_string(),
        seed: FIXED_SEED,
        project_id,
        volume_count: spec.volumes,
        chapter_count: spec.chapters,
        knowledge_entry_count: spec.knowledge_entries,
        tag_count: spec.tags,
        entry_tag_link_count: entry_tag_links,
        relationship_count,
        custom_type_id,
        chapter_char_counts: ChapterLengthStats {
            min_chars: if chapter_char_min == usize::MAX {
                0
            } else {
                chapter_char_min
            },
            max_chars: chapter_char_max,
            mean_chars,
        },
        db_path: PathBuf::new(),
        db_file_bytes: 0,
    })
}

fn chapter_target_chars(spec: ProfileSpec, chapter_index: u32) -> usize {
    if chapter_index % spec.long_every == 0 {
        spec.long_chars
    } else if chapter_index % spec.short_every == 0 {
        spec.short_chars
    } else {
        spec.medium_chars
    }
}

fn chapter_markdown(chapter_index: u32, target_chars: usize) -> String {
    let n = chapter_index + 1;
    let mut body = String::with_capacity(target_chars + 512);
    body.push_str(&format!("# Chapter {n:04} — Fixture Title\n\n"));
    body.push_str(&format!(
        "> Epigraph for chapter {n:04}. SEARCH_HIT_CHAPTER_{n:04}\n\n"
    ));
    body.push_str("## Opening\n\n");
    body.push_str(&format!(
        "Deterministic prose for chapter {n:04} (seed={FIXED_SEED}). "
    ));
    body.push_str("Contains mixed Markdown for editor capacity checks.\n\n");
    body.push_str("### Checklist\n\n");
    body.push_str("- Item alpha\n- Item beta\n- Item gamma\n\n");
    body.push_str("```text\nfixture-code-block\nline-two\n```\n\n");
    body.push_str("| Col A | Col B |\n| --- | --- |\n| left | right |\n\n");

    let unit = format!("段落{n:04}：确定性填充文本，用于达到目标长度。Fixture filler. ");
    // Avoid O(n²) chars().count() in the loop — track length via unit char len.
    let unit_chars = unit.chars().count();
    let mut current = body.chars().count();
    while current + unit_chars <= target_chars {
        body.push_str(&unit);
        current += unit_chars;
        if current % 400 < unit_chars && current + 2 <= target_chars {
            body.push_str("\n\n");
            current += 2;
        }
    }
    while current < target_chars {
        body.push('。');
        current += 1;
    }
    // Exact length: truncate if a concurrent newline edge pushed past target.
    if current > target_chars {
        body = body.chars().take(target_chars).collect();
    }
    debug_assert_eq!(body.chars().count(), target_chars);
    body
}

fn knowledge_markdown(entry_index: u32) -> String {
    let n = entry_index + 1;
    format!(
        "# Knowledge Entry {n:04}\n\n\
         SEARCH_HIT_ENTRY_{n:04}\n\n\
         ## Notes\n\n\
         Deterministic knowledge body for fixture entry {n:04} (seed={FIXED_SEED}).\n\n\
         - Trait one\n\
         - Trait two\n\n\
         > Quoted lore fragment.\n"
    )
}

fn id_for(kind: &str, index: u32) -> String {
    // Stable UUID-shaped ids: kind hash in first segment, index in last.
    let kind_code = kind_code(kind);
    format!("f{kind_code:07x}-0000-4000-8000-{index:012}")
}

fn kind_code(kind: &str) -> u32 {
    let mut hash = FIXED_SEED as u32;
    for byte in kind.bytes() {
        hash = hash.wrapping_mul(31).wrapping_add(u32::from(byte));
    }
    hash & 0x0FFF_FFFF
}

fn verify_counts(connection: &Connection, report: &FixtureReport) -> Result<(), AppError> {
    let volumes: i64 = connection.query_row(
        "SELECT COUNT(*) FROM volumes WHERE project_id = ?1",
        [&report.project_id],
        |row| row.get(0),
    )?;
    let chapters: i64 = connection.query_row(
        "SELECT COUNT(*) FROM chapters WHERE project_id = ?1",
        [&report.project_id],
        |row| row.get(0),
    )?;
    let entries: i64 = connection.query_row(
        "SELECT COUNT(*) FROM knowledge_entries WHERE project_id = ?1",
        [&report.project_id],
        |row| row.get(0),
    )?;
    let tags: i64 = connection.query_row(
        "SELECT COUNT(*) FROM tags WHERE project_id = ?1",
        [&report.project_id],
        |row| row.get(0),
    )?;
    let links: i64 = connection.query_row(
        "SELECT COUNT(*) FROM knowledge_entry_tags WHERE project_id = ?1",
        [&report.project_id],
        |row| row.get(0),
    )?;
    let rels: i64 = connection.query_row(
        "SELECT COUNT(*) FROM relationships WHERE project_id = ?1",
        [&report.project_id],
        |row| row.get(0),
    )?;

    assert_eq!(volumes as u32, report.volume_count);
    assert_eq!(chapters as u32, report.chapter_count);
    assert_eq!(entries as u32, report.knowledge_entry_count);
    assert_eq!(tags as u32, report.tag_count);
    assert_eq!(links as u32, report.entry_tag_link_count);
    assert_eq!(rels as u32, report.relationship_count);

    // Foreign keys must still be enforced.
    let fk: i64 = connection.query_row("PRAGMA foreign_keys", [], |row| row.get(0))?;
    assert_eq!(fk, 1);

    let mut fk_stmt = connection
        .prepare("PRAGMA foreign_key_check")
        .map_err(|error| AppError::Database(error.to_string()))?;
    let violations: Vec<()> = fk_stmt
        .query_map([], |_| Ok(()))
        .map_err(|error| AppError::Database(error.to_string()))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| AppError::Database(error.to_string()))?;
    if !violations.is_empty() {
        return Err(AppError::Database(format!(
            "foreign_key_check found {} violation(s)",
            violations.len()
        )));
    }

    Ok(())
}

fn fixture_temp_dir(profile: FixtureProfile, keep: bool) -> Result<PathBuf, AppError> {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    let base = if keep {
        std::env::temp_dir().join("opalus-fixtures-keep")
    } else {
        std::env::temp_dir().join("opalus-fixtures")
    };
    let dir = base.join(format!(
        "{}-{}-{}",
        profile.as_str(),
        std::process::id(),
        nanos
    ));
    fs::create_dir_all(&dir)?;
    Ok(dir)
}

fn remove_sqlite_tree(path: &Path) {
    let _ = fs::remove_file(path);
    let path_str = path.to_string_lossy();
    let _ = fs::remove_file(format!("{path_str}-wal"));
    let _ = fs::remove_file(format!("{path_str}-shm"));
    let _ = fs::remove_file(format!("{path_str}-journal"));
    if let Some(parent) = path.parent() {
        // Only remove our fixture dirs, never arbitrary parents.
        let name = parent
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("");
        if name.starts_with("medium-") || name.starts_with("large-") || name.starts_with("extreme-")
        {
            let _ = fs::remove_dir(parent);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::integrity_check;

    #[test]
    fn medium_fixture_is_deterministic_and_readable() {
        let first = generate_fixture(FixtureProfile::Medium).expect("generate");
        let second_path = first
            .path
            .parent()
            .expect("parent")
            .join("second-medium.sqlite");
        let second = generate_fixture_at(FixtureProfile::Medium, &second_path).expect("second");

        assert_eq!(first.report.seed, FIXED_SEED);
        assert_eq!(first.report.seed, second.seed);
        assert_eq!(first.report.chapter_count, 200);
        assert_eq!(first.report.knowledge_entry_count, 300);
        assert_eq!(first.report.volume_count, 4);
        assert!(first.report.tag_count >= 20);
        assert!(first.report.relationship_count >= 100);
        assert!(first.report.entry_tag_link_count >= 300);

        // Length mix around Medium targets.
        assert!(first.report.chapter_char_counts.min_chars >= 1_900);
        assert!(first.report.chapter_char_counts.max_chars >= 7_500);
        assert!(first.report.chapter_char_counts.mean_chars >= 4_000);
        assert!(first.report.chapter_char_counts.mean_chars <= 6_500);

        // Bit-stable chapter bodies for the same indices.
        let conn_a = Connection::open(&first.path).expect("open a");
        let conn_b = Connection::open(&second_path).expect("open b");
        let content_a: String = conn_a
            .query_row(
                "SELECT content FROM chapters WHERE title LIKE 'Chapter 0001%'",
                [],
                |row| row.get(0),
            )
            .expect("a");
        let content_b: String = conn_b
            .query_row(
                "SELECT content FROM chapters WHERE title LIKE 'Chapter 0001%'",
                [],
                |row| row.get(0),
            )
            .expect("b");
        assert_eq!(content_a, content_b);
        assert!(content_a.contains("SEARCH_HIT_CHAPTER_0001"));
        assert!(content_a.contains("```text"));
        assert!(content_a.contains("| Col A |"));

        // Business queries see the fixture.
        let summaries =
            chapter_repository::list_summaries_by_project(&conn_a, &first.report.project_id)
                .expect("list chapters");
        assert_eq!(summaries.len(), 200);
        let volumes =
            volume_repository::list_by_project(&conn_a, &first.report.project_id).expect("volumes");
        assert_eq!(volumes.len(), 4);
        let entries = knowledge_entry_repository::list_by_project(
            &conn_a,
            &first.report.project_id,
            None,
            None,
        )
        .expect("entries");
        assert_eq!(entries.len(), 300);
        let project = project_repository::get_by_id(&conn_a, &first.report.project_id)
            .expect("project")
            .expect("some");
        assert!(project.name.contains("medium"));

        let hits = search_service::search_project(
            &conn_a,
            &first.report.project_id,
            "SEARCH_HIT_CHAPTER_0001",
            None,
            None,
        )
        .expect("search");
        assert!(
            hits.iter().any(|hit| match hit {
                crate::models::SearchHit::Chapter { title, .. } => {
                    title.contains("Chapter 0001")
                }
                _ => false,
            }),
            "expected chapter search hit, got {hits:?}"
        );

        integrity_check(&conn_a).expect("integrity");
        let report_line = format!(
            "medium fixture report: volumes={} chapters={} entries={} tags={} tag_links={} rels={} chars(min/mean/max)={}/{}/{} db_bytes={}",
            first.report.volume_count,
            first.report.chapter_count,
            first.report.knowledge_entry_count,
            first.report.tag_count,
            first.report.entry_tag_link_count,
            first.report.relationship_count,
            first.report.chapter_char_counts.min_chars,
            first.report.chapter_char_counts.mean_chars,
            first.report.chapter_char_counts.max_chars,
            first.report.db_file_bytes,
        );
        eprintln!("{report_line}");
        if let Ok(path) = std::env::var("OPALUS_FIXTURE_REPORT") {
            let _ = fs::write(path, report_line);
        }
        drop(conn_a);
        drop(conn_b);
        // `first` Drop cleans temp DB; remove explicit second.
        remove_sqlite_tree(&second_path);
    }

    #[test]
    fn medium_fixture_does_not_use_app_data_paths() {
        let fixture = generate_fixture(FixtureProfile::Medium).expect("generate");
        let path = fixture.path.to_string_lossy().to_ascii_lowercase();
        assert!(
            path.contains("opalus-fixtures"),
            "expected temp fixture dir, got {path}"
        );
        assert!(
            !path.contains("com.opalus.app"),
            "must not write under production app id path"
        );
        assert!(
            !path.contains("appdata\\roaming"),
            "must not write under roaming app data"
        );
    }

    #[test]
    fn content_generator_is_pure_for_fixed_inputs() {
        let left = chapter_markdown(3, 5_000);
        let right = chapter_markdown(3, 5_000);
        assert_eq!(left, right);
        assert_eq!(left.chars().count(), 5_000);
        let knowledge = knowledge_markdown(9);
        assert!(knowledge.contains("SEARCH_HIT_ENTRY_0010"));
    }

    #[test]
    #[ignore = "opt-in Large profile; set OPALUS_FIXTURE_LARGE=1 and run with --ignored"]
    fn large_fixture_generates_expected_scale() {
        if std::env::var("OPALUS_FIXTURE_LARGE").ok().as_deref() != Some("1") {
            eprintln!("skip: set OPALUS_FIXTURE_LARGE=1 to run");
            return;
        }
        let fixture = generate_fixture(FixtureProfile::Large).expect("large");
        assert_eq!(fixture.report.chapter_count, 1_500);
        assert_eq!(fixture.report.knowledge_entry_count, 1_000);
        assert_eq!(fixture.report.volume_count, 10);
        assert!(fixture.report.chapter_char_counts.mean_chars >= 20_000);
        assert!(fixture.report.db_file_bytes > 10_000_000);
        let report_line = format!(
            "large fixture report: volumes={} chapters={} entries={} tags={} tag_links={} rels={} chars(min/mean/max)={}/{}/{} db_bytes={}",
            fixture.report.volume_count,
            fixture.report.chapter_count,
            fixture.report.knowledge_entry_count,
            fixture.report.tag_count,
            fixture.report.entry_tag_link_count,
            fixture.report.relationship_count,
            fixture.report.chapter_char_counts.min_chars,
            fixture.report.chapter_char_counts.mean_chars,
            fixture.report.chapter_char_counts.max_chars,
            fixture.report.db_file_bytes,
        );
        eprintln!("{report_line}");
        if let Ok(path) = std::env::var("OPALUS_FIXTURE_REPORT") {
            let _ = fs::write(path, &report_line);
        }
    }

    #[test]
    #[ignore = "opt-in Extreme profile; set OPALUS_FIXTURE_EXTREME=1 and run with --ignored"]
    fn extreme_fixture_generates_expected_scale() {
        if std::env::var("OPALUS_FIXTURE_EXTREME").ok().as_deref() != Some("1") {
            eprintln!("skip: set OPALUS_FIXTURE_EXTREME=1 to run");
            return;
        }
        let fixture = generate_fixture(FixtureProfile::Extreme).expect("extreme");
        assert!(fixture.report.chapter_count >= 5_000);
        assert!(fixture.report.knowledge_entry_count >= 5_000);
        let report_line = format!(
            "extreme fixture report: volumes={} chapters={} entries={} tags={} tag_links={} rels={} chars(min/mean/max)={}/{}/{} db_bytes={}",
            fixture.report.volume_count,
            fixture.report.chapter_count,
            fixture.report.knowledge_entry_count,
            fixture.report.tag_count,
            fixture.report.entry_tag_link_count,
            fixture.report.relationship_count,
            fixture.report.chapter_char_counts.min_chars,
            fixture.report.chapter_char_counts.mean_chars,
            fixture.report.chapter_char_counts.max_chars,
            fixture.report.db_file_bytes,
        );
        eprintln!("{report_line}");
        if let Ok(path) = std::env::var("OPALUS_FIXTURE_REPORT") {
            let _ = fs::write(path, &report_line);
        }
    }
}
