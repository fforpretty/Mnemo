use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::models::{ChapterSummary, KnowledgeEntrySummary};

pub const SUGGESTION_STATUS_PENDING: &str = "pending";
pub const SUGGESTION_STATUS_ACCEPTED: &str = "accepted";
pub const SUGGESTION_STATUS_DISMISSED: &str = "dismissed";

pub const SUGGESTION_ORIGIN_LOCAL: &str = "local";
pub const SUGGESTION_ORIGIN_AGENT: &str = "agent";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RelationshipSuggestion {
    pub id: String,
    pub project_id: String,
    pub focus_type: String,
    pub focus_id: String,
    pub source_type: String,
    pub source_id: String,
    pub target_type: String,
    pub target_id: String,
    pub suggested_type: String,
    pub reason_code: String,
    pub reason_params: String,
    pub score: f64,
    pub signals: String,
    pub status: String,
    pub origin: String,
    pub created_at: String,
    pub updated_at: String,
}

/// Pending suggestion with resolved counterpart for the focus entry UI.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RelationshipSuggestionView {
    pub id: String,
    pub project_id: String,
    pub focus_type: String,
    pub focus_id: String,
    pub source_type: String,
    pub source_id: String,
    pub target_type: String,
    pub target_id: String,
    pub suggested_type: String,
    pub reason_code: String,
    pub reason_params: Value,
    pub score: f64,
    pub signals: Value,
    pub status: String,
    pub origin: String,
    pub created_at: String,
    pub updated_at: String,
    /// Counterpart relative to the focus entry: `entry` or `chapter`.
    pub counterpart_kind: String,
    pub counterpart_entry: Option<KnowledgeEntrySummary>,
    pub counterpart_chapter: Option<ChapterSummary>,
}
