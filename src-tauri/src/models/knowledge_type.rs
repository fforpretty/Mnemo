use serde::{Deserialize, Serialize};

/// Fixed UUID for built-in Character type (seeded in migration 0004).
pub const BUILTIN_CHARACTER_ID: &str = "11111111-1111-4111-8111-111111111101";
/// Fixed UUID for built-in Location type.
pub const BUILTIN_LOCATION_ID: &str = "11111111-1111-4111-8111-111111111102";
/// Fixed UUID for built-in Event type.
pub const BUILTIN_EVENT_ID: &str = "11111111-1111-4111-8111-111111111103";
/// Fixed UUID for built-in Object type.
pub const BUILTIN_OBJECT_ID: &str = "11111111-1111-4111-8111-111111111104";
/// Fixed UUID for built-in Organization type.
pub const BUILTIN_ORGANIZATION_ID: &str = "11111111-1111-4111-8111-111111111105";
/// Fixed UUID for built-in World Rule type.
pub const BUILTIN_WORLD_RULE_ID: &str = "11111111-1111-4111-8111-111111111106";

pub const BUILTIN_KNOWLEDGE_TYPE_IDS: &[&str] = &[
    BUILTIN_CHARACTER_ID,
    BUILTIN_LOCATION_ID,
    BUILTIN_EVENT_ID,
    BUILTIN_OBJECT_ID,
    BUILTIN_ORGANIZATION_ID,
    BUILTIN_WORLD_RULE_ID,
];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct KnowledgeType {
    pub id: String,
    pub project_id: Option<String>,
    pub name: String,
    pub description: String,
    pub is_builtin: bool,
    pub schema: String,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateCustomKnowledgeTypeInput {
    pub project_id: String,
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub schema: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateCustomKnowledgeTypeInput {
    pub id: String,
    pub name: String,
    pub description: String,
    pub schema: String,
}

#[derive(Debug, Serialize)]
pub struct KnowledgeTypeDeletePreview {
    pub entry_count: i64,
}
