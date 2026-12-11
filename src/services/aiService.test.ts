import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "./errors";
import type { AskAiAboutProjectResult } from "../types/aiAsk";

const invoke = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));

import { askAiAboutProject } from "./aiService";

describe("askAiAboutProject invoke contract", () => {
  beforeEach(() => {
    invoke.mockReset();
  });

  it("invokes ask_ai_about_project with camelCase args", async () => {
    const payload: AskAiAboutProjectResult = {
      answer: "hello",
      sources: [
        {
          source_type: "chapter",
          source_id: "c1",
          title: "Opening",
        },
      ],
    };
    invoke.mockResolvedValue(payload);

    const result = await askAiAboutProject({
      projectId: "p-1",
      question: "Who is the hero?",
    });

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith("ask_ai_about_project", {
      projectId: "p-1",
      question: "Who is the hero?",
    });
    expect(result).toEqual(payload);
    expect(result.sources[0]?.source_type).toBe("chapter");
    expect(result.sources[0]?.source_id).toBe("c1");
  });

  it("propagates invoke rejection as AppError", async () => {
    invoke.mockRejectedValue({
      code: "AI_HTTP",
      message: "AI provider returned an HTTP error",
    });

    await expect(
      askAiAboutProject({ projectId: "p-1", question: "q" }),
    ).rejects.toBeInstanceOf(AppError);

    await expect(
      askAiAboutProject({ projectId: "p-1", question: "q" }),
    ).rejects.toMatchObject({
      code: "AI_HTTP",
      message: "AI provider returned an HTTP error",
    });
  });
});
