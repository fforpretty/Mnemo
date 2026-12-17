//! Truncate an Agent chat journal to a prior user turn (Cursor-like rewind).

use rusqlite::Connection;
use serde::Serialize;

use crate::error::AppError;

use super::persistence::{self, PersistedAgentSession};
use super::session::AgentSession;
use super::types::JournalEntry;
use super::undo::{self, AppliedChangeView, UndoStatus};

/// Result of truncating a session journal (and optionally undoing WRITE changes).
#[derive(Debug, Clone, Serialize)]
pub struct AgentRewindResult {
    pub session: PersistedAgentSession,
    /// Display text of the removed user message (for composer restore).
    pub restored_text: String,
    /// How many WRITE ledger rows were successfully marked undone.
    pub undone_change_count: usize,
    pub undone_changes: Vec<AppliedChangeView>,
}

/// Plan a rewind: validate index, collect task ids to undo, return restored text.
/// Does not mutate `journal` — caller truncates with [`truncate_journal`].
pub fn plan_rewind(
    journal: &[JournalEntry],
    journal_index: usize,
) -> Result<(String, Vec<String>), AppError> {
    let entry = journal.get(journal_index).ok_or_else(|| {
        AppError::Validation(format!(
            "journal_index {journal_index} out of range (len {})",
            journal.len()
        ))
    })?;
    let JournalEntry::UserMessage { text, task_id, .. } = entry else {
        return Err(AppError::Validation(
            "journal_index must point at a user_message entry".into(),
        ));
    };

    // Later turns first so undo_task order matches reverse chronology across tasks.
    let mut task_ids: Vec<String> = Vec::new();
    for item in journal[journal_index..].iter().rev() {
        if let JournalEntry::UserMessage {
            task_id: Some(id), ..
        } = item
        {
            let id = id.trim();
            if !id.is_empty() && !task_ids.iter().any(|existing| existing == id) {
                task_ids.push(id.to_string());
            }
        }
    }
    // Include the target turn's task_id even if somehow missing from the loop.
    if let Some(id) = task_id.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if !task_ids.iter().any(|existing| existing == id) {
            task_ids.push(id.to_string());
        }
    }

    Ok((text.clone(), task_ids))
}

/// Drop `journal_index` and everything after; clear working messages.
pub fn truncate_journal(session: &mut AgentSession, journal_index: usize) {
    if journal_index < session.journal.len() {
        session.journal.truncate(journal_index);
    }
    session.messages.clear();
}

/// Load session, truncate at `journal_index`, persist, undo WRITE for affected tasks.
pub fn rewind_session(
    connection: &Connection,
    session_id: &str,
    journal_index: usize,
) -> Result<(AgentSession, AgentRewindResult), AppError> {
    let id = session_id.trim();
    if id.is_empty() {
        return Err(AppError::Validation("session_id is required".into()));
    }
    let mut session = persistence::load_session(connection, id)?.ok_or_else(|| {
        AppError::Validation(format!("agent session not found: {id}"))
    })?;

    let (restored_text, task_ids) = plan_rewind(&session.journal, journal_index)?;
    truncate_journal(&mut session, journal_index);
    persistence::save_session(connection, &session)?;

    let mut undone_changes: Vec<AppliedChangeView> = Vec::new();
    for task_id in &task_ids {
        // Include “kept” rows: dismissing the review strip must not block rewind.
        let views = undo::undo_task_for_rewind(connection, task_id)?;
        undone_changes.extend(views);
    }
    let undone_change_count = undone_changes
        .iter()
        .filter(|v| v.status == UndoStatus::Undone)
        .count();

    let persisted = persistence::load_persisted_session(connection, id)?.ok_or_else(|| {
        AppError::Internal("session missing after rewind".into())
    })?;

    Ok((
        session,
        AgentRewindResult {
            session: persisted,
            restored_text,
            undone_change_count,
            undone_changes,
        },
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn user(text: &str, task_id: Option<&str>) -> JournalEntry {
        JournalEntry::UserMessage {
            text: text.into(),
            bound_project_id: None,
            task_id: task_id.map(str::to_string),
        }
    }

    fn answer(text: &str) -> JournalEntry {
        JournalEntry::FinalAnswer {
            text: text.into(),
            bound_project_id: None,
        }
    }

    #[test]
    fn plan_rewind_requires_user_message() {
        let journal = vec![user("a", Some("t1")), answer("ok")];
        let err = plan_rewind(&journal, 1).unwrap_err();
        assert!(matches!(err, AppError::Validation(_)));
    }

    #[test]
    fn plan_rewind_collects_later_tasks_first() {
        let journal = vec![
            user("one", Some("t1")),
            answer("a1"),
            user("two", Some("t2")),
            answer("a2"),
            user("three", Some("t3")),
            answer("a3"),
        ];
        let (text, tasks) = plan_rewind(&journal, 2).unwrap();
        assert_eq!(text, "two");
        assert_eq!(tasks, vec!["t3".to_string(), "t2".to_string()]);
    }

    #[test]
    fn truncate_keeps_prefix() {
        let mut session = AgentSession::new("s".into(), "t".into());
        session.journal = vec![
            user("one", Some("t1")),
            answer("a1"),
            user("two", Some("t2")),
            answer("a2"),
        ];
        session
            .messages
            .push(serde_json::json!({"role":"user","content":"x"}));
        truncate_journal(&mut session, 2);
        assert_eq!(session.journal.len(), 2);
        assert!(session.messages.is_empty());
        match &session.journal[0] {
            JournalEntry::UserMessage { text, .. } => assert_eq!(text, "one"),
            _ => panic!("expected user"),
        }
    }
}
