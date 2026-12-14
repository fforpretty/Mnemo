import { describe, expect, it } from "vitest";
import { classifyAgentTaskFailure } from "./agentTaskFailure";

describe("classifyAgentTaskFailure", () => {
  it("maps tool-call protocol detail", () => {
    expect(
      classifyAgentTaskFailure(
        "AI_PROTOCOL",
        "tool_call arguments are not valid JSON",
      ),
    ).toEqual({ kind: "protocolToolCalls" });
  });

  it("maps generic protocol", () => {
    expect(
      classifyAgentTaskFailure(
        "AI_PROTOCOL",
        "AI provider returned an invalid response",
      ),
    ).toEqual({ kind: "key", key: "errors.askAi.protocol" });
  });

  it("maps cancelled", () => {
    expect(classifyAgentTaskFailure("AGENT_CANCELLED", "")).toEqual({
      kind: "key",
      key: "agent.transcript.cancelled",
    });
  });
});
