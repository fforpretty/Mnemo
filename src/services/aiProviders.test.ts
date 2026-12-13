import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "./errors";

const invoke = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));

import {
  clearAiProviderApiKey,
  createAiProviderConfig,
  deleteAiProviderConfig,
  disableAiProviderConfig,
  enableAiProviderConfig,
  getAiProviderConfig,
  listAiProviderConfigs,
  setAiProviderApiKey,
  updateAiProviderConfig,
} from "./aiProviders";
import type { AiProviderConfig } from "../types/aiProvider";

function sampleConfig(
  overrides: Partial<AiProviderConfig> = {},
): AiProviderConfig {
  return {
    id: "cfg-1",
    display_name: "Local",
    base_url: "http://127.0.0.1:8080",
    model: "test-model",
    enabled: false,
    supports_tools: false,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
    has_credential: false,
    ...overrides,
  };
}

describe("aiProviders invoke contracts", () => {
  beforeEach(() => {
    invoke.mockReset();
  });

  it("lists configs without api_key in DTO", async () => {
    const listed = [sampleConfig({ has_credential: true })];
    invoke.mockResolvedValue(listed);

    const result = await listAiProviderConfigs();

    expect(invoke).toHaveBeenCalledWith("list_ai_provider_configs", undefined);
    expect(result[0]?.has_credential).toBe(true);
    expect(result[0]).not.toHaveProperty("api_key");
    expect(JSON.stringify(result)).not.toContain("api_key");
  });

  it("maps create/update args to camelCase invoke params", async () => {
    invoke.mockResolvedValue(sampleConfig());

    await createAiProviderConfig({
      display_name: "OpenAI",
      base_url: "https://api.openai.com",
      model: "gpt-4o-mini",
    });
    expect(invoke).toHaveBeenCalledWith("create_ai_provider_config", {
      displayName: "OpenAI",
      baseUrl: "https://api.openai.com",
      model: "gpt-4o-mini",
      supportsTools: false,
    });

    await updateAiProviderConfig({
      id: "cfg-1",
      display_name: "Renamed",
      base_url: "https://api.openai.com",
      model: "gpt-4o",
    });
    expect(invoke).toHaveBeenCalledWith("update_ai_provider_config", {
      id: "cfg-1",
      displayName: "Renamed",
      baseUrl: "https://api.openai.com",
      model: "gpt-4o",
      supportsTools: false,
    });
  });

  it("get/enable/disable/delete use expected commands", async () => {
    invoke.mockResolvedValue(sampleConfig({ enabled: true }));
    await getAiProviderConfig("cfg-1");
    expect(invoke).toHaveBeenCalledWith("get_ai_provider_config", { id: "cfg-1" });

    await enableAiProviderConfig("cfg-1");
    expect(invoke).toHaveBeenCalledWith("enable_ai_provider_config", {
      id: "cfg-1",
    });

    await disableAiProviderConfig("cfg-1");
    expect(invoke).toHaveBeenCalledWith("disable_ai_provider_config", {
      id: "cfg-1",
    });

    invoke.mockResolvedValue(undefined);
    await deleteAiProviderConfig("cfg-1");
    expect(invoke).toHaveBeenCalledWith("delete_ai_provider_config", {
      id: "cfg-1",
    });
  });

  it("set key passes only this invoke's key and returns refreshed DTO", async () => {
    const secret = "sk-user-entered-once";
    invoke.mockResolvedValue(sampleConfig({ has_credential: true }));

    const dto = await setAiProviderApiKey("cfg-1", secret);

    expect(invoke).toHaveBeenCalledWith("set_ai_provider_api_key", {
      id: "cfg-1",
      apiKey: secret,
    });
    expect(dto.has_credential).toBe(true);
    expect(dto).not.toHaveProperty("api_key");
    expect(JSON.stringify(dto)).not.toContain(secret);
  });

  it("clear key returns refreshed has_credential false", async () => {
    invoke.mockResolvedValue(sampleConfig({ has_credential: false }));
    const dto = await clearAiProviderApiKey("cfg-1");
    expect(invoke).toHaveBeenCalledWith("clear_ai_provider_api_key", {
      id: "cfg-1",
    });
    expect(dto.has_credential).toBe(false);
  });

  it("propagates backend errors without swallowing", async () => {
    invoke.mockRejectedValue({
      code: "CREDENTIAL_UNAVAILABLE",
      message: "system credential store is unavailable",
    });
    const err = await listAiProviderConfigs().catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe("CREDENTIAL_UNAVAILABLE");
    expect(err.message).toBe("system credential store is unavailable");
  });
});
