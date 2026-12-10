use serde::{Deserialize, Serialize};

use crate::models::KnowledgeEntrySummary;

pub const ENTITY_TYPE_CHAPTER: &str = "chapter";
pub const ENTITY_TYPE_KNOWLEDGE_ENTRY: &str = "knowledge_entry";

pub const RELATIONSHIP_DIRECTION_OUTGOING: &str = "outgoing";
pub const RELATIONSHIP_DIRECTION_INCOMING: &str = "incoming";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Relationship {
    pub id: String,
    pub project_id: String,
    pub source_type: String,
    pub source_id: String,
    pub target_type: String,
    pub target_id: String,
    pub relationship_type: String,
    pub description: String,
    pub created_at: String,
}

/// Entry↔Entry relationship with endpoint display data and direction relative to a focus entry.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct EntryRelationshipView {
    pub id: String,
    pub project_id: String,
    pub source_type: String,
    pub source_id: String,
    pub target_type: String,
    pub target_id: String,
    pub relationship_type: String,
    pub description: String,
    pub created_at: String,
    /// `outgoing` if focus entry is source; `incoming` if focus entry is target.
    pub direction: String,
    pub source_entry: KnowledgeEntrySummary,
    pub target_entry: KnowledgeEntrySummary,
}

#[derive(Debug, Deserialize)]
pub struct CreateEntryRelationshipInput {
    pub source_entry_id: String,
    pub target_entry_id: String,
    pub relationship_type: String,
    #[serde(default)]
    pub description: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateRelationshipInput {
    pub id: String,
    pub relationship_type: String,
    pub description: String,
}
