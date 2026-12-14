import { describe, expect, it } from "vitest";
import { formatAssistantDisplayText } from "./assistantDisplayText";

describe("formatAssistantDisplayText", () => {
  it("unwraps bold markers", () => {
    expect(formatAssistantDisplayText("已准备 **章节草稿**，请查看。")).toBe(
      "已准备 章节草稿，请查看。",
    );
  });

  it("strips ATX headings", () => {
    expect(formatAssistantDisplayText("## 摘要\n内容")).toBe("摘要\n内容");
  });

  it("leaves plain prose unchanged", () => {
    expect(formatAssistantDisplayText("还没有对话。发送一条消息开始。")).toBe(
      "还没有对话。发送一条消息开始。",
    );
  });
});
