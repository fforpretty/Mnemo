import type {
  AgentAppliedChange,
  AgentRewindResult,
  AgentSessionSummary,
  AgentTaskSnapshot,
  PersistedAgentSession,
} from "../types/agent";
import { invokeCommand } from "./tauri";

export function agentListSessions(): Promise<AgentSessionSummary[]> {
  return invokeCommand<AgentSessionSummary[]>("agent_list_sessions");
}

export function agentCreateSession(title?: string): Promise<AgentSessionSummary> {
  return invokeCommand<AgentSessionSummary>("agent_create_session", {
    title: title ?? null,
  });
}

export function agentDeleteSession(sessionId: string): Promise<void> {
  return invokeCommand<void>("agent_delete_session", { sessionId });
}

export function agentGetSession(
  sessionId: string,
): Promise<PersistedAgentSession | null> {
  return invokeCommand<PersistedAgentSession | null>("agent_get_session", {
    sessionId,
  });
}

export function agentEnsureSession(): Promise<PersistedAgentSession> {
  return invokeCommand<PersistedAgentSession>("agent_ensure_session");
}

export function agentStartTask(input: {
  requestId: number;
  sessionId: string;
  userMessage: string;
  focusedChapterIds?: string[];
  allowRelationshipWrites?: boolean;
}): Promise<AgentTaskSnapshot> {
  return invokeCommand<AgentTaskSnapshot>("agent_start_task", {
    requestId: input.requestId,
    sessionId: input.sessionId,
    userMessage: input.userMessage,
    focusedChapterIds: input.focusedChapterIds ?? [],
    allowRelationshipWrites: input.allowRelationshipWrites ?? false,
  });
}

export function agentConfirmProposal(input: {
  proposalId: string;
  strong: boolean;
  approveRemaining?: boolean;
}): Promise<AgentTaskSnapshot> {
  return invokeCommand<AgentTaskSnapshot>("agent_confirm_proposal", {
    proposalId: input.proposalId,
    strong: input.strong,
    approveRemaining: input.approveRemaining ?? false,
  });
}

export function agentRejectProposal(input: {
  proposalId: string;
}): Promise<AgentTaskSnapshot> {
  return invokeCommand<AgentTaskSnapshot>("agent_reject_proposal", {
    proposalId: input.proposalId,
  });
}

export function agentCancelTask(input?: {
  sessionId?: string;
  requestId?: number;
}): Promise<void> {
  return invokeCommand<void>("agent_cancel_task", {
    sessionId: input?.sessionId ?? null,
    requestId: input?.requestId ?? null,
  });
}

export function agentGetTaskSnapshot(input?: {
  taskId?: string;
  sessionId?: string;
}): Promise<AgentTaskSnapshot | null> {
  return invokeCommand<AgentTaskSnapshot | null>("agent_get_task_snapshot", {
    taskId: input?.taskId ?? null,
    sessionId: input?.sessionId ?? null,
  });
}

export function agentAppendAskTurn(input: {
  sessionId: string;
  userText: string;
  answerText: string;
}): Promise<PersistedAgentSession> {
  return invokeCommand<PersistedAgentSession>("agent_append_ask_turn", {
    sessionId: input.sessionId,
    userText: input.userText,
    answerText: input.answerText,
  });
}

export function agentNotifyRestoreSucceeded(): Promise<void> {
  return invokeCommand<void>("agent_notify_restore_succeeded");
}

export function agentListUndoable(input?: {
  sessionId?: string;
}): Promise<AgentAppliedChange[]> {
  return invokeCommand<AgentAppliedChange[]>("agent_list_undoable", {
    sessionId: input?.sessionId ?? null,
  });
}

export function agentUndoChange(input: {
  changeId: string;
}): Promise<AgentAppliedChange> {
  return invokeCommand<AgentAppliedChange>("agent_undo_change", {
    changeId: input.changeId,
  });
}

export function agentUndoTaskChanges(input: {
  taskId: string;
}): Promise<AgentAppliedChange[]> {
  return invokeCommand<AgentAppliedChange[]>("agent_undo_task_changes", {
    taskId: input.taskId,
  });
}

/** Dismiss review strip: mark changes kept (content stays; strip won’t return). */
export function agentKeepChanges(input: {
  changeIds: string[];
}): Promise<AgentAppliedChange[]> {
  return invokeCommand<AgentAppliedChange[]>("agent_keep_changes", {
    changeIds: input.changeIds,
  });
}

/** Truncate journal at a user_message index; undo WRITE for that turn and later. */
export function agentRewindSession(input: {
  sessionId: string;
  journalIndex: number;
}): Promise<AgentRewindResult> {
  return invokeCommand<AgentRewindResult>("agent_rewind_session", {
    sessionId: input.sessionId,
    journalIndex: input.journalIndex,
  });
}
