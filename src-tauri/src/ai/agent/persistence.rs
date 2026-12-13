//! Persisted **Global** Agent session (Phase 7-I; ADR-029).
//!
//! Single logical global session row (`id = 'global'`) with a **nullable** bound
//! project. Messages/journal are JSON blobs owned by the runtime; SQLite is not
//! the source of truth for business entities. No per-project-only assumption.

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::time_util::utc_now_iso;

use super::session::AgentSession;
use super::types::JournalEntry;

const GLOBAL_SESSION_ID: &str = "global";

/// Frontend-facing persisted session payload.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PersistedAgentSession {
    pub bound_project_id: Option<String>,
    pub journal: Vec<JournalEntry>,
    pub updated_at: String,
}

pub fn save_session(connection: &Connection, session: &AgentSession) -> Result<(), AppError> {
    let messages_json =
        serde_json::to_string(&session.messages).unwrap_or_else(|_| "[]".to_string());
    let journal_json =
        serde_json::to_string(&session.journal).unwrap_or_else(|_| "[]".to_string());
    connection.execute(
        "INSERT INTO agent_sessions (id, bound_project_id, messages_json, journal_json, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(id) DO UPDATE SET
             bound_project_id = excluded.bound_project_id,
             messages_json = excluded.messages_json,
             journal_json = excluded.journal_json,
             updated_at = excluded.updated_at",
        params![
            GLOBAL_SESSION_ID,
            session.bound_project_id,
            messages_json,
            journal_json,
            utc_now_iso()
        ],
    )?;
    Ok(())
}

pub fn load_session(connection: &Connection) -> Result<Option<AgentSession>, AppError> {
    let row: Option<(Option<String>, String, String)> = connection
        .query_row(
            "SELECT bound_project_id, messages_json, journal_json FROM agent_sessions WHERE id = ?1",
            [GLOBAL_SESSION_ID],
            |row| {
                let bound: Option<String> = row.get(0)?;
                let messages: String = row.get(1)?;
                let journal: String = row.get(2)?;
                Ok((bound, messages, journal))
            },
        )
        .optional()?;

    Ok(row.map(|(bound, messages, journal)| AgentSession {
        bound_project_id: bound,
        messages: serde_json::from_str(&messages).unwrap_or_default(),
        journal: serde_json::from_str(&journal).unwrap_or_default(),
    }))
}

/// Load the persisted session as a frontend-facing payload.
pub fn load_persisted_session(
    connection: &Connection,
) -> Result<Option<PersistedAgentSession>, AppError> {
    let Some(session) = load_session(connection)? else {
        return Ok(None);
    };
    let updated_at: Option<String> = connection
        .query_row(
            "SELECT updated_at FROM agent_sessions WHERE id = ?1",
            [GLOBAL_SESSION_ID],
            |row| row.get(0),
        )
        .optional()?;
    Ok(Some(PersistedAgentSession {
        bound_project_id: session.bound_project_id,
        journal: session.journal,
        updated_at: updated_at.unwrap_or_default(),
    }))
}

pub fn clear_session(connection: &Connection) -> Result<(), AppError> {
    connection.execute("DELETE FROM agent_sessions WHERE id = ?1", [GLOBAL_SESSION_ID])?;
    Ok(())
}

/// Append Ask-path Q&A (no tools) into the Global Transcript and persist.
pub fn append_ask_turn(
    connection: &Connection,
    session: &mut AgentSession,
    user_text: &str,
    answer_text: &str,
    bound_project_id: Option<String>,
) -> Result<(), AppError> {
    session.bound_project_id = bound_project_id.clone();
    session.journal.push(JournalEntry::UserMessage {
        text: user_text.to_string(),
        bound_project_id: bound_project_id.clone(),
    });
    session.journal.push(JournalEntry::FinalAnswer {
        text: answer_text.to_string(),
        bound_project_id,
    });
    save_session(connection, session)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_memory_migrated;
    use serde_json::json;

    #[test]
    fn round_trip_session() {
        let conn = open_memory_migrated().unwrap();
        assert!(load_session(&conn).unwrap().is_none());

        let mut session = AgentSession::default();
        session.bound_project_id = Some("p1".into());
        session.messages.push(json!({"role": "user", "content": "hi"}));
        session.journal.push(JournalEntry::UserMessage {
            text: "hi".into(),
            bound_project_id: Some("p1".into()),
        });
        session.journal.push(JournalEntry::FinalAnswer {
            text: "hello".into(),
            bound_project_id: Some("p1".into()),
        });
        save_session(&conn, &session).unwrap();

        let loaded = load_session(&conn).unwrap().unwrap();
        assert_eq!(loaded.bound_project_id, Some("p1".into()));
        assert_eq!(loaded.messages.len(), 1);
        assert_eq!(loaded.journal.len(), 2);

        clear_session(&conn).unwrap();
        assert!(load_session(&conn).unwrap().is_none());
    }

    #[test]
    fn nullable_bound_project_allowed() {
        let conn = open_memory_migrated().unwrap();
        let session = AgentSession::default();
        save_session(&conn, &session).unwrap();
        let loaded = load_session(&conn).unwrap().unwrap();
        assert!(loaded.bound_project_id.is_none());
    }
}
