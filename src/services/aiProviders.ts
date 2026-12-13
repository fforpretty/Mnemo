import type {
  AiProviderConfig,
  CreateAiProviderConfigPayload,
  UpdateAiProviderConfigPayload,
} from "../types/aiProvider";
import { invokeCommand } from "./tauri";

export function listAiProviderConfigs(): Promise<AiProviderConfig[]> {
  return invokeCommand<AiProviderConfig[]>("list_ai_provider_configs");
}

export function getAiProviderConfig(id: string): Promise<AiProviderConfig> {
  return invokeCommand<AiProviderConfig>("get_ai_provider_config", { id });
}

export function createAiProviderConfig(
  payload: CreateAiProviderConfigPayload,
): Promise<AiProviderConfig> {
  return invokeCommand<AiProviderConfig>("create_ai_provider_config", {
    displayName: payload.display_name,
    baseUrl: payload.base_url,
    model: payload.model,
    supportsTools: payload.supports_tools ?? false,
  });
}

export function updateAiProviderConfig(
  payload: UpdateAiProviderConfigPayload,
): Promise<AiProviderConfig> {
  return invokeCommand<AiProviderConfig>("update_ai_provider_config", {
    id: payload.id,
    displayName: payload.display_name,
    baseUrl: payload.base_url,
    model: payload.model,
    supportsTools: payload.supports_tools ?? false,
  });
}

export function enableAiProviderConfig(id: string): Promise<AiProviderConfig> {
  return invokeCommand<AiProviderConfig>("enable_ai_provider_config", { id });
}

export function disableAiProviderConfig(id: string): Promise<AiProviderConfig> {
  return invokeCommand<AiProviderConfig>("disable_ai_provider_config", { id });
}

/** Pass only the user-entered key for this invoke; never persist it in DTOs. */
export function setAiProviderApiKey(
  id: string,
  apiKey: string,
): Promise<AiProviderConfig> {
  return invokeCommand<AiProviderConfig>("set_ai_provider_api_key", {
    id,
    apiKey,
  });
}

export function clearAiProviderApiKey(id: string): Promise<AiProviderConfig> {
  return invokeCommand<AiProviderConfig>("clear_ai_provider_api_key", { id });
}

export function deleteAiProviderConfig(id: string): Promise<void> {
  return invokeCommand<void>("delete_ai_provider_config", { id });
}
