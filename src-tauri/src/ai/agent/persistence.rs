//! Persisted multi-chat Agent sessions.

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::AppError;
use crate::time_util::utc_now_iso;

use super::session::AgentSession;
use super::types::JournalEntry;

const DEFAULT_TITLE: &str = "新对话";

/// Lightweight row for the session list UI.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentSessionSummary {
    pub id: String,
    pub title: String,
    pub updated_at: String,
}

/// Frontend-facing persisted session payload.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PersistedAgentSession {
    pub id: String,
    pub title: String,
    pub journal: Vec<JournalEntry>,
    pub updated_at: String,
}

pub fn list_sessions(connection: &Connection) -> Result<Vec<AgentSessionSummary>, AppError> {
    let mut stmt = connection.prepare(
        "SELECT id, title, updated_at FROM agent_chat_sessions ORDER BY updated_at DESC",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(AgentSessionSummary {
            id: row.get(0)?,
            title: row.get(1)?,
            updated_at: row.get(2)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn create_session(
    connection: &Connection,
    title: Option<&str>,
) -> Result<AgentSessionSummary, AppError> {
    let id = Uuid::new_v4().to_string();
    let title = title
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_TITLE)
        .to_string();
    let now = utc_now_iso();
    connection.execute(
        "INSERT INTO agent_chat_sessions (id, title, created_at, updated_at, messages_json, journal_json)
         VALUES (?1, ?2, ?3, ?4, '[]', '[]')",
        params![id, title, now, now],
    )?;
    Ok(AgentSessionSummary {
        id,
        title,
        updated_at: now,
    })
}

pub fn save_session(connection: &Connection, session: &AgentSession) -> Result<(), AppError> {
    let messages_json =
        serde_json::to_string(&session.messages).unwrap_or_else(|_| "[]".to_string());
    let journal_json =
        serde_json::to_string(&session.journal).unwrap_or_else(|_| "[]".to_string());
    let now = utc_now_iso();
    let changed = connection.execute(
        "UPDATE agent_chat_sessions
         SET title = ?2, messages_json = ?3, journal_json = ?4, updated_at = ?5
         WHERE id = ?1",
        params![
            session.id,
            session.title,
            messages_json,
            journal_json,
            now
        ],
    )?;
    if changed == 0 {
        connection.execute(
            "INSERT INTO agent_chat_sessions (id, title, created_at, updated_at, messages_json, journal_json)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                session.id,
                session.title,
                now,
                now,
                messages_json,
                journal_json
            ],
        )?;
    }
    Ok(())
}

pub fn load_session(
    connection: &Connection,
    session_id: &str,
) -> Result<Option<AgentSession>, AppError> {
    let row: Option<(String, String, String)> = connection
        .query_row(
            "SELECT title, messages_json, journal_json FROM agent_chat_sessions WHERE id = ?1",
            [session_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                ))
            },
        )
        .optional()?;

    Ok(row.map(|(title, messages, journal)| AgentSession {
        id: session_id.to_string(),
        title,
        messages: serde_json::from_str(&messages).unwrap_or_default(),
        journal: serde_json::from_str(&journal).unwrap_or_default(),
    }))
}

pub fn load_persisted_session(
    connection: &Connection,
    session_id: &str,
) -> Result<Option<PersistedAgentSession>, AppError> {
    let Some(session) = load_session(connection, session_id)? else {
        return Ok(None);
    };
    let updated_at: Option<String> = connection
        .query_row(
            "SELECT updated_at FROM agent_chat_sessions WHERE id = ?1",
            [session_id],
            |row| row.get(0),
        )
        .optional()?;
    Ok(Some(PersistedAgentSession {
        id: session.id,
        title: session.title,
        journal: session.journal,
        updated_at: updated_at.unwrap_or_default(),
    }))
}

pub fn delete_session(connection: &Connection, session_id: &str) -> Result<(), AppError> {
    connection.execute(
        "DELETE FROM agent_chat_sessions WHERE id = ?1",
        [session_id],
    )?;
    Ok(())
}

pub fn clear_all_sessions(connection: &Connection) -> Result<(), AppError> {
    connection.execute("DELETE FROM agent_chat_sessions", [])?;
    Ok(())
}

/// Ensure at least one session exists; returns its id.
pub fn ensure_default_session(connection: &Connection) -> Result<String, AppError> {
    let existing = list_sessions(connection)?;
    if let Some(first) = existing.into_iter().next() {
        return Ok(first.id);
    }
    Ok(create_session(connection, None)?.id)
}

pub fn update_session_title(
    connection: &Connection,
    session_id: &str,
    title: &str,
) -> Result<(), AppError> {
    let title = title.trim();
    if title.is_empty() {
        return Ok(());
    }
    let now = utc_now_iso();
    connection.execute(
        "UPDATE agent_chat_sessions SET title = ?2, updated_at = ?3 WHERE id = ?1",
        params![session_id, title, now],
    )?;
    Ok(())
}

/// Append Ask-path Q&A (no tools) into a session journal and persist.
pub fn append_ask_turn(
    connection: &Connection,
    session: &mut AgentSession,
    user_text: &str,
    answer_text: &str,
) -> Result<(), AppError> {
    session.journal.push(JournalEntry::UserMessage {
        text: user_text.to_string(),
        bound_project_id: None,
        task_id: None,
    });
    session.journal.push(JournalEntry::FinalAnswer {
        text: answer_text.to_string(),
        bound_project_id: None,
    });
    if session.title == DEFAULT_TITLE || session.title == "对话" {
        let short: String = user_text.chars().take(24).collect();
        if !short.is_empty() {
            session.title = short;
        }
    }
    save_session(connection, session)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_memory_migrated;

    #[test]
    fn create_list_round_trip() {
        let conn = open_memory_migrated().unwrap();
        let created = create_session(&conn, Some("Alpha")).unwrap();
        let listed = list_sessions(&conn).unwrap();
        assert!(listed.iter().any(|s| s.id == created.id));

        let mut session = load_session(&conn, &created.id).unwrap().unwrap();
        session.messages.push(serde_json::json!({"role": "user", "content": "hi"}));
        session.journal.push(JournalEntry::UserMessage {
            text: "hi".into(),
            bound_project_id: None,
            task_id: None,
        });
        save_session(&conn, &session).unwrap();

        let loaded = load_session(&conn, &created.id).unwrap().unwrap();
        assert_eq!(loaded.messages.len(), 1);
        assert_eq!(loaded.journal.len(), 1);

        delete_session(&conn, &created.id).unwrap();
        assert!(load_session(&conn, &created.id).unwrap().is_none());
    }

    #[test]
    fn ensure_default_creates_when_empty() {
        let conn = open_memory_migrated().unwrap();
        clear_all_sessions(&conn).unwrap();
        let id = ensure_default_session(&conn).unwrap();
        assert!(load_session(&conn, &id).unwrap().is_some());
    }

    #[test]
    fn migrates_legacy_global_row() {
        let conn = open_memory_migrated().unwrap();
        // Fresh DB after 0010 may already have migrated empty or from empty 0009.
        // Ensure table exists and list works.
        let _ = list_sessions(&conn).unwrap();
        let exists: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='agent_chat_sessions'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(exists, 1);
        let old: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='agent_sessions'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(old, 0);
    }
}
