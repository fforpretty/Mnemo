//! OpenAI-compatible Chat Completions tools Schema translation (Phase 7-D).
//!
//! Converts between internal protocol types and vendor JSON.
//! Does **not** execute tools or run an Agent loop.

use std::collections::HashSet;

use serde_json::{json, Value};

use super::schema::MAX_ARGUMENTS_BYTES;
use super::types::{error_codes, ToolCall, ToolDeclaration, ToolError, ToolId, ToolResult};

/// Trusted provider tool-calling capability.
///
/// Construct only via explicit constants / [`Self::from_trusted_explicit`].
/// Never infer from model name strings. Default is **unsupported**.
/// Wire this from adapter construction / future Settings — not from request JSON.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct ProviderToolCapability {
    supports_tools: bool,
}

impl ProviderToolCapability {
    pub const UNSUPPORTED: Self = Self {
        supports_tools: false,
    };

    pub const SUPPORTED: Self = Self {
        supports_tools: true,
    };

    /// Trusted internal wiring only (e.g. explicit Settings flag once persisted).
    /// Ordinary request payloads must not drive this.
    pub const fn from_trusted_explicit(supports_tools: bool) -> Self {
        if supports_tools {
            Self::SUPPORTED
        } else {
            Self::UNSUPPORTED
        }
    }

    pub const fn supports_tools(self) -> bool {
        self.supports_tools
    }
}

/// Map SAFE declarations to OpenAI `tools` array items.
pub fn declarations_to_openai_tools(declarations: &[&ToolDeclaration]) -> Value {
    let tools: Vec<Value> = declarations
        .iter()
        .map(|d| {
            json!({
                "type": "function",
                "function": {
                    "name": d.id.as_str(),
                    "description": d.description,
                    "parameters": d.parameters,
                }
            })
        })
        .collect();
    Value::Array(tools)
}

/// Collect tool function names from an OpenAI `tools` array value.
pub fn offered_tool_ids_from_openai_tools(tools: &Value) -> Result<HashSet<String>, ToolError> {
    let Some(arr) = tools.as_array() else {
        return Err(ToolError::new(
            "",
            error_codes::PROVIDER_PROTOCOL,
            "tools must be an array",
        ));
    };
    let mut ids = HashSet::new();
    for item in arr {
        let name = item
            .get("function")
            .and_then(|f| f.get("name"))
            .and_then(|n| n.as_str())
            .ok_or_else(|| {
                ToolError::new(
                    "",
                    error_codes::PROVIDER_PROTOCOL,
                    "tools entry missing function.name",
                )
            })?;
        if name.trim().is_empty() {
            return Err(ToolError::new(
                "",
                error_codes::PROVIDER_PROTOCOL,
                "tools entry function.name must not be empty",
            ));
        }
        ids.insert(name.to_string());
    }
    Ok(ids)
}

/// Parse `message.tool_calls` from a Chat Completions assistant message object.
///
/// Performs Provider-format checks only (shape, call_id uniqueness, raw arg size).
/// Registry / offered-set / schema checks belong in [`super::registry::ToolRegistry::validate_turn_tool_calls`].
pub fn tool_calls_from_openai_message(message: &Value) -> Result<Vec<ToolCall>, ToolError> {
    let Some(tool_calls) = message.get("tool_calls") else {
        return Ok(Vec::new());
    };
    let Some(arr) = tool_calls.as_array() else {
        return Err(ToolError::new(
            "",
            error_codes::PROVIDER_PROTOCOL,
            "tool_calls must be an array",
        ));
    };

    let mut out = Vec::with_capacity(arr.len());
    let mut seen_ids = HashSet::new();

    for item in arr {
        let call_id = item
            .get("id")
            .and_then(|v| v.as_str())
            .ok_or_else(|| {
                ToolError::new(
                    "",
                    error_codes::PROVIDER_PROTOCOL,
                    "tool_call missing id",
                )
            })?
            .to_string();

        if call_id.trim().is_empty() {
            return Err(ToolError::new(
                &call_id,
                error_codes::PROVIDER_PROTOCOL,
                "tool_call id must not be empty",
            ));
        }
        if !seen_ids.insert(call_id.clone()) {
            return Err(ToolError::new(
                &call_id,
                error_codes::DUPLICATE_CALL_ID,
                "duplicate tool_call id in response",
            ));
        }

        let function = item.get("function").ok_or_else(|| {
            ToolError::new(
                &call_id,
                error_codes::PROVIDER_PROTOCOL,
                "tool_call missing function",
            )
        })?;

        let name = function
            .get("name")
            .and_then(|v| v.as_str())
            .ok_or_else(|| {
                ToolError::new(
                    &call_id,
                    error_codes::PROVIDER_PROTOCOL,
                    "tool_call missing function.name",
                )
            })?;

        if name.trim().is_empty() {
            return Err(ToolError::new(
                &call_id,
                error_codes::PROVIDER_PROTOCOL,
                "tool_call function.name must not be empty",
            ));
        }

        let arguments = match function.get("arguments") {
            Some(Value::String(s)) => {
                if s.len() > MAX_ARGUMENTS_BYTES {
                    return Err(ToolError::new(
                        &call_id,
                        error_codes::ARGUMENTS_TOO_LARGE,
                        "tool_call arguments string exceeds size limit",
                    ));
                }
                if s.trim().is_empty() {
                    json!({})
                } else {
                    serde_json::from_str(s).map_err(|_| {
                        ToolError::new(
                            &call_id,
                            error_codes::PROVIDER_PROTOCOL,
                            "tool_call arguments are not valid JSON",
                        )
                    })?
                }
            }
            Some(Value::Object(map)) => {
                let encoded = serde_json::to_vec(map).map_err(|_| {
                    ToolError::new(
                        &call_id,
                        error_codes::INVALID_ARGUMENTS,
                        "tool_call arguments object is not serializable",
                    )
                })?;
                if encoded.len() > MAX_ARGUMENTS_BYTES {
                    return Err(ToolError::new(
                        &call_id,
                        error_codes::ARGUMENTS_TOO_LARGE,
                        "tool_call arguments exceed size limit",
                    ));
                }
                Value::Object(map.clone())
            }
            Some(_) => {
                return Err(ToolError::new(
                    &call_id,
                    error_codes::PROVIDER_PROTOCOL,
                    "tool_call arguments must be a JSON string or object",
                ));
            }
            None => json!({}),
        };

        if !arguments.is_object() {
            return Err(ToolError::new(
                &call_id,
                error_codes::INVALID_ARGUMENTS,
                "tool arguments must be a JSON object",
            ));
        }

        out.push(ToolCall {
            call_id,
            tool_id: ToolId::new(name),
            arguments,
        });
    }
    Ok(out)
}

/// Build OpenAI tool role message from an internal ToolResult.
pub fn openai_tool_result_message(result: &ToolResult) -> Value {
    json!({
        "role": "tool",
        "tool_call_id": result.call_id,
        "content": serde_json::to_string(&result.payload).unwrap_or_else(|_| "{}".into()),
    })
}

/// Build OpenAI tool role message from an internal ToolError (safe content only).
pub fn openai_tool_error_message(error: &ToolError) -> Value {
    let payload = json!({
        "ok": false,
        "code": error.code,
        "message": error.message,
    });
    json!({
        "role": "tool",
        "tool_call_id": error.call_id,
        "content": serde_json::to_string(&payload).unwrap_or_else(|_| "{}".into()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::tool::declarations::build_default_safe_registry;
    use crate::ai::tool::types::{RiskTier, ScopeClass, ToolDeclaration, ToolId};
    use serde_json::json;

    #[test]
    fn declarations_map_to_function_tools() {
        let reg = build_default_safe_registry();
        let decls = reg.provider_callable_declarations();
        let tools = declarations_to_openai_tools(&decls);
        let arr = tools.as_array().unwrap();
        assert_eq!(arr.len(), 10);
        let first = &arr[0];
        assert_eq!(first["type"], "function");
        assert!(first["function"]["name"].is_string());
        assert!(first["function"]["parameters"].is_object());
        assert!(first.get("risk_tier").is_none());
        assert!(first.get("scope_class").is_none());
        assert!(first.get("requires_project").is_none());
    }

    #[test]
    fn parses_string_arguments_tool_calls() {
        let message = json!({
            "role": "assistant",
            "content": null,
            "tool_calls": [{
                "id": "call_1",
                "type": "function",
                "function": {
                    "name": "list_projects",
                    "arguments": "{\"include_archived\":true}"
                }
            }]
        });
        let calls = tool_calls_from_openai_message(&message).unwrap();
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0].call_id, "call_1");
        assert_eq!(calls[0].tool_id.as_str(), "list_projects");
        assert_eq!(calls[0].arguments["include_archived"], true);
    }

    #[test]
    fn tool_result_message_shape() {
        let result = ToolResult::success("call_1", json!({"projects": []}));
        let msg = openai_tool_result_message(&result);
        assert_eq!(msg["role"], "tool");
        assert_eq!(msg["tool_call_id"], "call_1");
        assert!(msg["content"].as_str().unwrap().contains("projects"));
    }

    #[test]
    fn rejects_invalid_tool_calls_array() {
        let message = json!({"tool_calls": "nope"});
        let err = tool_calls_from_openai_message(&message).unwrap_err();
        assert_eq!(err.code, error_codes::PROVIDER_PROTOCOL);
    }

    #[test]
    fn capability_default_unsupported_and_explicit() {
        assert!(!ProviderToolCapability::default().supports_tools());
        assert!(!ProviderToolCapability::UNSUPPORTED.supports_tools());
        assert!(ProviderToolCapability::SUPPORTED.supports_tools());
        assert!(ProviderToolCapability::from_trusted_explicit(true).supports_tools());
        assert!(!ProviderToolCapability::from_trusted_explicit(false).supports_tools());
    }

    #[test]
    fn forbidden_decl_not_in_default_provider_set() {
        let mut reg = build_default_safe_registry();
        reg.register(ToolDeclaration {
            id: ToolId::new("read_api_key"),
            name: "read_api_key".into(),
            description: "forbidden".into(),
            parameters: json!({"type":"object","properties":{},"additionalProperties":false}),
            risk_tier: RiskTier::Forbidden,
            scope_class: ScopeClass::GlobalMetadata,
            requires_project: false,
        })
        .unwrap();
        let names: Vec<&str> = reg
            .provider_callable_declarations()
            .iter()
            .map(|d| d.id.as_str())
            .collect();
        assert!(!names.contains(&"read_api_key"));
    }

    #[test]
    fn rejects_empty_call_id() {
        let message = json!({
            "tool_calls": [{
                "id": "  ",
                "type": "function",
                "function": { "name": "list_projects", "arguments": "{}" }
            }]
        });
        let err = tool_calls_from_openai_message(&message).unwrap_err();
        assert_eq!(err.code, error_codes::PROVIDER_PROTOCOL);
    }

    #[test]
    fn rejects_empty_function_name() {
        let message = json!({
            "tool_calls": [{
                "id": "call_1",
                "type": "function",
                "function": { "name": "", "arguments": "{}" }
            }]
        });
        let err = tool_calls_from_openai_message(&message).unwrap_err();
        assert_eq!(err.code, error_codes::PROVIDER_PROTOCOL);
    }

    #[test]
    fn rejects_duplicate_call_id() {
        let message = json!({
            "tool_calls": [
                {
                    "id": "same",
                    "type": "function",
                    "function": { "name": "list_projects", "arguments": "{}" }
                },
                {
                    "id": "same",
                    "type": "function",
                    "function": { "name": "list_projects", "arguments": "{}" }
                }
            ]
        });
        let err = tool_calls_from_openai_message(&message).unwrap_err();
        assert_eq!(err.code, error_codes::DUPLICATE_CALL_ID);
    }

    #[test]
    fn rejects_invalid_arguments_json() {
        let message = json!({
            "tool_calls": [{
                "id": "call_1",
                "type": "function",
                "function": { "name": "list_projects", "arguments": "{not-json" }
            }]
        });
        let err = tool_calls_from_openai_message(&message).unwrap_err();
        assert_eq!(err.code, error_codes::PROVIDER_PROTOCOL);
    }

    #[test]
    fn rejects_non_object_arguments() {
        let message = json!({
            "tool_calls": [{
                "id": "call_1",
                "type": "function",
                "function": { "name": "list_projects", "arguments": "[1,2]" }
            }]
        });
        let err = tool_calls_from_openai_message(&message).unwrap_err();
        assert_eq!(err.code, error_codes::INVALID_ARGUMENTS);
    }

    #[test]
    fn rejects_oversized_arguments_string_before_parse() {
        let huge = "x".repeat(MAX_ARGUMENTS_BYTES + 1);
        let message = json!({
            "tool_calls": [{
                "id": "call_1",
                "type": "function",
                "function": { "name": "list_projects", "arguments": huge }
            }]
        });
        let err = tool_calls_from_openai_message(&message).unwrap_err();
        assert_eq!(err.code, error_codes::ARGUMENTS_TOO_LARGE);
    }

    #[test]
    fn offered_ids_from_tools_array() {
        let tools = json!([
            { "type": "function", "function": { "name": "list_projects", "parameters": {} } },
            { "type": "function", "function": { "name": "get_project", "parameters": {} } }
        ]);
        let ids = offered_tool_ids_from_openai_tools(&tools).unwrap();
        assert!(ids.contains("list_projects"));
        assert!(ids.contains("get_project"));
    }
}
