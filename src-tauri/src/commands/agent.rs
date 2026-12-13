//! Tauri IPC for the Agent Runtime (Phase 7-E–I).

use tauri::State;

use crate::ai::agent::{
    clear_session, confirm_proposal, load_persisted_session, reject_proposal, run_agent_task,
    AgentRuntimeState, AgentTaskSnapshot, PersistedAgentSession, StartAgentTaskInput,
};
use crate::db::Db;
use crate::error::{AppError, CommandError};
use crate::services::credential_store::CredentialStore;

#[tauri::command]
pub fn agent_start_task(
    db: State<'_, Db>,
    credentials: State<'_, CredentialStore>,
    runtime: State<'_, AgentRuntimeState>,
    request_id: i64,
    bound_project_id: Option<String>,
    user_message: String,
) -> Result<AgentTaskSnapshot, CommandError> {
    let snap = run_agent_task(
        &db,
        credentials.inner(),
        &runtime,
        StartAgentTaskInput {
            request_id,
            bound_project_id,
            user_message,
        },
    )?;
    // Failed tasks still return a snapshot for UI; only transport/setup errors use Err.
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
    request_id: Option<i64>,
) -> Result<(), CommandError> {
    if let Some(id) = request_id {
        let _ = runtime.cancel_if_request(id);
    } else {
        runtime.cancel_active();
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

#[tauri::command]
pub fn agent_load_persisted_session(
    db: State<'_, Db>,
) -> Result<Option<PersistedAgentSession>, CommandError> {
    let guard = crate::commands::db_lock::lock_db(&db)?;
    load_persisted_session(&guard).map_err(CommandError::from)
}

#[tauri::command]
pub fn agent_clear_persisted_session(
    db: State<'_, Db>,
    runtime: State<'_, AgentRuntimeState>,
) -> Result<(), CommandError> {
    let guard = crate::commands::db_lock::lock_db(&db)?;
    clear_session(&guard)?;
    drop(guard);
    runtime.on_restore();
    Ok(())
}

/// Notify Runtime that Agent bind cleared / changed (abandon in-flight).
#[tauri::command]
pub fn agent_notify_bind_cleared(
    runtime: State<'_, AgentRuntimeState>,
) -> Result<(), CommandError> {
    runtime.on_bind_changed();
    Ok(())
}

/// Notify Runtime after Restore success.
#[tauri::command]
pub fn agent_notify_restore_succeeded(
    runtime: State<'_, AgentRuntimeState>,
) -> Result<(), CommandError> {
    runtime.on_restore();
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
