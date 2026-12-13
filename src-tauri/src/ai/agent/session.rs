//! In-memory Global Agent Session (Phase 7-E). No SQLite persistence.

use serde_json::Value;

use super::types::JournalEntry;

#[derive(Debug, Default)]
pub struct AgentSession {
    /// Trusted bind from the client task request (not model-writable).
    pub bound_project_id: Option<String>,
    /// Working message list for the active/recent task (OpenAI-shaped Value messages).
    pub messages: Vec<Value>,
    pub journal: Vec<JournalEntry>,
}

impl AgentSession {
    pub fn clear_for_restore(&mut self) {
        self.bound_project_id = None;
        self.messages.clear();
        self.journal.clear();
    }

    pub fn rebind(&mut self, bound_project_id: Option<String>) {
        self.bound_project_id = bound_project_id;
        // Project-scoped context must not leak across binds.
        self.messages.clear();
        self.journal.clear();
    }
}
