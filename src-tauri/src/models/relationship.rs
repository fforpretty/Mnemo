use serde::{Deserialize, Serialize};

use crate::models::{ChapterSummary, KnowledgeEntrySummary};

pub const ENTITY_TYPE_CHAPTER: &str = "chapter";
pub const ENTITY_TYPE_KNOWLEDGE_ENTRY: &str = "knowledge_entry";

pub const RELATIONSHIP_DIRECTION_OUTGOING: &str = "outgoing";
pub const RELATIONSHIP_DIRECTION_INCOMING: &str = "incoming";

/// Node in a project relationship graph (P2).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RelationshipGraphNode {
    pub id: String,
    /// `knowledge_entry` or `chapter`.
    pub kind: String,
    pub label: String,
    /// Present for knowledge entries.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub type_id: Option<String>,
}

/// Edge in a project relationship graph (P2).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RelationshipGraphEdge {
    pub id: String,
    pub source_id: String,
    pub target_id: String,
    pub relationship_type: String,
    /// `formal` (relationships table) or `suggested` (pending suggestions).
    pub status: String,
}

/// Project-scoped graph payload for visualization (P2).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RelationshipGraphView {
    pub project_id: String,
    pub nodes: Vec<RelationshipGraphNode>,
    pub edges: Vec<RelationshipGraphEdge>,
}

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

/// Chapter↔KnowledgeEntry relationship with endpoint display data.
/// `direction` is relative to the list focus entity (chapter or entry).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ChapterEntryRelationshipView {
    pub id: String,
    pub project_id: String,
    pub source_type: String,
    pub source_id: String,
    pub target_type: String,
    pub target_id: String,
    pub relationship_type: String,
    pub description: String,
    pub created_at: String,
    /// Relative to list focus: chapter list → chapter as source = outgoing;
    /// entry list → entry as source = outgoing.
    pub direction: String,
    pub chapter: ChapterSummary,
    pub entry: KnowledgeEntrySummary,
}

#[derive(Debug, Deserialize)]
pub struct CreateChapterEntryRelationshipInput {
    pub chapter_id: String,
    pub entry_id: String,
    /// When true, chapter is source (Chapter→Entry); when false, entry is source.
    pub chapter_is_source: bool,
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
