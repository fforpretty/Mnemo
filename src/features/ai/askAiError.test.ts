import { beforeEach, describe, expect, it } from "vitest";
import { AppError } from "../../services/errors";
import { setLocaleState } from "../../i18n";
import {
  formatAskAiError,
  formatAskAiNavigationError,
  formatAskAiValidationMessage,
} from "./askAiError";

beforeEach(() => {
  setLocaleState("en-US");
});

describe("formatAskAiError", () => {
  it("maps each known AI transport / protocol code", () => {
    expect(formatAskAiError(new AppError("AI_TIMEOUT", "AI request timed out"))).toMatch(
      /timed out/i,
    );
    expect(
      formatAskAiError(new AppError("AI_HTTP", "AI provider returned an HTTP error")),
    ).toMatch(/could not process/i);
    expect(
      formatAskAiError(
        new AppError("AI_PROTOCOL", "AI provider returned an invalid response"),
      ),
    ).toMatch(/could not be understood/i);
    expect(
      formatAskAiError(
        new AppError(
          "AI_RESPONSE_TOO_LARGE",
          "AI provider response exceeded size limit",
        ),
      ),
    ).toMatch(/exceeded the allowed size/i);
  });

  it("distinguishes credential error codes", () => {
    expect(
      formatAskAiError(
        new AppError(
          "CREDENTIAL_UNAVAILABLE",
          "system credential store is unavailable",
        ),
      ),
    ).toMatch(/credential store is unavailable/i);
    expect(
      formatAskAiError(new AppError("CREDENTIAL_INVALID", "invalid API key input")),
    ).toMatch(/api key is invalid/i);
    expect(
      formatAskAiError(
        new AppError("CREDENTIAL_FAILED", "credential operation failed"),
      ),
    ).toMatch(/could not read the api key/i);
  });

  it("maps validation messages from AIService without treating all as key errors", () => {
    expect(
      formatAskAiError(
        new AppError("VALIDATION", "no AI provider is enabled"),
      ),
    ).toMatch(/no ai provider is enabled/i);
    expect(
      formatAskAiError(
        new AppError(
          "VALIDATION",
          "API key is not configured for the enabled provider",
        ),
      ),
    ).toMatch(/no api key is saved/i);
    expect(
      formatAskAiError(new AppError("VALIDATION", "question is required")),
    ).toMatch(/enter a question/i);
    expect(
      formatAskAiError(
        new AppError("VALIDATION", "question must be at most 4000 characters"),
      ),
    ).toMatch(/too long/i);
  });

  it("maps project and infrastructure codes", () => {
    expect(
      formatAskAiError(new AppError("NOT_FOUND", "project not found: x")),
    ).toMatch(/could not be found/i);
    expect(
      formatAskAiError(
        new AppError(
          "DATABASE_UNAVAILABLE",
          "database connection is unavailable",
        ),
      ),
    ).toMatch(/temporarily unavailable/i);
    expect(
      formatAskAiError(new AppError("IO", "AI network request failed")),
    ).toMatch(/could not reach the ai service/i);
  });

  it("uses a safe fallback for unknown codes and never echoes secret-like payloads", () => {
    const leaky = new AppError(
      "WEIRD_CODE",
      "Bearer sk-super-secret Authorization prompt dump",
    );
    const message = formatAskAiError(leaky);
    expect(message).toBe(
      "Something went wrong while asking AI. Please try again.",
    );
    expect(message).not.toMatch(/sk-/i);
    expect(message).not.toMatch(/bearer/i);
    expect(message).not.toMatch(/authorization/i);
    expect(message).not.toMatch(/prompt/i);
  });

  it("does not surface raw Error.message from non-AppError values", () => {
    const message = formatAskAiError(
      new Error("Authorization: Bearer sk-leaked-key in stack"),
    );
    expect(message).toBe(
      "Something went wrong while asking AI. Please try again.",
    );
    expect(message).not.toMatch(/sk-leaked/i);
    expect(message).not.toMatch(/bearer/i);
  });
});

describe("formatAskAiValidationMessage", () => {
  it("falls back without echoing unexpected validation text", () => {
    expect(
      formatAskAiValidationMessage("unexpected server detail with sk-secret"),
    ).toBe(
      "The request could not be validated. Check your question and AI provider settings.",
    );
  });
});

describe("formatAskAiNavigationError", () => {
  it("mentions unsaved edits for leave-guard style failures", () => {
    expect(formatAskAiNavigationError("chapter")).toMatch(/unsaved edits/i);
    expect(formatAskAiNavigationError("knowledge_entry")).toMatch(
      /knowledge entry/i,
    );
  });

  it("localizes navigation errors for zh-Hans", () => {
    expect(formatAskAiNavigationError("chapter", "zh-Hans")).toContain(
      "无法打开该章节",
    );
    expect(
      formatAskAiNavigationError("knowledge_entry", "zh-Hans"),
    ).toContain("无法打开该知识条目");
  });
});

describe("locale", () => {
  it("returns zh-Hans copy when locale is zh-Hans", () => {
    expect(formatAskAiError(new AppError("AI_TIMEOUT", "x"), "zh-Hans")).toBe(
      "AI 服务超时，请稍后重试。",
    );
  });
});

