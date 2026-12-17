/** Matches Rust Agent Task snapshot (Phase 7-E–I). */

export type AgentTaskStatus =
  | "running"
  | "awaiting_confirmation"
  | "succeeded"
  | "failed"
  | "cancelled";

export type AgentJournalEntry =
  | {
      kind: "user_message";
      text: string;
      bound_project_id?: string | null;
      /** Task that owns this turn (rewind → WRITE undo). Absent on older journals. */
      task_id?: string | null;
    }
  | {
      kind: "model_turn";
      round: number;
      content: string | null;
      tool_call_count: number;
      finish_reason: string | null;
    }
  | {
      kind: "tool_call";
      call_id: string;
      tool_id: string;
      arguments: unknown;
    }
  | {
      kind: "tool_result";
      call_id: string;
      tool_id: string;
      ok: boolean;
      payload: unknown;
      /** WRITE/DANGER human summary for chat bubbles (older journals omit this). */
      summary?: string | null;
    }
  | {
      kind: "tool_error";
      call_id: string;
      tool_id: string;
      code: string;
      message: string;
      security: boolean;
    }
  | {
      kind: "final_answer";
      text: string;
      bound_project_id?: string | null;
    }
  | { kind: "task_failed"; code: string; message: string }
  | {
      kind: "proposal_created";
      proposal_id: string;
      tool_id: string;
      risk_tier: string;
      human_summary: string;
    }
  | {
      kind: "proposal_resolved";
      proposal_id: string;
      status: string;
      ok: boolean;
      detail: string | null;
    };

export type AgentSourceRef = {
  kind: string;
  id: string;
  title: string;
  project_id: string;
};

export type AgentRiskTier = "safe" | "write" | "danger" | "forbidden";

export type AgentProposalStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "expired"
  | "executed"
  | "failed"
  | "conflict";

export type AgentProposalView = {
  proposal_id: string;
  tool_id: string;
  risk_tier: AgentRiskTier;
  human_summary: string;
  project_id: string | null;
  preview: unknown;
  status: AgentProposalStatus;
  requires_strong_confirm: boolean;
  expires_at_ms: number | null;
};

export type AgentUndoStatus =
  | "applied"
  | "undone"
  | "expired"
  | "conflict"
  | "kept";

export type AgentAppliedChange = {
  id: string;
  task_id: string;
  session_id: string;
  project_id: string | null;
  tool_id: string;
  summary: string;
  status: AgentUndoStatus;
  created_at: string;
  expires_at: string;
};

export type AgentTaskSnapshot = {
  task_id: string;
  request_id: number;
  session_id: string;
  bound_project_id?: string | null;
  status: AgentTaskStatus;
  journal: AgentJournalEntry[];
  answer: string | null;
  sources: AgentSourceRef[];
  error_code: string | null;
  error_message: string | null;
  model_rounds: number;
  tool_result_bytes: number;
  pending_proposal: AgentProposalView | null;
  applied_changes?: AgentAppliedChange[];
};

export type AgentSessionSummary = {
  id: string;
  title: string;
  updated_at: string;
};

export type PersistedAgentSession = {
  id: string;
  title: string;
  journal: AgentJournalEntry[];
  updated_at: string;
};

export type AgentRewindResult = {
  session: PersistedAgentSession;
  restored_text: string;
  undone_change_count: number;
  undone_changes: AgentAppliedChange[];
};
