use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AiProviderConfig {
    pub id: String,
    pub display_name: String,
    pub base_url: String,
    pub model: String,
    pub enabled: bool,
    /// Trusted tool-calling capability (persisted). Default false.
    pub supports_tools: bool,
    pub created_at: String,
    pub updated_at: String,
}

/// Frontend-facing provider config. Never includes API key material.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AiProviderConfigDto {
    pub id: String,
    pub display_name: String,
    pub base_url: String,
    pub model: String,
    pub enabled: bool,
    pub supports_tools: bool,
    pub created_at: String,
    pub updated_at: String,
    pub has_credential: bool,
}

#[derive(Debug, Deserialize)]
pub struct CreateAiProviderConfigInput {
    pub display_name: String,
    pub base_url: String,
    pub model: String,
    #[serde(default)]
    pub supports_tools: bool,
}

#[derive(Debug, Deserialize)]
pub struct UpdateAiProviderConfigInput {
    pub id: String,
    pub display_name: String,
    pub base_url: String,
    pub model: String,
    #[serde(default)]
    pub supports_tools: bool,
}
