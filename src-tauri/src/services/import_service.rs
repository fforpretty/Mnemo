//! Chapter import: stage → preview plan → apply via chapter_service.

use std::fs;
use std::path::Path;

use rusqlite::Connection;

use crate::error::AppError;
use crate::models::{
    CreateChapterInput, ImportApplyResult, ImportChapterPlanItem, ImportPreviewPlan,
    ImportSourceKind, ImportSplitMode, SaveChapterContentInput, StagedImportView,
    IMPORT_PREVIEW_CHARS,
};
use crate::repositories::volume_repository;
use crate::services::{
    chapter_service, import_parse, import_staging::ImportStagingStore, project_guard,
};
use crate::services::import_staging::StagedImport;

pub fn stage_from_path(
    store: &ImportStagingStore,
    path: &str,
) -> Result<StagedImportView, AppError> {
    let path = Path::new(path);
    if !path.is_file() {
        return Err(AppError::Validation(
            "import path is not a readable file".to_string(),
        ));
    }
    let format = import_parse::detect_format(path)?;
    let bytes = fs::read(path).map_err(|e| {
        AppError::Io(format!("could not read import file: {e}"))
    })?;
    let content = import_parse::parse_bytes(format, &bytes)?;
    let label = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("import")
        .to_string();
    let staged = store.insert(ImportSourceKind::File, label, format.to_string(), content)?;
    Ok(to_view(&staged))
}

pub fn stage_from_text(
    store: &ImportStagingStore,
    text: &str,
    source_label: Option<String>,
    format_hint: Option<String>,
) -> Result<StagedImportView, AppError> {
    let content = import_parse::parse_paste_text(text)?;
    let format = format_hint
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("txt")
        .to_ascii_lowercase();
    if format != "txt" && format != "md" {
        return Err(AppError::Validation(
            "paste import format must be txt or md".to_string(),
        ));
    }
    let label = source_label
        .unwrap_or_else(|| "Pasted text".to_string())
        .trim()
        .chars()
        .take(200)
        .collect::<String>();
    let label = if label.is_empty() {
        "Pasted text".to_string()
    } else {
        label
    };
    let staged = store.insert(ImportSourceKind::Paste, label, format, content)?;
    Ok(to_view(&staged))
}

pub fn preview_plan(
    store: &ImportStagingStore,
    staged_import_id: &str,
    mode: ImportSplitMode,
) -> Result<ImportPreviewPlan, AppError> {
    let staged = store.get(staged_import_id)?;
    let chapters = plan_chapters(&staged, mode, None)?;
    Ok(ImportPreviewPlan {
        staged_import_id: staged.id,
        mode,
        chapters: chapters
            .into_iter()
            .map(|(title, body)| ImportChapterPlanItem {
                title,
                content_chars: body.chars().count(),
                content_preview: truncate_preview(&body),
            })
            .collect(),
    })
}

pub fn apply_import(
    connection: &Connection,
    store: &ImportStagingStore,
    staged_import_id: &str,
    project_id: &str,
    volume_id: &str,
    mode: ImportSplitMode,
    title_overrides: Option<&[String]>,
) -> Result<ImportApplyResult, AppError> {
    project_guard::require_writable_project(connection, project_id)?;
    let volume = volume_repository::get_by_id(connection, volume_id)?
        .ok_or_else(|| AppError::NotFound(format!("volume not found: {volume_id}")))?;
    if volume.project_id != project_id {
        return Err(AppError::Validation(
            "volume does not belong to the given project".to_string(),
        ));
    }

    let staged = store.get(staged_import_id)?;
    let planned = plan_chapters(&staged, mode, title_overrides)?;
    if planned.is_empty() {
        return Err(AppError::Validation(
            "import produced no chapters".to_string(),
        ));
    }

    let mut chapter_ids = Vec::with_capacity(planned.len());
    let mut titles = Vec::with_capacity(planned.len());
    for (title, body) in planned {
        let summary = chapter_service::create_chapter(
            connection,
            CreateChapterInput {
                project_id: project_id.to_string(),
                volume_id: volume_id.to_string(),
                parent_id: None,
                title: title.clone(),
            },
        )?;
        if !body.is_empty() {
            chapter_service::save_chapter_content(
                connection,
                SaveChapterContentInput {
                    id: summary.id.clone(),
                    content: body,
                },
            )?;
        }
        chapter_ids.push(summary.id);
        titles.push(title);
    }

    let _ = store.remove(staged_import_id);
    Ok(ImportApplyResult {
        chapter_ids,
        titles,
    })
}

pub fn discard(store: &ImportStagingStore, staged_import_id: &str) -> Result<(), AppError> {
    store.remove(staged_import_id)
}

pub fn summary_for_agent(
    store: &ImportStagingStore,
    staged_import_id: &str,
    mode: ImportSplitMode,
) -> Result<serde_json::Value, AppError> {
    let staged = store.get(staged_import_id)?;
    let plan = preview_plan(store, staged_import_id, mode)?;
    Ok(serde_json::json!({
        "id": staged.id,
        "source_kind": staged.source_kind,
        "source_label": staged.source_label,
        "format": staged.format,
        "char_count": staged.content.chars().count(),
        "preview": truncate_preview(&staged.content),
        "mode": mode,
        "chapter_count": plan.chapters.len(),
        "chapters": plan.chapters.iter().map(|c| serde_json::json!({
            "title": c.title,
            "content_chars": c.content_chars,
            "content_preview": c.content_preview,
        })).collect::<Vec<_>>(),
    }))
}

fn to_view(staged: &StagedImport) -> StagedImportView {
    StagedImportView {
        id: staged.id.clone(),
        source_kind: staged.source_kind,
        source_label: staged.source_label.clone(),
        format: staged.format.clone(),
        char_count: staged.content.chars().count(),
        preview: truncate_preview(&staged.content),
        created_at_ms: staged.created_at_ms,
    }
}

fn truncate_preview(text: &str) -> String {
    let mut out = String::new();
    for (i, ch) in text.chars().enumerate() {
        if i >= IMPORT_PREVIEW_CHARS {
            out.push('…');
            break;
        }
        out.push(ch);
    }
    out
}

fn plan_chapters(
    staged: &StagedImport,
    mode: ImportSplitMode,
    title_overrides: Option<&[String]>,
) -> Result<Vec<(String, String)>, AppError> {
    let mut chapters = match mode {
        ImportSplitMode::Single => {
            let title = default_title_from_label(&staged.source_label, &staged.format);
            vec![(title, staged.content.clone())]
        }
        ImportSplitMode::SplitMdHeadings => split_md_headings(&staged.content, &staged.source_label),
    };

    if let Some(overrides) = title_overrides {
        if !overrides.is_empty() {
            if overrides.len() != chapters.len() {
                return Err(AppError::Validation(format!(
                    "title_overrides length {} does not match planned chapters {}",
                    overrides.len(),
                    chapters.len()
                )));
            }
            for (i, title) in overrides.iter().enumerate() {
                let cleaned = title.trim();
                if cleaned.is_empty() {
                    return Err(AppError::Validation(
                        "title_overrides entries must be non-empty".to_string(),
                    ));
                }
                chapters[i].0 = cleaned.chars().take(200).collect();
            }
        }
    }

    Ok(chapters)
}

fn default_title_from_label(label: &str, format: &str) -> String {
    let stem = Path::new(label)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(label)
        .trim();
    let title = if stem.is_empty() || stem == "Pasted text" {
        if format == "md" {
            "Imported markdown"
        } else {
            "Imported text"
        }
        .to_string()
    } else {
        stem.to_string()
    };
    title.chars().take(200).collect()
}

/// Split on ATX headings `#` / `##` at line start. Leading prose before first heading
/// becomes its own chapter when non-empty.
fn split_md_headings(content: &str, fallback_label: &str) -> Vec<(String, String)> {
    let mut chapters: Vec<(String, String)> = Vec::new();
    let mut current_title: Option<String> = None;
    let mut current_body = String::new();

    for line in content.lines() {
        if let Some(title) = parse_md_heading(line) {
            flush_chapter(&mut chapters, current_title.take(), &mut current_body);
            current_title = Some(title);
        } else {
            if !current_body.is_empty() {
                current_body.push('\n');
            }
            current_body.push_str(line);
        }
    }
    flush_chapter(&mut chapters, current_title, &mut current_body);

    if chapters.is_empty() {
        let title = default_title_from_label(fallback_label, "md");
        chapters.push((title, content.to_string()));
    }
    chapters
}

fn parse_md_heading(line: &str) -> Option<String> {
    let trimmed = line.trim_end();
    let rest = if let Some(r) = trimmed.strip_prefix("## ") {
        r
    } else if let Some(r) = trimmed.strip_prefix("# ") {
        r
    } else {
        return None;
    };
    let title = rest.trim();
    if title.is_empty() {
        None
    } else {
        Some(title.chars().take(200).collect())
    }
}

fn flush_chapter(
    chapters: &mut Vec<(String, String)>,
    title: Option<String>,
    body: &mut String,
) {
    let body_trim = body.trim().to_string();
    body.clear();
    if title.is_none() && body_trim.is_empty() {
        return;
    }
    let title = title.unwrap_or_else(|| {
        format!("Section {}", chapters.len() + 1)
    });
    chapters.push((title, body_trim));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use crate::models::{CreateProjectInput, CreateVolumeInput, ProjectStatus};
    use crate::services::{project_service, volume_service};
    use crate::services::import_staging::ImportStagingStore;

    fn setup() -> (Connection, ImportStagingStore) {
        (
            db::open_memory_migrated().expect("db"),
            ImportStagingStore::new(),
        )
    }

    #[test]
    fn single_mode_one_chapter() {
        let store = ImportStagingStore::new();
        let view = stage_from_text(&store, "hello world", Some("draft.txt".into()), Some("txt".into()))
            .unwrap();
        let plan = preview_plan(&store, &view.id, ImportSplitMode::Single).unwrap();
        assert_eq!(plan.chapters.len(), 1);
        assert_eq!(plan.chapters[0].title, "draft");
        assert_eq!(plan.chapters[0].content_chars, "hello world".chars().count());
    }

    #[test]
    fn split_md_headings_makes_multiple() {
        let store = ImportStagingStore::new();
        let md = "# One\nAAA\n\n## Two\nBBB\n";
        let view = stage_from_text(&store, md, Some("story.md".into()), Some("md".into())).unwrap();
        let plan = preview_plan(&store, &view.id, ImportSplitMode::SplitMdHeadings).unwrap();
        assert_eq!(plan.chapters.len(), 2);
        assert_eq!(plan.chapters[0].title, "One");
        assert_eq!(plan.chapters[1].title, "Two");
    }

    #[test]
    fn apply_creates_chapters() {
        let (conn, store) = setup();
        let project = project_service::create_project(
            &conn,
            CreateProjectInput {
                name: "P".into(),
                description: None,
                status: Some(ProjectStatus::Active),
            },
        )
        .unwrap();
        let volume = volume_service::create_volume(
            &conn,
            CreateVolumeInput {
                project_id: project.id.clone(),
                title: "V".into(),
                description: None,
            },
        )
        .unwrap();
        let view = stage_from_text(&store, "body", Some("a.txt".into()), None).unwrap();
        let result = apply_import(
            &conn,
            &store,
            &view.id,
            &project.id,
            &volume.id,
            ImportSplitMode::Single,
            None,
        )
        .unwrap();
        assert_eq!(result.chapter_ids.len(), 1);
        assert!(store.get(&view.id).is_err());
    }
}
