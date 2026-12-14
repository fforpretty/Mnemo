//! Format parsers for chapter import (txt / md / docx / pdf).

use std::io::{Cursor, Read};
use std::path::Path;

use zip::ZipArchive;

use crate::error::AppError;
use crate::models::{IMPORT_MAX_BYTES, IMPORT_MAX_CHARS};

pub fn detect_format(path: &Path) -> Result<&'static str, AppError> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    match ext.as_str() {
        "txt" => Ok("txt"),
        "md" | "markdown" => Ok("md"),
        "docx" => Ok("docx"),
        "pdf" => Ok("pdf"),
        other => Err(AppError::Validation(format!(
            "unsupported import format: .{other} (use .txt, .md, .docx, or .pdf)"
        ))),
    }
}

pub fn parse_bytes(format: &str, bytes: &[u8]) -> Result<String, AppError> {
    if bytes.len() > IMPORT_MAX_BYTES {
        return Err(AppError::Validation(format!(
            "import file exceeds {IMPORT_MAX_BYTES} byte limit"
        )));
    }
    let text = match format {
        "txt" | "md" => decode_utf8(bytes)?,
        "docx" => extract_docx_text(bytes)?,
        "pdf" => extract_pdf_text(bytes)?,
        other => {
            return Err(AppError::Validation(format!(
                "unsupported import format: {other}"
            )));
        }
    };
    enforce_char_cap(&text)?;
    Ok(normalize_newlines(&text))
}

pub fn parse_paste_text(text: &str) -> Result<String, AppError> {
    let trimmed = text.trim_start_matches('\u{feff}');
    enforce_char_cap(trimmed)?;
    if trimmed.trim().is_empty() {
        return Err(AppError::Validation(
            "import text is empty".to_string(),
        ));
    }
    Ok(normalize_newlines(trimmed))
}

fn decode_utf8(bytes: &[u8]) -> Result<String, AppError> {
    let without_bom = bytes
        .strip_prefix(&[0xEF, 0xBB, 0xBF])
        .unwrap_or(bytes);
    String::from_utf8(without_bom.to_vec()).map_err(|_| {
        AppError::Validation("import text must be valid UTF-8".to_string())
    })
}

fn enforce_char_cap(text: &str) -> Result<(), AppError> {
    if text.chars().count() > IMPORT_MAX_CHARS {
        return Err(AppError::Validation(format!(
            "import text exceeds {IMPORT_MAX_CHARS} character limit"
        )));
    }
    Ok(())
}

fn normalize_newlines(text: &str) -> String {
    text.replace("\r\n", "\n").replace('\r', "\n")
}

/// Lossy PDF → plain text via pdf-extract (layout/images discarded).
fn extract_pdf_text(bytes: &[u8]) -> Result<String, AppError> {
    let text = pdf_extract::extract_text_from_mem(bytes).map_err(|err| {
        AppError::Validation(format!("could not extract text from PDF: {err}"))
    })?;
    if text.trim().is_empty() {
        return Err(AppError::Validation(
            "PDF contained no extractable text".to_string(),
        ));
    }
    Ok(text)
}

/// Lossy DOCX → plain text: concatenate `w:t` runs; paragraph breaks on `w:p`.
fn extract_docx_text(bytes: &[u8]) -> Result<String, AppError> {
    let cursor = Cursor::new(bytes);
    let mut archive = ZipArchive::new(cursor).map_err(|_| {
        AppError::Validation("invalid or corrupt .docx file".to_string())
    })?;
    let mut file = archive.by_name("word/document.xml").map_err(|_| {
        AppError::Validation("docx is missing word/document.xml".to_string())
    })?;
    let mut xml = String::new();
    file.read_to_string(&mut xml).map_err(|_| {
        AppError::Validation("could not read docx document.xml".to_string())
    })?;

    let mut out = String::new();
    let mut paragraph = String::new();
    let mut i = 0;
    let bytes = xml.as_bytes();
    while i < bytes.len() {
        if bytes[i..].starts_with(b"<w:t") || bytes[i..].starts_with(b"<w:t ") {
            if let Some(gt) = find_byte(bytes, i, b'>') {
                let content_start = gt + 1;
                if let Some(end) = find_slice(bytes, content_start, b"</w:t>") {
                    if let Ok(chunk) = std::str::from_utf8(&bytes[content_start..end]) {
                        paragraph.push_str(&decode_xml_entities(chunk));
                    }
                    i = end + 6;
                    continue;
                }
            }
        }
        if bytes[i..].starts_with(b"</w:p>") {
            let line = paragraph.trim_end();
            if !line.is_empty() {
                if !out.is_empty() {
                    out.push('\n');
                }
                out.push_str(line);
            }
            paragraph.clear();
            i += 6;
            continue;
        }
        i += 1;
    }
    if !paragraph.trim().is_empty() {
        if !out.is_empty() {
            out.push('\n');
        }
        out.push_str(paragraph.trim_end());
    }
    if out.trim().is_empty() {
        return Err(AppError::Validation(
            "docx contained no extractable text".to_string(),
        ));
    }
    Ok(out)
}

fn find_byte(hay: &[u8], from: usize, needle: u8) -> Option<usize> {
    hay[from..].iter().position(|&b| b == needle).map(|p| from + p)
}

fn find_slice(hay: &[u8], from: usize, needle: &[u8]) -> Option<usize> {
    hay[from..]
        .windows(needle.len())
        .position(|w| w == needle)
        .map(|p| from + p)
}

fn decode_xml_entities(input: &str) -> String {
    input
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decode_utf8_strips_bom() {
        let mut bytes = vec![0xEF, 0xBB, 0xBF];
        bytes.extend_from_slice("你好".as_bytes());
        assert_eq!(decode_utf8(&bytes).unwrap(), "你好");
    }

    #[test]
    fn paste_rejects_empty() {
        assert!(parse_paste_text("   \n").is_err());
    }

    #[test]
    fn detect_format_common() {
        assert_eq!(detect_format(Path::new("a.TXT")).unwrap(), "txt");
        assert_eq!(detect_format(Path::new("a.markdown")).unwrap(), "md");
        assert_eq!(detect_format(Path::new("a.docx")).unwrap(), "docx");
        assert_eq!(detect_format(Path::new("a.pdf")).unwrap(), "pdf");
        assert!(detect_format(Path::new("a.epub")).is_err());
    }

    #[test]
    fn extract_printpdf_roundtrip_latin() {
        use printpdf::{BuiltinFont, Mm, PdfDocument};
        use std::io::{BufWriter, Cursor};

        let (doc, page, layer) = PdfDocument::new("t", Mm(210.0), Mm(297.0), "Layer 1");
        let font = doc.add_builtin_font(BuiltinFont::Helvetica).unwrap();
        doc.get_page(page)
            .get_layer(layer)
            .use_text("HelloPDF", 14.0, Mm(20.0), Mm(270.0), &font);
        let mut cursor = Cursor::new(Vec::new());
        {
            let mut writer = BufWriter::new(&mut cursor);
            doc.save(&mut writer).unwrap();
        }
        let text = extract_pdf_text(cursor.get_ref()).unwrap();
        assert!(
            text.to_ascii_lowercase().contains("hellopdf"),
            "got: {text:?}"
        );
    }
}
