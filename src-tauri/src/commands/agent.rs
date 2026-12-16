//! Tauri IPC for the Agent Runtime (multi-session chats).

use tauri::{AppHandle, Manager, State};

use crate::ai::agent::{
    append_ask_turn, clear_all_sessions, confirm_proposal, create_session, delete_session,
    ensure_default_session, keep_changes, list_sessions, list_undoable, load_persisted_session,
    load_session, reject_proposal, rewind_session, run_agent_task, undo_one, undo_task,
    AgentRewindResult, AgentRuntimeState, AgentSessionSummary, AgentTaskSnapshot,
    AppliedChangeView, PersistedAgentSession, StartAgentTaskInput,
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

/// Long-running Agent loop: async + spawn_blocking so the WebView stays interactive.
#[tauri::command]
pub async fn agent_start_task(
    app: AppHandle,
    request_id: i64,
    session_id: String,
    user_message: String,
    focused_chapter_ids: Option<Vec<String>>,
    allow_relationship_writes: Option<bool>,
) -> Result<AgentTaskSnapshot, CommandError> {
    let focused = focused_chapter_ids.unwrap_or_default();
    let allow_rels = allow_relationship_writes.unwrap_or(false);
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<Db>();
        let credentials = app.state::<CredentialStore>();
        let runtime = app.state::<AgentRuntimeState>();
        run_agent_task(
            db.inner(),
            credentials.inner(),
            runtime.inner(),
            StartAgentTaskInput {
                request_id,
                session_id,
                user_message,
                focused_chapter_ids: focused,
                allow_relationship_writes: allow_rels,
            },
        )
    })
    .await
    .map_err(|e| CommandError::from(AppError::Internal(format!("agent task join failed: {e}"))))?;
    joined.map_err(CommandError::from)
}

#[tauri::command]
pub async fn agent_confirm_proposal(
    app: AppHandle,
    proposal_id: String,
    strong: bool,
    approve_remaining: Option<bool>,
) -> Result<AgentTaskSnapshot, CommandError> {
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<Db>();
        let credentials = app.state::<CredentialStore>();
        let runtime = app.state::<AgentRuntimeState>();
        confirm_proposal(
            db.inner(),
            credentials.inner(),
            runtime.inner(),
            &proposal_id,
            strong,
            approve_remaining.unwrap_or(false),
        )
    })
    .await
    .map_err(|e| {
        CommandError::from(AppError::Internal(format!("agent confirm join failed: {e}")))
    })?;
    joined.map_err(CommandError::from)
}

#[tauri::command]
pub async fn agent_reject_proposal(
    app: AppHandle,
    proposal_id: String,
) -> Result<AgentTaskSnapshot, CommandError> {
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<Db>();
        let credentials = app.state::<CredentialStore>();
        let runtime = app.state::<AgentRuntimeState>();
        reject_proposal(db.inner(), credentials.inner(), runtime.inner(), &proposal_id)
    })
    .await
    .map_err(|e| {
        CommandError::from(AppError::Internal(format!("agent reject join failed: {e}")))
    })?;
    joined.map_err(CommandError::from)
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
    session_id: Option<String>,
) -> Result<Option<AgentTaskSnapshot>, CommandError> {
    if let Some(sid) = session_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        return Ok(runtime.get_snapshot_for_session(sid));
    }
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

/// List undoable WRITE changes (session-scoped when session_id is set).
#[tauri::command]
pub fn agent_list_undoable(
    db: State<'_, Db>,
    session_id: Option<String>,
) -> Result<Vec<AppliedChangeView>, CommandError> {
    let guard = crate::commands::db_lock::lock_db(&db)?;
    let sid = session_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let entries = list_undoable(&guard, sid).map_err(CommandError::from)?;
    Ok(entries.iter().map(AppliedChangeView::from).collect())
}

/// Undo a single WRITE change by ledger id.
#[tauri::command]
pub fn agent_undo_change(
    db: State<'_, Db>,
    change_id: String,
) -> Result<AppliedChangeView, CommandError> {
    let id = change_id.trim();
    if id.is_empty() {
        return Err(CommandError::from(AppError::Validation(
            "change_id is required".into(),
        )));
    }
    let guard = crate::commands::db_lock::lock_db(&db)?;
    undo_one(&guard, id).map_err(CommandError::from)
}

/// Undo all still-applied WRITE changes for a task (newest first).
#[tauri::command]
pub fn agent_undo_task_changes(
    db: State<'_, Db>,
    task_id: String,
) -> Result<Vec<AppliedChangeView>, CommandError> {
    let id = task_id.trim();
    if id.is_empty() {
        return Err(CommandError::from(AppError::Validation(
            "task_id is required".into(),
        )));
    }
    let guard = crate::commands::db_lock::lock_db(&db)?;
    undo_task(&guard, id).map_err(CommandError::from)
}

/// Dismiss the review strip: mark changes kept (content stays; strip will not return).
#[tauri::command]
pub fn agent_keep_changes(
    db: State<'_, Db>,
    change_ids: Vec<String>,
) -> Result<Vec<AppliedChangeView>, CommandError> {
    if change_ids.is_empty() {
        return Ok(Vec::new());
    }
    let guard = crate::commands::db_lock::lock_db(&db)?;
    keep_changes(&guard, &change_ids).map_err(CommandError::from)
}

/// Truncate chat journal at a user_message index; undo WRITE for that turn and later turns.
#[tauri::command]
pub fn agent_rewind_session(
    db: State<'_, Db>,
    runtime: State<'_, AgentRuntimeState>,
    session_id: String,
    journal_index: u32,
) -> Result<AgentRewindResult, CommandError> {
    let id = session_id.trim();
    if id.is_empty() {
        return Err(CommandError::from(AppError::Validation(
            "session_id is required".into(),
        )));
    }
    runtime.cancel_session(id);
    runtime.clear_pending_session(id);
    let guard = crate::commands::db_lock::lock_db(&db)?;
    let (session, result) =
        rewind_session(&guard, id, journal_index as usize).map_err(CommandError::from)?;
    runtime.upsert_session(session);
    Ok(result)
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
