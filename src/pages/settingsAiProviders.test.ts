import { describe, expect, it } from "vitest";
import { AppError } from "../services/errors";
import type { AiProviderConfig } from "../types/aiProvider";
import {
  CLEAR_API_KEY_CONFIRM_MESSAGE,
  DELETE_PROVIDER_CONFIRM_MESSAGE,
  credentialStatusLabel,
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
  created_at: "t",
  updated_at: "t",
  has_credential: true,
};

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

  it("keeps validation messages from the backend", () => {
    expect(
      formatAiProviderError(new AppError("VALIDATION", "base_url must not end with /v1")),
    ).toBe("base_url must not end with /v1");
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
    expect(DELETE_PROVIDER_CONFIRM_MESSAGE.toLowerCase()).toContain(
      "credential store",
    );
    expect(DELETE_PROVIDER_CONFIRM_MESSAGE.toLowerCase()).not.toContain("sk-");
    expect(CLEAR_API_KEY_CONFIRM_MESSAGE.toLowerCase()).toContain("clear");
  });
});
