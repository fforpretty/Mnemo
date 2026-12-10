use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Tag {
    pub id: String,
    pub project_id: String,
    pub name: String,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateTagInput {
    pub project_id: String,
    pub name: String,
}

#[derive(Debug, Deserialize)]
pub struct RenameTagInput {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Serialize)]
pub struct TagDeletePreview {
    pub name: String,
    pub entry_count: i64,
}
