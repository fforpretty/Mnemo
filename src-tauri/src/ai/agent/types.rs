//! Agent Runtime DTOs (in-memory; Phase 7-E).

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::proposal::ProposalView;
use super::undo::AppliedChangeView;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AgentTaskStatus {
    Running,
    /// Paused: a DANGER Proposal awaits strong confirm (ADR-030).
    AwaitingConfirmation,
    Succeeded,
    Failed,
    Cancelled,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum JournalEntry {
    UserMessage {
        text: String,
        /// Bind at the time of this turn (`None` = unbound / global).
        #[serde(default)]
        bound_project_id: Option<String>,
        /// Task that owns this user turn (for rewind → WRITE undo). Optional for older journals.
        #[serde(default)]
        task_id: Option<String>,
    },
    ModelTurn {
        round: u32,
        content: Option<String>,
        tool_call_count: usize,
        finish_reason: Option<String>,
    },
    ToolCall {
        call_id: String,
        tool_id: String,
        arguments: Value,
    },
    ToolResult {
        call_id: String,
        tool_id: String,
        ok: bool,
        payload: Value,
        /// Human-readable WRITE summary for the chat transcript (not sent to the model).
        #[serde(default)]
        summary: Option<String>,
    },
    ToolError {
        call_id: String,
        tool_id: String,
        code: String,
        message: String,
        /// When true, Runtime must not let the model "retry around" this denial.
        security: bool,
    },
    FinalAnswer {
        text: String,
        #[serde(default)]
        bound_project_id: Option<String>,
    },
    TaskFailed {
        code: String,
        message: String,
    },
    /// A mutating tool call created a pending Proposal (ADR-030).
    ProposalCreated {
        proposal_id: String,
        tool_id: String,
        risk_tier: String,
        human_summary: String,
    },
    /// A pending Proposal was accepted/rejected/executed/failed/conflicted.
    ProposalResolved {
        proposal_id: String,
        status: String,
        ok: bool,
        detail: Option<String>,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AgentSourceRef {
    pub kind: String,
    pub id: String,
    pub title: String,
    pub project_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentTaskSnapshot {
    pub task_id: String,
    pub request_id: i64,
    pub session_id: String,
    /// Deprecated: always null. Kept for frontend serde compatibility.
    #[serde(default)]
    pub bound_project_id: Option<String>,
    pub status: AgentTaskStatus,
    pub journal: Vec<JournalEntry>,
    pub answer: Option<String>,
    pub sources: Vec<AgentSourceRef>,
    pub error_code: Option<String>,
    pub error_message: Option<String>,
    pub model_rounds: u32,
    pub tool_result_bytes: usize,
    /// Pending DANGER Proposal awaiting strong confirmation (ADR-030).
    #[serde(default)]
    pub pending_proposal: Option<ProposalView>,
    /// WRITE changes applied this task that are still undoable (ADR-030).
    #[serde(default)]
    pub applied_changes: Vec<AppliedChangeView>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct StartAgentTaskInput {
    pub request_id: i64,
    pub session_id: String,
    pub user_message: String,
    /// Optional chapter ids to inject as focused saved materials (max 3).
    #[serde(default)]
    pub focused_chapter_ids: Vec<String>,
    /// When false (default), WRITE tools create_relationship / delete_relationship
    /// are not offered to the model. SAFE list_relationships remains available.
    #[serde(default)]
    pub allow_relationship_writes: bool,
}
