//! In-memory Agent chat session (multi-session; ADR multi-chat).

use serde_json::Value;

use super::types::JournalEntry;

#[derive(Debug, Clone)]
pub struct AgentSession {
    pub id: String,
    pub title: String,
    /// Working message list for the active/recent task (OpenAI-shaped Value messages).
    pub messages: Vec<Value>,
    pub journal: Vec<JournalEntry>,
}

impl AgentSession {
    pub fn new(id: String, title: String) -> Self {
        Self {
            id,
            title,
            messages: Vec::new(),
            journal: Vec::new(),
        }
    }

    pub fn clear_contents(&mut self) {
        self.messages.clear();
        self.journal.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::agent::types::JournalEntry;

    #[test]
    fn clear_contents_empties_journal_and_messages() {
        let mut session = AgentSession::new("s1".into(), "t".into());
        session
            .messages
            .push(serde_json::json!({"role":"user","content":"hi"}));
        session.journal.push(JournalEntry::FinalAnswer {
            text: "bye".into(),
            bound_project_id: None,
        });
        session.clear_contents();
        assert!(session.messages.is_empty());
        assert!(session.journal.is_empty());
        assert_eq!(session.id, "s1");
    }
}
