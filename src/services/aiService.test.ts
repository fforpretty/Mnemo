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

  it("invokes ask_ai_about_project with camelCase args and stable source DTO fields", async () => {
    const payload: AskAiAboutProjectResult = {
      answer: "hello",
      sources: [
        {
          source_type: "chapter",
          source_id: "c1",
          title: "Opening",
        },
        {
          source_type: "knowledge_entry",
          source_id: "e1",
          title: "Hero",
        },
      ],
    };
    invoke.mockResolvedValue(payload);

    const result = await askAiAboutProject({
      projectId: "p-1",
      question: "Who is the hero?",
    });

    expect(invoke).toHaveBeenCalledTimes(1);
    // Tauri maps these camelCase keys to Rust `project_id` / `question`.
    expect(invoke).toHaveBeenCalledWith("ask_ai_about_project", {
      projectId: "p-1",
      question: "Who is the hero?",
    });
    expect(result).toEqual(payload);
    expect(result.sources[0]?.source_type).toBe("chapter");
    expect(result.sources[0]?.source_id).toBe("c1");
    expect(result.sources[0]?.title).toBe("Opening");
    expect(result.sources[1]?.source_type).toBe("knowledge_entry");
    expect(result.sources[1]?.source_id).toBe("e1");
    expect(result).not.toHaveProperty("api_key");
    expect(JSON.stringify(result)).not.toContain("api_key");
    expect(JSON.stringify(result)).not.toMatch(/bearer/i);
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
