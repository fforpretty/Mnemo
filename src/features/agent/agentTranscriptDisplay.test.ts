import { describe, expect, it } from "vitest";
import type { AgentJournalEntry } from "../../types/agent";
import {
  buildTranscriptVisibleRows,
  displayUserJournalText,
  isUserFacingJournalEntry,
  proposalOutcomeTone,
} from "./agentTranscriptDisplay";

describe("displayUserJournalText", () => {
  it("strips staged import trailer", () => {
    expect(
      displayUserJournalText(
        'Hello\n\n[Staged import "x" with staged_import_id=abc (~12 chars).]',
      ),
    ).toBe("Hello");
  });

  it("keeps ordinary text", () => {
    expect(displayUserJournalText("just a question")).toBe("just a question");
  });
});

describe("isUserFacingJournalEntry", () => {
  it("shows mutating tool results and proposals", () => {
    expect(
      isUserFacingJournalEntry({
        kind: "tool_result",
        call_id: "1",
        tool_id: "delete_project",
        ok: true,
        payload: {},
      }),
    ).toBe(true);
    expect(
      isUserFacingJournalEntry({
        kind: "tool_result",
        call_id: "1",
        tool_id: "rename_chapter",
        ok: true,
        payload: {},
        summary: 'Rename chapter "A" → "B"',
      }),
    ).toBe(true);
    expect(
      isUserFacingJournalEntry({
        kind: "tool_result",
        call_id: "1",
        tool_id: "search_project",
        ok: true,
        payload: {},
      }),
    ).toBe(false);
    expect(
      isUserFacingJournalEntry({
        kind: "proposal_created",
        proposal_id: "p1",
        tool_id: "delete_project",
        risk_tier: "danger",
        human_summary: "Delete 曙光",
      }),
    ).toBe(true);
  });
});

describe("buildTranscriptVisibleRows", () => {
  it("collapses proposal created + resolved into one row", () => {
    const entries: AgentJournalEntry[] = [
      { kind: "user_message", text: "delete it" },
      {
        kind: "proposal_created",
        proposal_id: "p1",
        tool_id: "delete_project",
        risk_tier: "danger",
        human_summary: 'Delete project "曙光"',
      },
      {
        kind: "proposal_resolved",
        proposal_id: "p1",
        status: "executed",
        ok: true,
        detail: "ok",
      },
      { kind: "final_answer", text: "Deleted." },
    ];
    const rows = buildTranscriptVisibleRows(entries);
    expect(rows).toHaveLength(3);
    expect(rows[1]).toMatchObject({
      kind: "proposal",
      summary: 'Delete project "曙光"',
      resolved: { status: "executed", ok: true },
    });
  });

  it("keeps pending proposal when unresolved", () => {
    const entries: AgentJournalEntry[] = [
      {
        kind: "proposal_created",
        proposal_id: "p1",
        tool_id: "delete_tag",
        risk_tier: "danger",
        human_summary: "Delete tag x",
      },
    ];
    const rows = buildTranscriptVisibleRows(entries);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: "proposal",
      resolved: null,
    });
  });

  it("dedupes write tool_result that mirrors proposal summary", () => {
    const entries: AgentJournalEntry[] = [
      {
        kind: "proposal_created",
        proposal_id: "p1",
        tool_id: "delete_tag",
        risk_tier: "danger",
        human_summary: "Delete tag x",
      },
      {
        kind: "proposal_resolved",
        proposal_id: "p1",
        status: "executed",
        ok: true,
        detail: null,
      },
      {
        kind: "tool_result",
        call_id: "c1",
        tool_id: "delete_tag",
        ok: true,
        payload: {},
        summary: "Delete tag x",
      },
    ];
    const rows = buildTranscriptVisibleRows(entries);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe("proposal");
  });
});

describe("proposalOutcomeTone", () => {
  it("maps statuses", () => {
    expect(proposalOutcomeTone(null)).toBe("pending");
    expect(proposalOutcomeTone({ status: "executed", ok: true })).toBe("ok");
    expect(proposalOutcomeTone({ status: "rejected", ok: false })).toBe(
      "neutral",
    );
    expect(proposalOutcomeTone({ status: "failed", ok: false })).toBe("error");
  });
});
