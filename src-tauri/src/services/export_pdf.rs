//! Export writing project / chapter bodies to a local PDF file.

use std::fs::File;
use std::io::BufWriter;
use std::path::{Path, PathBuf};

use printpdf::{BuiltinFont, Mm, PdfDocument, PdfDocumentReference};
use rusqlite::Connection;

use crate::error::AppError;
use crate::services::{chapter_service, project_guard, project_service, volume_service};

const PAGE_WIDTH_MM: f32 = 210.0;
const PAGE_HEIGHT_MM: f32 = 297.0;
const MARGIN_MM: f32 = 18.0;
const TITLE_PT: f32 = 16.0;
const HEADING_PT: f32 = 13.0;
const BODY_PT: f32 = 11.0;
const LINE_MM: f32 = 6.0;

#[derive(Debug, Clone)]
struct PdfSection {
    heading: String,
    body: String,
}

pub fn export_project_to_path(
    connection: &Connection,
    project_id: &str,
    destination: &str,
) -> Result<(), AppError> {
    project_guard::require_existing_project(connection, project_id)?;
    let project = project_service::get_project(connection, project_id)?;
    let volumes = volume_service::list_volumes(connection, project_id)?;
    let chapters = chapter_service::list_chapters(connection, project_id)?;

    let mut sections = Vec::new();
    for volume in &volumes {
        let mut volume_chapters: Vec<_> = chapters
            .iter()
            .filter(|c| c.volume_id == volume.id)
            .collect();
        volume_chapters.sort_by_key(|c| c.sort_order);
        for chapter in volume_chapters {
            let full = chapter_service::get_chapter(connection, &chapter.id)?;
            let heading = if volumes.len() > 1 {
                format!("{} · {}", volume.title, chapter.title)
            } else {
                chapter.title.clone()
            };
            sections.push(PdfSection {
                heading,
                body: full.content,
            });
        }
    }

    if sections.is_empty() {
        return Err(AppError::Validation(
            "project has no chapters to export".to_string(),
        ));
    }

    write_pdf(&project.name, &sections, destination)
}

pub fn export_chapter_to_path(
    connection: &Connection,
    chapter_id: &str,
    destination: &str,
) -> Result<(), AppError> {
    let chapter = chapter_service::get_chapter(connection, chapter_id)?;
    project_guard::require_existing_project(connection, &chapter.project_id)?;
    write_pdf(
        &chapter.title,
        &[PdfSection {
            heading: chapter.title.clone(),
            body: chapter.content,
        }],
        destination,
    )
}

fn write_pdf(doc_title: &str, sections: &[PdfSection], destination: &str) -> Result<(), AppError> {
    let path = PathBuf::from(destination);
    validate_destination(&path)?;

    let (doc, page_id, layer_id) = PdfDocument::new(
        sanitize_pdf_title(doc_title),
        Mm(PAGE_WIDTH_MM),
        Mm(PAGE_HEIGHT_MM),
        "Layer 1",
    );
    let font = add_body_font(&doc)?;

    let mut page = page_id;
    let mut layer = layer_id;
    let mut cursor_y = PAGE_HEIGHT_MM - MARGIN_MM;

    for line in wrap_line(doc_title, 28) {
        ensure_space(&doc, &mut page, &mut layer, &mut cursor_y, LINE_MM * 1.4);
        let layer_ref = doc.get_page(page).get_layer(layer);
        layer_ref.use_text(line, TITLE_PT, Mm(MARGIN_MM), Mm(cursor_y), &font);
        cursor_y -= LINE_MM * 1.4;
    }
    cursor_y -= LINE_MM * 0.6;

    for (index, section) in sections.iter().enumerate() {
        if index > 0 {
            cursor_y -= LINE_MM * 0.8;
        }
        for line in wrap_line(&section.heading, 34) {
            ensure_space(&doc, &mut page, &mut layer, &mut cursor_y, LINE_MM * 1.2);
            let layer_ref = doc.get_page(page).get_layer(layer);
            layer_ref.use_text(line, HEADING_PT, Mm(MARGIN_MM), Mm(cursor_y), &font);
            cursor_y -= LINE_MM * 1.2;
        }

        let body = plain_body(&section.body);
        for paragraph in body.split('\n') {
            let lines = if paragraph.trim().is_empty() {
                vec![String::new()]
            } else {
                wrap_line(paragraph, 42)
            };
            for line in lines {
                ensure_space(&doc, &mut page, &mut layer, &mut cursor_y, LINE_MM);
                if !line.is_empty() {
                    let layer_ref = doc.get_page(page).get_layer(layer);
                    layer_ref.use_text(line, BODY_PT, Mm(MARGIN_MM), Mm(cursor_y), &font);
                }
                cursor_y -= LINE_MM;
            }
        }
    }

    let file = File::create(&path).map_err(|e| {
        AppError::Io(format!("could not create PDF file: {e}"))
    })?;
    doc.save(&mut BufWriter::new(file))
        .map_err(|e| AppError::Io(format!("could not write PDF file: {e}")))?;
    Ok(())
}

fn ensure_space(
    doc: &PdfDocumentReference,
    page: &mut printpdf::PdfPageIndex,
    layer: &mut printpdf::PdfLayerIndex,
    cursor_y: &mut f32,
    need_mm: f32,
) {
    if *cursor_y - need_mm >= MARGIN_MM {
        return;
    }
    let (next_page, next_layer) = doc.add_page(Mm(PAGE_WIDTH_MM), Mm(PAGE_HEIGHT_MM), "Layer 1");
    *page = next_page;
    *layer = next_layer;
    *cursor_y = PAGE_HEIGHT_MM - MARGIN_MM;
}

fn add_body_font(
    doc: &PdfDocumentReference,
) -> Result<printpdf::IndirectFontRef, AppError> {
    for candidate in windows_font_candidates() {
        if !candidate.exists() {
            continue;
        }
        let Ok(file) = File::open(&candidate) else {
            continue;
        };
        if let Ok(font) = doc.add_external_font(file) {
            return Ok(font);
        }
    }
    doc.add_builtin_font(BuiltinFont::Helvetica).map_err(|e| {
        AppError::Internal(format!("could not load PDF builtin font: {e}"))
    })
}

fn windows_font_candidates() -> Vec<PathBuf> {
    let windir = std::env::var_os("WINDIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
    let fonts = windir.join("Fonts");
    [
        "msyh.ttf",
        "msyhbd.ttf",
        "simhei.ttf",
        "simfang.ttf",
        "simkai.ttf",
        "arialuni.ttf",
        "NotoSansSC-Regular.otf",
        "arial.ttf",
    ]
    .into_iter()
    .map(|name| fonts.join(name))
    .collect()
}

fn validate_destination(path: &Path) -> Result<(), AppError> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if ext != "pdf" {
        return Err(AppError::Validation(
            "export destination must end with .pdf".to_string(),
        ));
    }
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() && !parent.is_dir() {
            return Err(AppError::Validation(
                "export destination folder does not exist".to_string(),
            ));
        }
    }
    Ok(())
}

fn sanitize_pdf_title(title: &str) -> String {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        "OPALUS Export".to_string()
    } else {
        trimmed.chars().take(120).collect()
    }
}

/// Light Markdown → plain lines for PDF body (keep readable prose).
fn plain_body(content: &str) -> String {
    content
        .lines()
        .map(|line| {
            let mut s = line.trim_end().to_string();
            while s.starts_with('#') {
                s = s.trim_start_matches('#').trim_start().to_string();
            }
            s.replace("**", "")
                .replace("__", "")
                .replace('*', "")
                .replace('_', "")
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn wrap_line(text: &str, max_units: usize) -> Vec<String> {
    if text.is_empty() {
        return vec![String::new()];
    }
    let mut lines = Vec::new();
    let mut current = String::new();
    let mut units = 0usize;
    for ch in text.chars() {
        let w = if ch.is_ascii() { 1 } else { 2 };
        if units + w > max_units && !current.is_empty() {
            lines.push(current);
            current = String::new();
            units = 0;
        }
        current.push(ch);
        units += w;
    }
    if !current.is_empty() || lines.is_empty() {
        lines.push(current);
    }
    lines
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_memory_migrated;
    use crate::models::{
        CreateChapterInput, CreateProjectInput, CreateVolumeInput, ProjectStatus,
        SaveChapterContentInput,
    };
    use uuid::Uuid;

    #[test]
    fn wrap_mixed_width() {
        let lines = wrap_line("ab你好cd", 4);
        assert!(lines.len() >= 2);
    }

    #[test]
    fn export_project_writes_pdf() {
        let conn = open_memory_migrated().unwrap();
        let project = project_service::create_project(
            &conn,
            CreateProjectInput {
                name: "PDF Demo".into(),
                description: None,
                status: Some(ProjectStatus::Active),
            },
        )
        .unwrap();
        let volume = volume_service::create_volume(
            &conn,
            CreateVolumeInput {
                project_id: project.id.clone(),
                title: "卷一".into(),
                description: None,
            },
        )
        .unwrap();
        let chapter = chapter_service::create_chapter(
            &conn,
            CreateChapterInput {
                project_id: project.id.clone(),
                volume_id: volume.id,
                parent_id: None,
                title: "开篇".into(),
            },
        )
        .unwrap();
        chapter_service::save_chapter_content(
            &conn,
            SaveChapterContentInput {
                id: chapter.id,
                content: "第一行。\n第二行。".into(),
            },
        )
        .unwrap();

        let path = std::env::temp_dir().join(format!("opalus-export-{}.pdf", Uuid::new_v4()));
        export_project_to_path(&conn, &project.id, path.to_str().unwrap()).unwrap();
        let bytes = std::fs::read(&path).unwrap();
        let _ = std::fs::remove_file(&path);
        assert!(bytes.starts_with(b"%PDF"));
        assert!(bytes.len() > 200);
    }
}
