use serde::{Deserialize, Serialize};

pub const IMPORT_MAX_BYTES: usize = 5 * 1024 * 1024;
pub const IMPORT_MAX_CHARS: usize = 500_000;
pub const IMPORT_PREVIEW_CHARS: usize = 240;
pub const IMPORT_STAGING_TTL_SECS: u64 = 3600;
/// Cap for Agent `create_chapter` initial body (staging still used for large drafts).
pub const IMPORT_CREATE_CHAPTER_CONTENT_MAX: usize = 32_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ImportSplitMode {
    Single,
    SplitMdHeadings,
}

impl Default for ImportSplitMode {
    fn default() -> Self {
        Self::Single
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ImportSourceKind {
    File,
    Paste,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct StagedImportView {
    pub id: String,
    pub source_kind: ImportSourceKind,
    pub source_label: String,
    pub format: String,
    pub char_count: usize,
    pub preview: String,
    pub created_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct ImportChapterPlanItem {
    pub title: String,
    pub content_chars: usize,
    pub content_preview: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct ImportPreviewPlan {
    pub staged_import_id: String,
    pub mode: ImportSplitMode,
    pub chapters: Vec<ImportChapterPlanItem>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct ImportApplyResult {
    pub chapter_ids: Vec<String>,
    pub titles: Vec<String>,
}
