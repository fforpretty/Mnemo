import { describe, expect, it } from "vitest";
import type { AgentTaskSnapshot } from "../../types/agent";
import { shouldReloadOpenProjectSurface } from "./agentDataChanged";
import {
  detailFromAgentSnapshot,
  journalEntriesForCurrentTurn,
  journalHasMutatingSuccess,
  snapshotNeedsUiRefresh,
} from "./agentWriteNotify";

function baseSnap(
  overrides: Partial<AgentTaskSnapshot> = {},
): AgentTaskSnapshot {
  return {
    task_id: "t1",
    request_id: 1,
    session_id: "s1",
    status: "succeeded",
    journal: [],
    answer: null,
    sources: [],
    error_code: null,
    error_message: null,
    model_rounds: 1,
    tool_result_bytes: 0,
    pending_proposal: null,
    applied_changes: [],
    ...overrides,
  };
}

describe("detailFromAgentSnapshot", () => {
  it("extracts chapter and project from edit_chapter_content journal", () => {
    const detail = detailFromAgentSnapshot(
      baseSnap({
        journal: [
          {
            kind: "tool_call",
            call_id: "c1",
            tool_id: "edit_chapter_content",
            arguments: { project_id: "p1", chapter_id: "ch1", after: "x" },
          },
          {
            kind: "tool_result",
            call_id: "c1",
            tool_id: "edit_chapter_content",
            ok: true,
            payload: { ok: true, chapter_id: "ch1" },
          },
        ],
        applied_changes: [
          {
            id: "u1",
            task_id: "t1",
            session_id: "s1",
            project_id: "p1",
            tool_id: "edit_chapter_content",
            summary: "Edit",
            status: "applied",
            created_at: "",
            expires_at: "",
          },
        ],
      }),
    );
    expect(detail.projectId).toBe("p1");
    expect(detail.chapterId).toBe("ch1");
    expect(detail.chapterIds).toEqual(["ch1"]);
    expect(detail.toolId).toBe("edit_chapter_content");
  });

  it("reads project_id from rename_chapter payload without tool_call args", () => {
    const detail = detailFromAgentSnapshot(
      baseSnap({
        journal: [
          {
            kind: "tool_result",
            call_id: "c1",
            tool_id: "rename_chapter",
            ok: true,
            payload: {
              ok: true,
              project_id: "p9",
              chapter_id: "ch9",
              title: "New",
            },
          },
        ],
      }),
    );
    expect(detail.projectId).toBe("p9");
    expect(detail.chapterId).toBe("ch9");
    expect(detail.toolId).toBe("rename_chapter");
  });
});

describe("journalEntriesForCurrentTurn", () => {
  it("keeps only the last user turn", () => {
    const turn = journalEntriesForCurrentTurn([
      { kind: "user_message", text: "old" },
      {
        kind: "tool_result",
        call_id: "c0",
        tool_id: "create_project",
        ok: true,
        payload: { project: { id: "p-old" } },
      },
      { kind: "user_message", text: "new" },
      {
        kind: "tool_result",
        call_id: "c1",
        tool_id: "apply_staged_import",
        ok: true,
        payload: { project_id: "p-new", chapter_ids: ["ch1"] },
      },
    ]);
    expect(turn).toHaveLength(2);
    expect(turn[0]).toMatchObject({ kind: "user_message", text: "new" });
  });
});

describe("snapshotNeedsUiRefresh", () => {
  it("detects mutating success without undo ledger rows", () => {
    const snap = baseSnap({
      journal: [
        {
          kind: "tool_result",
          call_id: "c1",
          tool_id: "rename_chapter",
          ok: true,
          payload: { ok: true, project_id: "p1", chapter_id: "ch1" },
        },
      ],
      applied_changes: [],
    });
    expect(journalHasMutatingSuccess(snap.journal)).toBe(true);
    expect(snapshotNeedsUiRefresh(snap)).toBe(true);
  });

  it("ignores older-turn mutations when this turn is read-only", () => {
    const snap = baseSnap({
      journal: [
        { kind: "user_message", text: "old write" },
        {
          kind: "tool_result",
          call_id: "c0",
          tool_id: "create_chapter",
          ok: true,
          payload: { project_id: "p1", chapter_id: "ch0" },
        },
        { kind: "user_message", text: "just asking" },
        {
          kind: "tool_result",
          call_id: "c1",
          tool_id: "search_project",
          ok: true,
          payload: { hits: [] },
        },
      ],
      applied_changes: [],
    });
    expect(snapshotNeedsUiRefresh(snap)).toBe(false);
  });

  it("ignores read-only tool results", () => {
    const snap = baseSnap({
      journal: [
        {
          kind: "tool_result",
          call_id: "c1",
          tool_id: "search_project",
          ok: true,
          payload: { hits: [] },
        },
      ],
    });
    expect(snapshotNeedsUiRefresh(snap)).toBe(false);
  });
});

describe("detailFromAgentSnapshot current-turn scope", () => {
  it("uses this-turn project, not an older journal project", () => {
    const detail = detailFromAgentSnapshot(
      baseSnap({
        journal: [
          { kind: "user_message", text: "old" },
          {
            kind: "tool_result",
            call_id: "c0",
            tool_id: "create_project",
            ok: true,
            payload: { project: { id: "p-old" } },
          },
          { kind: "user_message", text: "import" },
          {
            kind: "tool_call",
            call_id: "c1",
            tool_id: "apply_staged_import",
            arguments: { project_id: "p-new", volume_id: "v1" },
          },
          {
            kind: "tool_result",
            call_id: "c1",
            tool_id: "apply_staged_import",
            ok: true,
            payload: {
              ok: true,
              project_id: "p-new",
              chapter_ids: ["ch-new"],
            },
          },
        ],
        applied_changes: [
          {
            id: "u1",
            task_id: "t1",
            session_id: "s1",
            project_id: "p-new",
            tool_id: "apply_staged_import",
            summary: "Import",
            status: "applied",
            created_at: "",
            expires_at: "",
          },
        ],
      }),
    );
    expect(detail.projectId).toBe("p-new");
    expect(detail.chapterIds).toEqual(["ch-new"]);
  });
});

describe("shouldReloadOpenProjectSurface", () => {
  it("reloads same project and unknown project scope", () => {
    expect(shouldReloadOpenProjectSurface({ projectId: "p1" }, "p1")).toBe(
      true,
    );
    expect(shouldReloadOpenProjectSurface({}, "p1")).toBe(true);
    expect(shouldReloadOpenProjectSurface({ projectId: null }, "p1")).toBe(
      true,
    );
  });

  it("skips other projects", () => {
    expect(shouldReloadOpenProjectSurface({ projectId: "p2" }, "p1")).toBe(
      false,
    );
  });
});
