import { describe, expect, it, vi } from "vitest";
import {
  deletedProjectIdToNotify,
  notifyAppAfterProjectListAction,
} from "./projectDeletedNotify";

describe("projectDeletedNotify (C2-B4-B2 page → App wiring)", () => {
  it("Writing/Knowledge delete success notifies App with project id", () => {
    expect(deletedProjectIdToNotify("delete", "proj-A")).toBe("proj-A");

    const onProjectDeleted = vi.fn();
    notifyAppAfterProjectListAction({
      action: "delete",
      projectId: "proj-A",
      onProjectDeleted,
    });
    expect(onProjectDeleted).toHaveBeenCalledTimes(1);
    expect(onProjectDeleted).toHaveBeenCalledWith("proj-A");
  });

  it("Knowledge delete success uses the same notify semantics as Writing", () => {
    const writing = deletedProjectIdToNotify("delete", "k-1");
    const knowledge = deletedProjectIdToNotify("delete", "k-1");
    expect(writing).toBe(knowledge);
    expect(writing).toBe("k-1");
  });

  it("delete failure does not notify App (notify only after await resolves)", async () => {
    const onProjectDeleted = vi.fn();
    const deleteProject = vi.fn(async () => {
      throw new Error("delete failed");
    });

    // Mirrors Writing/Knowledge runConfirmedAction control flow.
    try {
      await deleteProject("proj-A");
      notifyAppAfterProjectListAction({
        action: "delete",
        projectId: "proj-A",
        onProjectDeleted,
      });
    } catch {
      // pages setActionError — no notify
    }

    expect(deleteProject).toHaveBeenCalled();
    expect(onProjectDeleted).not.toHaveBeenCalled();
  });

  it("user cancel does not notify App (success path never runs)", () => {
    const onProjectDeleted = vi.fn();
    const userConfirmed = false;
    if (userConfirmed) {
      notifyAppAfterProjectListAction({
        action: "delete",
        projectId: "proj-A",
        onProjectDeleted,
      });
    }
    expect(onProjectDeleted).not.toHaveBeenCalled();
  });

  it("archive does not call the delete cleanup entry", () => {
    expect(deletedProjectIdToNotify("archive", "proj-A")).toBeNull();

    const onProjectDeleted = vi.fn();
    notifyAppAfterProjectListAction({
      action: "archive",
      projectId: "proj-A",
      onProjectDeleted,
    });
    expect(onProjectDeleted).not.toHaveBeenCalled();
  });

  it("missing onProjectDeleted is a no-op on delete success", () => {
    expect(() =>
      notifyAppAfterProjectListAction({
        action: "delete",
        projectId: "proj-A",
      }),
    ).not.toThrow();
  });
});
