import { describe, expect, it, vi } from "vitest";
import { AppError, isProjectNotFoundError } from "../../services/errors";
import {
  applyBoundProjectIdChange,
  createInitialGlobalTranscript,
  projectRequestScope,
  shouldApplyAgentResult,
} from "./agentWorkspaceLogic";
import { notifyAppAfterProjectNotFound } from "./projectNotFoundNotify";

describe("isProjectNotFoundError / notifyAppAfterProjectNotFound (C2-B4-B3)", () => {
  it("NOT_FOUND notifies App with failed project id", () => {
    expect(isProjectNotFoundError(new AppError("NOT_FOUND", "gone"))).toBe(
      true,
    );
    const onProjectNotFound = vi.fn();
    notifyAppAfterProjectNotFound({
      error: new AppError("NOT_FOUND", "project missing"),
      projectId: "A",
      onProjectNotFound,
    });
    expect(onProjectNotFound).toHaveBeenCalledTimes(1);
    expect(onProjectNotFound).toHaveBeenCalledWith("A");
  });

  it("DATABASE_UNAVAILABLE and other codes do not notify", () => {
    const codes = [
      "DATABASE_UNAVAILABLE",
      "DATABASE",
      "IO",
      "INTERNAL",
      "INVOKE_FAILED",
      "VALIDATION",
    ] as const;
    for (const code of codes) {
      expect(isProjectNotFoundError(new AppError(code, "x"))).toBe(false);
      const onProjectNotFound = vi.fn();
      notifyAppAfterProjectNotFound({
        error: new AppError(code, "x"),
        projectId: "A",
        onProjectNotFound,
      });
      expect(onProjectNotFound).not.toHaveBeenCalled();
    }
  });

  it("Tauri-shaped { code: NOT_FOUND } is recognized", () => {
    expect(isProjectNotFoundError({ code: "NOT_FOUND", message: "x" })).toBe(
      true,
    );
  });

  it("Agent metadata gate: stale A NOT_FOUND must not apply after switch to B", () => {
    const scopeA = projectRequestScope("A");
    const scopeB = projectRequestScope("B");
    expect(
      shouldApplyAgentResult({
        requestId: 1,
        currentRequestId: 2,
        requestScope: scopeA,
        currentScope: scopeB,
      }),
    ).toBe(false);
  });

  it("archived project is not treated as NOT_FOUND for binding clear", () => {
    // Archive keeps the row; getProject succeeds. No NOT_FOUND → no notify.
    const onProjectNotFound = vi.fn();
    notifyAppAfterProjectNotFound({
      error: null,
      projectId: "A",
      onProjectNotFound,
    });
    expect(isProjectNotFoundError(null)).toBe(false);
    expect(onProjectNotFound).not.toHaveBeenCalled();

    // Bound stays A; Project Results / Global Transcript retained.
    const global = createInitialGlobalTranscript();
    const applied = applyBoundProjectIdChange({
      previousBoundProjectId: "A",
      nextBoundProjectId: "A",
      globalTranscript: global,
      projectResults: {
        query: "archived-ok",
        hasSearched: true,
        hasAsked: false,
        searchLoading: false,
        askLoading: false,
      },
    });
    expect(applied.didResetProjectResults).toBe(false);
    expect(applied.globalTranscript.clearEpoch).toBe(0);
  });
});
