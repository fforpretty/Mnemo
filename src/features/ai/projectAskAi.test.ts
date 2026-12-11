import { describe, expect, it, vi } from "vitest";
import {
  canStartSourceNavigation,
  canSubmitAskAi,
  exclusiveHeaderDialogState,
  isProjectWorkspaceActionAvailable,
  navigateAskAiSource,
  resolveAskAiSourceNavigation,
  shouldApplyAskAiResult,
  sourceTypeLabel,
} from "./projectAskAi";

describe("isProjectWorkspaceActionAvailable", () => {
  it("matches Search/Ask AI gate: writing/knowledge with a project id", () => {
    expect(isProjectWorkspaceActionAvailable("writing", "p-1")).toBe(true);
    expect(isProjectWorkspaceActionAvailable("knowledge", "p-1")).toBe(true);
    expect(isProjectWorkspaceActionAvailable("home", "p-1")).toBe(false);
    expect(isProjectWorkspaceActionAvailable("settings", "p-1")).toBe(false);
    expect(isProjectWorkspaceActionAvailable("writing", null)).toBe(false);
    expect(isProjectWorkspaceActionAvailable("knowledge", null)).toBe(false);
  });
});

describe("canSubmitAskAi", () => {
  it("requires a non-empty trimmed question and idle loading", () => {
    expect(canSubmitAskAi("hello", false)).toBe(true);
    expect(canSubmitAskAi("  hello  ", false)).toBe(true);
    expect(canSubmitAskAi("", false)).toBe(false);
    expect(canSubmitAskAi("   ", false)).toBe(false);
    expect(canSubmitAskAi("hello", true)).toBe(false);
  });
});

describe("shouldApplyAskAiResult", () => {
  it("accepts only the latest matching request for the same project", () => {
    expect(
      shouldApplyAskAiResult({
        requestId: 2,
        currentRequestId: 2,
        requestProjectId: "p-a",
        currentProjectId: "p-a",
      }),
    ).toBe(true);
  });

  it("rejects a late response after a newer request (A then B, A arrives last)", () => {
    expect(
      shouldApplyAskAiResult({
        requestId: 1,
        currentRequestId: 2,
        requestProjectId: "p-a",
        currentProjectId: "p-a",
      }),
    ).toBe(false);
  });

  it("rejects a late response after projectId changes", () => {
    expect(
      shouldApplyAskAiResult({
        requestId: 3,
        currentRequestId: 3,
        requestProjectId: "p-old",
        currentProjectId: "p-new",
      }),
    ).toBe(false);
  });

  it("rejects after unmount invalidation (request id bumped)", () => {
    expect(
      shouldApplyAskAiResult({
        requestId: 5,
        currentRequestId: 6,
        requestProjectId: "p-a",
        currentProjectId: "p-a",
      }),
    ).toBe(false);
  });
});

describe("sourceTypeLabel", () => {
  it("maps backend source types to readable labels", () => {
    expect(sourceTypeLabel("chapter")).toBe("Chapter");
    expect(sourceTypeLabel("knowledge_entry")).toBe("Knowledge");
  });
});

describe("exclusiveHeaderDialogState", () => {
  it("keeps Search and Ask AI mutually exclusive", () => {
    expect(exclusiveHeaderDialogState("search")).toEqual({
      searchOpen: true,
      askAiOpen: false,
    });
    expect(exclusiveHeaderDialogState("askAi")).toEqual({
      searchOpen: false,
      askAiOpen: true,
    });
  });
});

describe("resolveAskAiSourceNavigation", () => {
  it("branches known source types and rejects unknown types", () => {
    expect(
      resolveAskAiSourceNavigation({
        source_type: "chapter",
        source_id: "c1",
      }),
    ).toEqual({ kind: "chapter", sourceId: "c1" });
    expect(
      resolveAskAiSourceNavigation({
        source_type: "knowledge_entry",
        source_id: "e1",
      }),
    ).toEqual({ kind: "knowledge_entry", sourceId: "e1" });
    expect(
      resolveAskAiSourceNavigation({
        source_type: "mystery",
        source_id: "x1",
      }),
    ).toEqual({ kind: "unknown", sourceId: "x1", sourceType: "mystery" });
  });
});

describe("canStartSourceNavigation", () => {
  it("blocks while asking or while another source is opening", () => {
    expect(
      canStartSourceNavigation({
        askLoading: false,
        navigatingSourceId: null,
      }),
    ).toBe(true);
    expect(
      canStartSourceNavigation({
        askLoading: true,
        navigatingSourceId: null,
      }),
    ).toBe(false);
    expect(
      canStartSourceNavigation({
        askLoading: false,
        navigatingSourceId: "chapter:c1",
      }),
    ).toBe(false);
  });
});

describe("navigateAskAiSource", () => {
  it("opens chapters with the dialog projectId and reports success", async () => {
    const onOpenChapter = vi.fn(async () => true);
    const onOpenKnowledgeEntry = vi.fn(async () => true);

    const result = await navigateAskAiSource({
      source: {
        source_type: "chapter",
        source_id: "c1",
      },
      projectId: "p-dialog",
      onOpenChapter,
      onOpenKnowledgeEntry,
    });

    expect(result).toEqual({ ok: true, error: null });
    expect(onOpenChapter).toHaveBeenCalledWith("p-dialog", "c1");
    expect(onOpenKnowledgeEntry).not.toHaveBeenCalled();
  });

  it("opens knowledge entries with the dialog projectId", async () => {
    const onOpenChapter = vi.fn(async () => true);
    const onOpenKnowledgeEntry = vi.fn(async () => true);

    const result = await navigateAskAiSource({
      source: {
        source_type: "knowledge_entry",
        source_id: "e1",
      },
      projectId: "p-dialog",
      onOpenChapter,
      onOpenKnowledgeEntry,
    });

    expect(result).toEqual({ ok: true, error: null });
    expect(onOpenKnowledgeEntry).toHaveBeenCalledWith("p-dialog", "e1");
    expect(onOpenChapter).not.toHaveBeenCalled();
  });

  it("does not call openers for unknown source types", async () => {
    const onOpenChapter = vi.fn(async () => true);
    const onOpenKnowledgeEntry = vi.fn(async () => true);

    const result = await navigateAskAiSource({
      source: {
        source_type: "mystery",
        source_id: "x1",
      },
      projectId: "p-dialog",
      onOpenChapter,
      onOpenKnowledgeEntry,
    });

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/cannot be opened/i);
    expect(onOpenChapter).not.toHaveBeenCalled();
    expect(onOpenKnowledgeEntry).not.toHaveBeenCalled();
  });

  it("maps opener false (leave-guard cancel / busy) to failure without inventing success", async () => {
    const onOpenChapter = vi.fn(async () => false);
    const result = await navigateAskAiSource({
      source: {
        source_type: "chapter",
        source_id: "c1",
      },
      projectId: "p-dialog",
      onOpenChapter,
      onOpenKnowledgeEntry: vi.fn(async () => true),
    });

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/could not open this chapter/i);
    expect(result.error).toMatch(/unsaved edits/i);
  });
});


