/** Matches Rust `AiProviderConfigDto` (snake_case serde). Never includes API key. */
export type AiProviderConfig = {
  id: string;
  display_name: string;
  base_url: string;
  model: string;
  enabled: boolean;
  supports_tools: boolean;
  created_at: string;
  updated_at: string;
  has_credential: boolean;
};

export type CreateAiProviderConfigPayload = {
  display_name: string;
  base_url: string;
  model: string;
  supports_tools?: boolean;
};

export type UpdateAiProviderConfigPayload = {
  id: string;
  display_name: string;
  base_url: string;
  model: string;
  supports_tools?: boolean;
};
