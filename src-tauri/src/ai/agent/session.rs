//! In-memory Global Agent Session (Phase 7-E). No SQLite persistence.

use serde_json::Value;

use super::types::JournalEntry;

#[derive(Debug, Default, Clone)]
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
        // Working model context must not leak across binds.
        // Display transcript (`journal`) is retained for Global Transcript (ADR-029).
        self.messages.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::agent::types::JournalEntry;

    #[test]
    fn rebind_keeps_journal_clears_messages() {
        let mut session = AgentSession::default();
        session.bound_project_id = Some("a".into());
        session.messages.push(serde_json::json!({"role":"user","content":"hi"}));
        session.journal.push(JournalEntry::UserMessage {
            text: "hi".into(),
            bound_project_id: None,
        });
        session.rebind(Some("b".into()));
        assert_eq!(session.bound_project_id.as_deref(), Some("b"));
        assert!(session.messages.is_empty());
        assert_eq!(session.journal.len(), 1);
    }

    #[test]
    fn restore_clears_journal() {
        let mut session = AgentSession::default();
        session.journal.push(JournalEntry::FinalAnswer {
            text: "bye".into(),
            bound_project_id: None,
        });
        session.clear_for_restore();
        assert!(session.journal.is_empty());
        assert!(session.bound_project_id.is_none());
    }
}
