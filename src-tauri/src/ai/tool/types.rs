//! Provider-neutral tool protocol types (ADR-029 / Phase 7-D).
//!
//! These types describe declarations and parsed calls only.
//! They do **not** grant execution permission and must not call Services.

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Stable tool identifier (code allowlist key).
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct ToolId(pub String);

impl ToolId {
    pub fn new(id: impl Into<String>) -> Self {
        Self(id.into())
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl std::fmt::Display for ToolId {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

/// ADR-030 risk tiers. Set only in internal declarations — never from model output.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RiskTier {
    Safe,
    Write,
    Danger,
    Forbidden,
}

/// Whether the tool needs a project-bound / explicit project context (ADR-029).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ScopeClass {
    GlobalMetadata,
    ProjectContent,
}

/// Internal tool declaration. Permissions are immutable metadata from code.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ToolDeclaration {
    pub id: ToolId,
    pub name: String,
    pub description: String,
    /// Subset JSON Schema object (see `schema` module).
    pub parameters: Value,
    pub risk_tier: RiskTier,
    pub scope_class: ScopeClass,
    pub requires_project: bool,
}

/// Parsed tool invocation request. Not an execution grant.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ToolCall {
    pub call_id: String,
    pub tool_id: ToolId,
    pub arguments: Value,
}

/// Successful tool outcome envelope (for adapter / future Runtime).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ToolResult {
    pub call_id: String,
    pub ok: bool,
    pub payload: Value,
}

impl ToolResult {
    pub fn success(call_id: impl Into<String>, payload: Value) -> Self {
        Self {
            call_id: call_id.into(),
            ok: true,
            payload,
        }
    }
}

/// Failed tool outcome. Codes are stable; messages must not include secrets.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ToolError {
    pub call_id: String,
    pub ok: bool,
    pub code: String,
    pub message: String,
}

impl ToolError {
    pub fn new(call_id: impl Into<String>, code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            call_id: call_id.into(),
            ok: false,
            code: code.into(),
            message: message.into(),
        }
    }
}

/// Stable protocol error codes (validation / registry — not execution).
pub mod error_codes {
    pub const UNKNOWN_TOOL: &str = "UNKNOWN_TOOL";
    pub const DUPLICATE_TOOL: &str = "DUPLICATE_TOOL";
    pub const DUPLICATE_CALL_ID: &str = "DUPLICATE_CALL_ID";
    pub const INVALID_ARGUMENTS: &str = "INVALID_ARGUMENTS";
    pub const ARGUMENTS_TOO_LARGE: &str = "ARGUMENTS_TOO_LARGE";
    pub const ARGUMENTS_TOO_DEEP: &str = "ARGUMENTS_TOO_DEEP";
    pub const PROVIDER_PROTOCOL: &str = "PROVIDER_PROTOCOL";
    pub const TOOLS_UNSUPPORTED: &str = "TOOLS_UNSUPPORTED";
    pub const UNSUPPORTED_SCHEMA: &str = "UNSUPPORTED_SCHEMA";
    pub const TOOL_NOT_OFFERED: &str = "TOOL_NOT_OFFERED";
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn risk_tier_and_scope_serialize_snake_case() {
        assert_eq!(
            serde_json::to_value(RiskTier::Safe).unwrap(),
            json!("safe")
        );
        assert_eq!(
            serde_json::to_value(RiskTier::Forbidden).unwrap(),
            json!("forbidden")
        );
        assert_eq!(
            serde_json::to_value(ScopeClass::ProjectContent).unwrap(),
            json!("project_content")
        );
    }

    #[test]
    fn tool_result_and_error_shapes() {
        let ok = ToolResult::success("c1", json!({"n": 1}));
        assert!(ok.ok);
        let err = ToolError::new("c1", error_codes::UNKNOWN_TOOL, "no such tool");
        assert!(!err.ok);
        assert_eq!(err.code, "UNKNOWN_TOOL");
    }
}
