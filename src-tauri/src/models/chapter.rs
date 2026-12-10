use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ChapterStatus {
    Draft,
    InProgress,
    Completed,
}

impl ChapterStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Draft => "draft",
            Self::InProgress => "in_progress",
            Self::Completed => "completed",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "draft" => Some(Self::Draft),
            "in_progress" => Some(Self::InProgress),
            "completed" => Some(Self::Completed),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Chapter {
    pub id: String,
    pub project_id: String,
    pub volume_id: String,
    pub parent_id: Option<String>,
    pub title: String,
    pub content: String,
    pub sort_order: i64,
    pub status: ChapterStatus,
    pub word_count: i64,
    pub created_at: String,
    pub updated_at: String,
}

/// Chapter metadata without Markdown body (for tree listing).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ChapterSummary {
    pub id: String,
    pub project_id: String,
    pub volume_id: String,
    pub parent_id: Option<String>,
    pub title: String,
    pub sort_order: i64,
    pub status: ChapterStatus,
    pub word_count: i64,
    pub created_at: String,
    pub updated_at: String,
}

impl From<Chapter> for ChapterSummary {
    fn from(chapter: Chapter) -> Self {
        Self {
            id: chapter.id,
            project_id: chapter.project_id,
            volume_id: chapter.volume_id,
            parent_id: chapter.parent_id,
            title: chapter.title,
            sort_order: chapter.sort_order,
            status: chapter.status,
            word_count: chapter.word_count,
            created_at: chapter.created_at,
            updated_at: chapter.updated_at,
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct SaveChapterContentInput {
    pub id: String,
    pub content: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateChapterInput {
    pub project_id: String,
    pub volume_id: String,
    #[serde(default)]
    pub parent_id: Option<String>,
    pub title: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateChapterInput {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub parent_id: Option<String>,
}
