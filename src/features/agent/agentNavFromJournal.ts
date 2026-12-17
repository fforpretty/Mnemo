import type { AgentJournalEntry } from "../../types/agent";

export type AgentUiNavIntent =
  | { kind: "writing_project"; projectId: string; callId: string }
  | {
      kind: "chapter";
      projectId: string;
      chapterId: string;
      callId: string;
    }
  | {
      kind: "knowledge_entry";
      projectId: string;
      entryId: string;
      callId: string;
    };

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function readString(
  record: Record<string, unknown> | null,
  key: string,
): string | null {
  const value = record?.[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Collect successful UI navigation intents from Agent journal tool results.
 * Returns intents in journal order (oldest first).
 */
export function collectAgentUiNavIntents(
  journal: readonly AgentJournalEntry[],
): AgentUiNavIntent[] {
  const intents: AgentUiNavIntent[] = [];
  for (const entry of journal) {
    if (entry.kind !== "tool_result" || !entry.ok) {
      continue;
    }
    const payload = asRecord(entry.payload);
    const action = readString(payload, "action") ?? entry.tool_id;
    const projectId = readString(payload, "project_id");
    if (!projectId) {
      continue;
    }
    if (action === "open_writing_project" || entry.tool_id === "open_writing_project") {
      intents.push({
        kind: "writing_project",
        projectId,
        callId: entry.call_id,
      });
      continue;
    }
    if (action === "open_chapter" || entry.tool_id === "open_chapter") {
      const chapterId = readString(payload, "chapter_id");
      if (chapterId) {
        intents.push({
          kind: "chapter",
          projectId,
          chapterId,
          callId: entry.call_id,
        });
      }
      continue;
    }
    if (
      action === "open_knowledge_entry" ||
      entry.tool_id === "open_knowledge_entry"
    ) {
      const entryId = readString(payload, "entry_id");
      if (entryId) {
        intents.push({
          kind: "knowledge_entry",
          projectId,
          entryId,
          callId: entry.call_id,
        });
      }
    }
  }
  return intents;
}
