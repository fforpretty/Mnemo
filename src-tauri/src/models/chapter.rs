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
