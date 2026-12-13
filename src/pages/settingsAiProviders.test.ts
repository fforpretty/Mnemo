import { beforeEach, describe, expect, it } from "vitest";
import { AppError } from "../services/errors";
import { setLocaleState } from "../i18n";
import type { AiProviderConfig } from "../types/aiProvider";
import {
  clearApiKeyConfirmMessage,
  credentialStatusLabel,
  deleteProviderConfirmMessage,
  enabledStatusLabel,
  formatAiProviderError,
  isStaleLoadGeneration,
} from "./settingsAiProviders";

const sample: AiProviderConfig = {
  id: "1",
  display_name: "A",
  base_url: "https://example.com",
  model: "m",
  enabled: true,
  supports_tools: false,
  created_at: "t",
  updated_at: "t",
  has_credential: true,
};

beforeEach(() => {
  setLocaleState("en-US");
});

describe("formatAiProviderError", () => {
  it("maps credential codes to safe user messages", () => {
    expect(
      formatAiProviderError(
        new AppError("CREDENTIAL_UNAVAILABLE", "system credential store is unavailable"),
      ),
    ).toContain("credential store is unavailable");
    expect(
      formatAiProviderError(new AppError("CREDENTIAL_INVALID", "invalid API key input")),
    ).toContain("rejected");
    expect(
      formatAiProviderError(new AppError("CREDENTIAL_FAILED", "credential operation failed")),
    ).toContain("Credential operation failed");
  });

  it("does not invent missing-key wording for credential unavailable", () => {
    const message = formatAiProviderError(
      new AppError("CREDENTIAL_UNAVAILABLE", "system credential store is unavailable"),
    );
    expect(message.toLowerCase()).not.toContain("no api key");
    expect(message.toLowerCase()).not.toContain("has_credential");
  });

  it("does not echo backend VALIDATION messages", () => {
    const message = formatAiProviderError(
      new AppError("VALIDATION", "base_url must not end with /v1"),
    );
    expect(message).toBe("Check the provider settings and try again.");
    expect(message).not.toContain("base_url");
    expect(message).not.toContain("/v1");
  });

  it("uses generic fallback for unknown codes and non-AppError", () => {
    expect(
      formatAiProviderError(new AppError("WEIRD", "secret detail")),
    ).toBe("Something went wrong. Please try again.");
    expect(formatAiProviderError(new Error("raw boom"))).toBe(
      "Something went wrong. Please try again.",
    );
  });
});

describe("stale load generation", () => {
  it("detects outdated responses", () => {
    expect(isStaleLoadGeneration(1, 2)).toBe(true);
    expect(isStaleLoadGeneration(3, 3)).toBe(false);
  });
});

describe("status labels and confirms", () => {
  it("labels credential and enabled state without exposing secrets", () => {
    expect(credentialStatusLabel(sample)).toBe("API key saved");
    expect(
      credentialStatusLabel({ ...sample, has_credential: false }),
    ).toBe("No API key");
    expect(enabledStatusLabel(sample)).toBe("Enabled");
    expect(enabledStatusLabel({ ...sample, enabled: false })).toBe("Disabled");
  });

  it("delete and clear confirms mention credential store without key material", () => {
    expect(deleteProviderConfirmMessage().toLowerCase()).toContain(
      "credential store",
    );
    expect(deleteProviderConfirmMessage().toLowerCase()).not.toContain("sk-");
    expect(clearApiKeyConfirmMessage().toLowerCase()).toContain("clear");
  });

  it("returns zh-Hans labels when locale is zh-Hans", () => {
    expect(credentialStatusLabel(sample, "zh-Hans")).toBe("已保存 API 密钥");
    expect(enabledStatusLabel(sample, "zh-Hans")).toBe("已启用");
  });
});
