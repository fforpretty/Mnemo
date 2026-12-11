import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "./errors";
import type { SearchHit } from "./search";

const invoke = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));

import { searchProject } from "./search";

const sampleHits: SearchHit[] = [
  {
    kind: "chapter",
    id: "ch-1",
    project_id: "p-1",
    volume_id: "v-1",
    title: "Opening",
    matched_fields: ["title"],
  },
  {
    kind: "knowledge_entry",
    id: "ke-1",
    project_id: "p-1",
    type_id: "t-1",
    name: "Hero",
    summary: "main",
    matched_fields: ["name", "summary"],
  },
];

describe("searchProject invoke contract", () => {
  beforeEach(() => {
    invoke.mockReset();
  });

  it("invokes search_project with required args and null optional filters when omitted", async () => {
    invoke.mockResolvedValue([]);

    await searchProject({ projectId: "p-1", query: "hero" });

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith("search_project", {
      projectId: "p-1",
      query: "hero",
      typeId: null,
      tagId: null,
    });
  });

  it("passes typeId and tagId when provided", async () => {
    invoke.mockResolvedValue([]);

    await searchProject({
      projectId: "p-1",
      query: "sword",
      typeId: "type-a",
      tagId: "tag-b",
    });

    expect(invoke).toHaveBeenCalledWith("search_project", {
      projectId: "p-1",
      query: "sword",
      typeId: "type-a",
      tagId: "tag-b",
    });
  });

  it("forwards explicit null filters without dropping keys", async () => {
    invoke.mockResolvedValue([]);

    await searchProject({
      projectId: "p-1",
      query: "q",
      typeId: null,
      tagId: null,
    });

    expect(invoke).toHaveBeenCalledWith("search_project", {
      projectId: "p-1",
      query: "q",
      typeId: null,
      tagId: null,
    });
  });

  it("returns invoke results without remapping", async () => {
    invoke.mockResolvedValue(sampleHits);

    const result = await searchProject({ projectId: "p-1", query: "Opening" });
    expect(result).toBe(sampleHits);
    expect(result).toEqual(sampleHits);
  });

  it("propagates invoke rejection as AppError without swallowing", async () => {
    invoke.mockRejectedValue({
      code: "NOT_FOUND",
      message: "project not found",
    });

    const err = await searchProject({
      projectId: "missing",
      query: "x",
    }).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe("NOT_FOUND");
    expect(err.message).toBe("project not found");
  });
});
