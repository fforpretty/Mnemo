//! Tauri IPC for the Agent Runtime (multi-session chats).

use tauri::State;

use crate::ai::agent::{
    append_ask_turn, clear_all_sessions, confirm_proposal, create_session, delete_session,
    ensure_default_session, list_sessions, load_persisted_session, load_session, reject_proposal,
    run_agent_task, AgentRuntimeState, AgentSessionSummary, AgentTaskSnapshot,
    PersistedAgentSession, StartAgentTaskInput,
};
use crate::db::Db;
use crate::error::{AppError, CommandError};
use crate::services::credential_store::CredentialStore;

#[tauri::command]
pub fn agent_list_sessions(
    db: State<'_, Db>,
) -> Result<Vec<AgentSessionSummary>, CommandError> {
    let guard = crate::commands::db_lock::lock_db(&db)?;
    list_sessions(&guard).map_err(CommandError::from)
}

#[tauri::command]
pub fn agent_create_session(
    db: State<'_, Db>,
    runtime: State<'_, AgentRuntimeState>,
    title: Option<String>,
) -> Result<AgentSessionSummary, CommandError> {
    let guard = crate::commands::db_lock::lock_db(&db)?;
    let summary = create_session(&guard, title.as_deref()).map_err(CommandError::from)?;
    if let Some(session) = load_session(&guard, &summary.id).map_err(CommandError::from)? {
        runtime.upsert_session(session);
    }
    Ok(summary)
}

#[tauri::command]
pub fn agent_delete_session(
    db: State<'_, Db>,
    runtime: State<'_, AgentRuntimeState>,
    session_id: String,
) -> Result<(), CommandError> {
    let id = session_id.trim();
    if id.is_empty() {
        return Err(CommandError::from(AppError::Validation(
            "session_id is required".into(),
        )));
    }
    runtime.remove_session_memory(id);
    let guard = crate::commands::db_lock::lock_db(&db)?;
    delete_session(&guard, id).map_err(CommandError::from)?;
    // Keep at least one session for the UI.
    let _ = ensure_default_session(&guard);
    Ok(())
}

#[tauri::command]
pub fn agent_get_session(
    db: State<'_, Db>,
    runtime: State<'_, AgentRuntimeState>,
    session_id: String,
) -> Result<Option<PersistedAgentSession>, CommandError> {
    let id = session_id.trim();
    if id.is_empty() {
        return Err(CommandError::from(AppError::Validation(
            "session_id is required".into(),
        )));
    }
    let guard = crate::commands::db_lock::lock_db(&db)?;
    if let Some(session) = load_session(&guard, id).map_err(CommandError::from)? {
        runtime.upsert_session(session);
    }
    load_persisted_session(&guard, id).map_err(CommandError::from)
}

#[tauri::command]
pub fn agent_ensure_session(
    db: State<'_, Db>,
    runtime: State<'_, AgentRuntimeState>,
) -> Result<PersistedAgentSession, CommandError> {
    let guard = crate::commands::db_lock::lock_db(&db)?;
    let id = ensure_default_session(&guard).map_err(CommandError::from)?;
    if let Some(session) = load_session(&guard, &id).map_err(CommandError::from)? {
        runtime.upsert_session(session);
    }
    load_persisted_session(&guard, &id)
        .map_err(CommandError::from)?
        .ok_or_else(|| CommandError::from(AppError::Internal("session missing after ensure".into())))
}

#[tauri::command]
pub fn agent_start_task(
    db: State<'_, Db>,
    credentials: State<'_, CredentialStore>,
    runtime: State<'_, AgentRuntimeState>,
    request_id: i64,
    session_id: String,
    user_message: String,
) -> Result<AgentTaskSnapshot, CommandError> {
    let snap = run_agent_task(
        &db,
        credentials.inner(),
        &runtime,
        StartAgentTaskInput {
            request_id,
            session_id,
            user_message,
        },
    )?;
    Ok(snap)
}

#[tauri::command]
pub fn agent_confirm_proposal(
    db: State<'_, Db>,
    credentials: State<'_, CredentialStore>,
    runtime: State<'_, AgentRuntimeState>,
    proposal_id: String,
    strong: bool,
) -> Result<AgentTaskSnapshot, CommandError> {
    confirm_proposal(
        &db,
        credentials.inner(),
        &runtime,
        &proposal_id,
        strong,
    )
    .map_err(CommandError::from)
}

#[tauri::command]
pub fn agent_reject_proposal(
    db: State<'_, Db>,
    credentials: State<'_, CredentialStore>,
    runtime: State<'_, AgentRuntimeState>,
    proposal_id: String,
) -> Result<AgentTaskSnapshot, CommandError> {
    reject_proposal(&db, credentials.inner(), &runtime, &proposal_id).map_err(CommandError::from)
}

#[tauri::command]
pub fn agent_cancel_task(
    runtime: State<'_, AgentRuntimeState>,
    session_id: Option<String>,
    request_id: Option<i64>,
) -> Result<(), CommandError> {
    if let Some(id) = request_id {
        let _ = runtime.cancel_if_request(id);
    } else if let Some(sid) = session_id.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        runtime.cancel_session(sid);
    } else {
        runtime.cancel_all();
    }
    Ok(())
}

#[tauri::command]
pub fn agent_get_task_snapshot(
    runtime: State<'_, AgentRuntimeState>,
    task_id: Option<String>,
) -> Result<Option<AgentTaskSnapshot>, CommandError> {
    Ok(runtime.get_snapshot(task_id.as_deref()))
}

/// Append a non-tool Ask turn into a chat session transcript.
#[tauri::command]
pub fn agent_append_ask_turn(
    db: State<'_, Db>,
    runtime: State<'_, AgentRuntimeState>,
    session_id: String,
    user_text: String,
    answer_text: String,
) -> Result<PersistedAgentSession, CommandError> {
    let user = user_text.trim();
    let answer = answer_text.trim();
    let sid = session_id.trim();
    if user.is_empty() {
        return Err(CommandError::from(AppError::Validation(
            "user_text is required".to_string(),
        )));
    }
    if sid.is_empty() {
        return Err(CommandError::from(AppError::Validation(
            "session_id is required".to_string(),
        )));
    }
    let guard = crate::commands::db_lock::lock_db(&db)?;
    let mut session = load_session(&guard, sid)
        .map_err(CommandError::from)?
        .ok_or_else(|| {
            CommandError::from(AppError::Validation(format!(
                "agent session not found: {sid}"
            )))
        })?;
    append_ask_turn(&guard, &mut session, user, answer).map_err(CommandError::from)?;
    runtime.upsert_session(session);
    load_persisted_session(&guard, sid)
        .map_err(CommandError::from)?
        .ok_or_else(|| {
            CommandError::from(AppError::Internal("session missing after append".into()))
        })
}

/// Notify Runtime after Restore success.
#[tauri::command]
pub fn agent_notify_restore_succeeded(
    db: State<'_, Db>,
    runtime: State<'_, AgentRuntimeState>,
) -> Result<(), CommandError> {
    runtime.on_restore();
    let guard = crate::commands::db_lock::lock_db(&db)?;
    clear_all_sessions(&guard).map_err(CommandError::from)?;
    let id = ensure_default_session(&guard).map_err(CommandError::from)?;
    if let Some(session) = load_session(&guard, &id).map_err(CommandError::from)? {
        runtime.upsert_session(session);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn command_error_maps_agent_codes() {
        assert_eq!(
            CommandError::from(AppError::AgentBudgetExceeded).code,
            "AGENT_BUDGET_EXCEEDED"
        );
        assert_eq!(
            CommandError::from(AppError::AgentCancelled).code,
            "AGENT_CANCELLED"
        );
        assert_eq!(
            CommandError::from(AppError::AgentToolsUnsupported).code,
            "AGENT_TOOLS_UNSUPPORTED"
        );
    }
}
