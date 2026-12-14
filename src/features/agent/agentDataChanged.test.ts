import { describe, expect, it, vi } from "vitest";
import {
  notifyAgentDataChanged,
  subscribeAgentDataChanged,
} from "./agentDataChanged";

describe("agentDataChanged", () => {
  it("notifies subscribers with detail", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeAgentDataChanged(listener);
    notifyAgentDataChanged({
      toolId: "create_project",
      projectId: null,
      chapterId: "ch1",
    });
    expect(listener).toHaveBeenCalledWith({
      toolId: "create_project",
      projectId: null,
      chapterId: "ch1",
    });
    unsubscribe();
    notifyAgentDataChanged({ toolId: "create_chapter", projectId: "p1" });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
