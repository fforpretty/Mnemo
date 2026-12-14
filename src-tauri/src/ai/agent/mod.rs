//! Agent Runtime (Phase 7-E–I).
//!
//! Multi-turn SAFE + WRITE auto-apply (UndoLedger) with DANGER Proposals
//! (ADR-030), protected chapter editing (ADR-031), and persisted chat sessions.
//! No SQL in the runtime; all mutations go through existing Services.

mod budgets;
mod execute;
mod persistence;
mod policy;
mod proposal;
mod protected;
mod rewind;
mod runtime;
mod session;
mod types;
mod undo;
mod write_execute;

#[allow(unused_imports)]
pub use budgets::{
    CHAPTER_CONTENT_ABS_MAX_CHARS, CHAPTER_CONTENT_DEFAULT_CHARS, KNOWLEDGE_ENTRY_MAX_BYTES,
    MAX_MODEL_ROUNDS, MAX_TASK_WALL_CLOCK, TASK_TOOL_RESULTS_MAX_BYTES, TOOL_RESULT_MAX_BYTES,
};
#[allow(unused_imports)]
pub use policy::{authorize_agent_call, authorize_tool_call};
pub use runtime::{confirm_proposal, reject_proposal, run_agent_task, AgentRuntimeState};
pub use persistence::{
    append_ask_turn, clear_all_sessions, create_session, delete_session, ensure_default_session,
    list_sessions, load_persisted_session, load_session, save_session, update_session_title,
    AgentSessionSummary, PersistedAgentSession,
};
pub use proposal::{ProposalStatus, ProposalView};
pub use rewind::{rewind_session, AgentRewindResult};
pub use types::{AgentTaskSnapshot, AgentTaskStatus, StartAgentTaskInput};
#[allow(unused_imports)]
pub use types::{AgentSourceRef, JournalEntry};
#[allow(unused_imports)]
pub use undo::{keep_changes, list_undoable, undo_one, undo_task, AppliedChangeView};
