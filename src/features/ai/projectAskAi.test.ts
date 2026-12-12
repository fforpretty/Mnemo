import { beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleState } from "../../i18n";
import {
  canStartSourceNavigation,
  canSubmitAskAi,
  exclusiveHeaderDialogState,
  formatAskAiNavErrorKind,
  isProjectWorkspaceActionAvailable,
  navigateAskAiSource,
  resolveAskAiSourceNavigation,
  shouldApplyAskAiResult,
  sourceTypeLabel,
} from "./projectAskAi";

beforeEach(() => {
  setLocaleState("en-US");
});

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
    expect(sourceTypeLabel("chapter", "en-US")).toBe("Chapter");
    expect(sourceTypeLabel("knowledge_entry", "en-US")).toBe("Knowledge");
    expect(sourceTypeLabel("chapter", "zh-Hans")).toBe("章节");
    expect(sourceTypeLabel("knowledge_entry", "zh-Hans")).toBe("知识");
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

    expect(result).toEqual({ ok: true, errorKind: null });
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

    expect(result).toEqual({ ok: true, errorKind: null });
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

    expect(result).toEqual({ ok: false, errorKind: "unknownSource" });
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

    expect(result).toEqual({ ok: false, errorKind: "chapter" });
  });
});

describe("formatAskAiNavErrorKind", () => {
  it("formats nav kinds in both locales without storing English", () => {
    expect(formatAskAiNavErrorKind("chapter", "en-US")).toMatch(/chapter/i);
    expect(formatAskAiNavErrorKind("chapter", "zh-Hans")).toMatch(/章节/);
    expect(formatAskAiNavErrorKind("unknownSource", "zh-Hans")).toBe(
      "无法打开此来源类型。",
    );
  });
});


