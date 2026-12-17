import type { AgentJournalEntry } from "../../types/agent";

/** Hide staged-import machine hints appended for the model. */
export function displayUserJournalText(text: string): string {
  return text
    .replace(/\n\n\[[^\]]*(?:staged_import_id|暂存导入)[^\]]*\]\s*$/i, "")
    .trimEnd();
}

/** WRITE + DANGER tools that should appear as durable operation bubbles. */
const MUTATING_TOOL_IDS = new Set([
  "create_project",
  "create_chapter",
  "apply_staged_import",
  "create_tag",
  "rename_tag",
  "rename_chapter",
  "attach_tag_to_entry",
  "detach_tag_from_entry",
  "create_knowledge_type",
  "update_knowledge_entry",
  "create_knowledge_entry",
  "create_relationship",
  "delete_relationship",
  "edit_chapter_content",
  "delete_tag",
  "delete_knowledge_entry",
  "delete_chapter",
  "delete_project",
]);

export function isMutatingToolId(toolId: string): boolean {
  return MUTATING_TOOL_IDS.has(toolId);
}

export function isUserFacingJournalEntry(entry: AgentJournalEntry): boolean {
  if (
    entry.kind === "user_message" ||
    entry.kind === "final_answer" ||
    entry.kind === "task_failed" ||
    entry.kind === "proposal_created" ||
    entry.kind === "proposal_resolved"
  ) {
    return true;
  }
  if (entry.kind === "tool_result" || entry.kind === "tool_error") {
    return isMutatingToolId(entry.tool_id);
  }
  return false;
}

export type TranscriptVisibleRow =
  | { kind: "journal"; journalIndex: number; entry: AgentJournalEntry }
  | {
      kind: "proposal";
      journalIndex: number;
      proposalId: string;
      toolId: string;
      summary: string;
      resolved:
        | {
            status: string;
            ok: boolean;
            detail: string | null;
            journalIndex: number;
          }
        | null;
    };

/**
 * Build chat rows: collapse proposal_created + matching proposal_resolved into
 * one operation bubble so confirm/reject leaves a durable trail.
 */
export function buildTranscriptVisibleRows(
  entries: AgentJournalEntry[],
): TranscriptVisibleRow[] {
  const skip = new Set<number>();
  const rows: TranscriptVisibleRow[] = [];

  for (let index = 0; index < entries.length; index += 1) {
    if (skip.has(index)) {
      continue;
    }
    const entry = entries[index];
    if (!entry || !isUserFacingJournalEntry(entry)) {
      continue;
    }

    if (entry.kind === "proposal_created") {
      let resolved: {
        status: string;
        ok: boolean;
        detail: string | null;
        journalIndex: number;
      } | null = null;
      for (let j = index + 1; j < entries.length; j += 1) {
        const later = entries[j];
        if (
          later?.kind === "proposal_resolved" &&
          later.proposal_id === entry.proposal_id
        ) {
          resolved = {
            status: later.status,
            ok: later.ok,
            detail: later.detail,
            journalIndex: j,
          };
          skip.add(j);
          break;
        }
      }
      rows.push({
        kind: "proposal",
        journalIndex: index,
        proposalId: entry.proposal_id,
        toolId: entry.tool_id,
        summary: entry.human_summary,
        resolved,
      });
      continue;
    }

    if (entry.kind === "proposal_resolved") {
      // Orphan resolve (created missing) — still show.
      rows.push({
        kind: "proposal",
        journalIndex: index,
        proposalId: entry.proposal_id,
        toolId: "",
        summary: entry.detail?.trim() || entry.proposal_id,
        resolved: {
          status: entry.status,
          ok: entry.ok,
          detail: entry.detail,
          journalIndex: index,
        },
      });
      continue;
    }

    // WRITE tool_result that duplicates a just-shown proposal bubble (approve-remaining).
    if (entry.kind === "tool_result" && entry.summary) {
      const prev = rows[rows.length - 1];
      if (
        prev?.kind === "proposal" &&
        prev.toolId === entry.tool_id &&
        prev.summary === entry.summary
      ) {
        continue;
      }
    }

    rows.push({ kind: "journal", journalIndex: index, entry });
  }

  return rows;
}

export type ProposalOutcomeTone = "pending" | "ok" | "error" | "neutral";

export function proposalOutcomeTone(
  resolved: { status: string; ok: boolean } | null,
): ProposalOutcomeTone {
  if (!resolved) {
    return "pending";
  }
  if (resolved.status === "rejected") {
    return "neutral";
  }
  if (resolved.ok || resolved.status === "executed") {
    return "ok";
  }
  return "error";
}
