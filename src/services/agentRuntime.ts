import type { AgentTaskSnapshot, PersistedAgentSession } from "../types/agent";
import { invokeCommand } from "./tauri";

export function agentStartTask(input: {
  requestId: number;
  boundProjectId: string | null;
  userMessage: string;
}): Promise<AgentTaskSnapshot> {
  return invokeCommand<AgentTaskSnapshot>("agent_start_task", {
    requestId: input.requestId,
    boundProjectId: input.boundProjectId,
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

export function agentCancelTask(requestId?: number): Promise<void> {
  return invokeCommand<void>("agent_cancel_task", {
    requestId: requestId ?? null,
  });
}

export function agentGetTaskSnapshot(
  taskId?: string,
): Promise<AgentTaskSnapshot | null> {
  return invokeCommand<AgentTaskSnapshot | null>("agent_get_task_snapshot", {
    taskId: taskId ?? null,
  });
}

export function agentLoadPersistedSession(): Promise<PersistedAgentSession | null> {
  return invokeCommand<PersistedAgentSession | null>(
    "agent_load_persisted_session",
  );
}

export function agentClearPersistedSession(): Promise<void> {
  return invokeCommand<void>("agent_clear_persisted_session");
}

export function agentAppendAskTurn(input: {
  userText: string;
  answerText: string;
  boundProjectId: string | null;
}): Promise<PersistedAgentSession> {
  return invokeCommand<PersistedAgentSession>("agent_append_ask_turn", {
    userText: input.userText,
    answerText: input.answerText,
    boundProjectId: input.boundProjectId,
  });
}

export function agentNotifyBindCleared(): Promise<void> {
  return invokeCommand<void>("agent_notify_bind_cleared");
}

export function agentNotifyRestoreSucceeded(): Promise<void> {
  return invokeCommand<void>("agent_notify_restore_succeeded");
}
