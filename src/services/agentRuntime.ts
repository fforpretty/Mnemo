import type {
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
}): Promise<AgentTaskSnapshot> {
  return invokeCommand<AgentTaskSnapshot>("agent_start_task", {
    requestId: input.requestId,
    sessionId: input.sessionId,
    userMessage: input.userMessage,
  });
}

export function agentConfirmProposal(input: {
  proposalId: string;
  strong: boolean;
}): Promise<AgentTaskSnapshot> {
  return invokeCommand<AgentTaskSnapshot>("agent_confirm_proposal", {
    proposalId: input.proposalId,
    strong: input.strong,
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

export function agentGetTaskSnapshot(
  taskId?: string,
): Promise<AgentTaskSnapshot | null> {
  return invokeCommand<AgentTaskSnapshot | null>("agent_get_task_snapshot", {
    taskId: taskId ?? null,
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
