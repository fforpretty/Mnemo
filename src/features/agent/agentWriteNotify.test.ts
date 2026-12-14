import { describe, expect, it } from "vitest";
import type { AgentTaskSnapshot } from "../../types/agent";
import { shouldReloadOpenProjectSurface } from "./agentDataChanged";
import { detailFromAgentSnapshot } from "./agentWriteNotify";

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
