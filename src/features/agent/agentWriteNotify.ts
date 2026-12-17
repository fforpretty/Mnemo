import type { AgentJournalEntry, AgentTaskSnapshot } from "../../types/agent";
import type { AgentDataChangedDetail } from "./agentDataChanged";
import { isMutatingToolId } from "./agentTranscriptDisplay";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function readString(record: Record<string, unknown> | null, key: string): string | null {
  const value = record?.[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Session snapshots replace `journal` with the full chat history. UI refresh
 * must only consider the current turn (after the last user_message).
 */
export function journalEntriesForCurrentTurn(
  journal: readonly AgentJournalEntry[],
): AgentJournalEntry[] {
  let start = 0;
  for (let i = journal.length - 1; i >= 0; i -= 1) {
    if (journal[i]?.kind === "user_message") {
      start = i;
      break;
    }
  }
  return journal.slice(start);
}

/** True when the journal has a successful WRITE/DANGER tool result. */
export function journalHasMutatingSuccess(
  journal: readonly AgentJournalEntry[],
): boolean {
  return journal.some(
    (entry) =>
      entry.kind === "tool_result" &&
      entry.ok &&
      isMutatingToolId(entry.tool_id),
  );
}

/**
 * Whether Writing/Knowledge surfaces should reload after this snapshot.
 * Prefer journal mutations so refresh is not gated on undo-ledger rows.
 */
export function snapshotNeedsUiRefresh(snap: AgentTaskSnapshot): boolean {
  if ((snap.applied_changes ?? []).some((c) => c.status === "applied")) {
    return true;
  }
  return journalHasMutatingSuccess(journalEntriesForCurrentTurn(snap.journal));
}

/**
 * Build refresh hints from a finished Agent task (WRITE auto-apply journal).
 * Scope comes from this turn + applied_changes — never an older chat turn.
 */
export function detailFromAgentSnapshot(
  snap: AgentTaskSnapshot,
): AgentDataChangedDetail {
  const chapterIds = new Set<string>();
  let projectId: string | null | undefined;
  let lastToolId: string | undefined;

  const turn = journalEntriesForCurrentTurn(snap.journal);
  const toolArgsByCall = new Map<string, Record<string, unknown>>();
  for (const entry of turn) {
    if (entry.kind === "tool_call") {
      const args = asRecord(entry.arguments);
      if (args) {
        toolArgsByCall.set(entry.call_id, args);
      }
    }
  }

  for (const entry of turn) {
    collectFromJournalEntry(entry, toolArgsByCall, chapterIds, (next) => {
      // Latest mutating tool in this turn wins.
      if (next != null) {
        projectId = next;
      }
    }, (toolId) => {
      lastToolId = toolId;
    });
  }

  // This-task undo ledger is authoritative for project scope.
  for (const change of snap.applied_changes ?? []) {
    if (change.status !== "applied" && change.status !== "kept") {
      continue;
    }
    if (change.project_id) {
      projectId = change.project_id;
    }
    lastToolId = change.tool_id;
  }

  const ids = [...chapterIds];
  return {
    toolId: lastToolId,
    projectId: projectId ?? null,
    chapterId: ids.length === 1 ? ids[0] : null,
    chapterIds: ids.length > 0 ? ids : undefined,
  };
}

function collectFromJournalEntry(
  entry: AgentJournalEntry,
  toolArgsByCall: Map<string, Record<string, unknown>>,
  chapterIds: Set<string>,
  setProjectId: (id: string | null) => void,
  setToolId: (toolId: string) => void,
): void {
  if (entry.kind !== "tool_result" || !entry.ok) {
    return;
  }
  if (!isMutatingToolId(entry.tool_id)) {
    return;
  }
  setToolId(entry.tool_id);
  const payload = asRecord(entry.payload);
  const args = toolArgsByCall.get(entry.call_id) ?? null;
  const projectFromPayload = readString(payload, "project_id");
  const projectFromArgs = readString(args, "project_id");
  if (projectFromPayload) {
    setProjectId(projectFromPayload);
  } else if (projectFromArgs) {
    setProjectId(projectFromArgs);
  }
  // Nested project.id (e.g. create_project)
  const nestedProject = asRecord(payload?.project);
  const nestedProjectId = readString(nestedProject, "id");
  if (nestedProjectId) {
    setProjectId(nestedProjectId);
  }
  const chapterFromPayload =
    readString(payload, "chapter_id") ?? readString(args, "chapter_id");
  if (chapterFromPayload) {
    chapterIds.add(chapterFromPayload);
  }
  const chapterList = payload?.chapter_ids;
  if (Array.isArray(chapterList)) {
    for (const id of chapterList) {
      if (typeof id === "string" && id.trim()) {
        chapterIds.add(id.trim());
      }
    }
  }
}
