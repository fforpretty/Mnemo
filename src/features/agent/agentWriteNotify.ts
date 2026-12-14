import type { AgentJournalEntry, AgentTaskSnapshot } from "../../types/agent";
import type { AgentDataChangedDetail } from "./agentDataChanged";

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
 * Build refresh hints from a finished Agent task (WRITE auto-apply journal).
 */
export function detailFromAgentSnapshot(
  snap: AgentTaskSnapshot,
): AgentDataChangedDetail {
  const chapterIds = new Set<string>();
  let projectId: string | null | undefined;
  let lastToolId: string | undefined;

  const toolArgsByCall = new Map<string, Record<string, unknown>>();
  for (const entry of snap.journal) {
    if (entry.kind === "tool_call") {
      const args = asRecord(entry.arguments);
      if (args) {
        toolArgsByCall.set(entry.call_id, args);
      }
    }
  }

  for (const entry of snap.journal) {
    collectFromJournalEntry(entry, toolArgsByCall, chapterIds, (next) => {
      if (projectId == null && next != null) {
        projectId = next;
      }
    }, (toolId) => {
      lastToolId = toolId;
    });
  }

  for (const change of snap.applied_changes ?? []) {
    if (change.project_id) {
      projectId = projectId ?? change.project_id;
    }
    lastToolId = lastToolId ?? change.tool_id;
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
  setToolId(entry.tool_id);
  const payload = asRecord(entry.payload);
  const args = toolArgsByCall.get(entry.call_id) ?? null;
  const projectFromArgs = readString(args, "project_id");
  if (projectFromArgs) {
    setProjectId(projectFromArgs);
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
