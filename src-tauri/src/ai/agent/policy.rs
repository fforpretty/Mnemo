//! PolicyEngine: risk tier + project binding authorization (Phase 7-E–H).
//!
//! SAFE tools auto-execute; WRITE/DANGER are authorized here but never executed
//! directly (the runtime creates a Proposal — ADR-030). FORBIDDEN is always denied.
//! Permissions are immutable code metadata; model output cannot change them.

use std::collections::HashSet;

use crate::ai::tool::types::{
    error_codes, RiskTier, ScopeClass, ToolCall, ToolDeclaration, ToolError,
};
use crate::ai::tool::ToolRegistry;

/// Authorize a tool call for the write-capable Agent (SAFE + WRITE + DANGER).
///
/// Does not execute Services. Entity ownership checks (entity → project) happen in
/// the executor / proposal builder after Service load.
pub fn authorize_agent_call(
    registry: &ToolRegistry,
    offered: &HashSet<String>,
    bound_project_id: Option<&str>,
    call: &ToolCall,
) -> Result<ToolDeclaration, ToolError> {
    if call.call_id.trim().is_empty() {
        return Err(ToolError::new(
            &call.call_id,
            error_codes::PROVIDER_PROTOCOL,
            "tool_call id must not be empty",
        ));
    }

    if !offered.contains(call.tool_id.as_str()) {
        return Err(ToolError::new(
            &call.call_id,
            error_codes::TOOL_NOT_OFFERED,
            format!("tool '{}' was not offered", call.tool_id),
        ));
    }

    let decl = registry.validate_call(call)?.clone();

    if decl.risk_tier == RiskTier::Forbidden {
        return Err(ToolError::new(
            &call.call_id,
            "FORBIDDEN_RISK",
            "this tool is forbidden and can never run",
        ));
    }

    match decl.scope_class {
        ScopeClass::GlobalMetadata => Ok(decl),
        ScopeClass::ProjectContent => {
            let Some(bound) = bound_project_id.map(str::trim).filter(|s| !s.is_empty()) else {
                return Err(ToolError::new(
                    &call.call_id,
                    "PROJECT_REQUIRED",
                    "project content tools require a bound project",
                ));
            };
            let Some(arg_project) = call
                .arguments
                .get("project_id")
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|s| !s.is_empty())
            else {
                return Err(ToolError::new(
                    &call.call_id,
                    error_codes::INVALID_ARGUMENTS,
                    "project_id is required",
                ));
            };
            if arg_project != bound {
                return Err(ToolError::new(
                    &call.call_id,
                    "PROJECT_MISMATCH",
                    "project_id does not match the bound agent project",
                ));
            }
            Ok(decl)
        }
    }
}

/// Authorize a **SAFE-only** tool call (read-only runtime / tests).
pub fn authorize_tool_call(
    registry: &ToolRegistry,
    offered: &HashSet<String>,
    bound_project_id: Option<&str>,
    call: &ToolCall,
) -> Result<ToolDeclaration, ToolError> {
    let decl = authorize_agent_call(registry, offered, bound_project_id, call)?;
    if decl.risk_tier != RiskTier::Safe {
        return Err(ToolError::new(
            &call.call_id,
            "FORBIDDEN_RISK",
            "only SAFE tools may run in read-only Agent Runtime",
        ));
    }
    Ok(decl)
}

/// Security denials that must not be silently bypassed by the model.
pub fn is_security_denial(code: &str) -> bool {
    matches!(
        code,
        "FORBIDDEN_RISK"
            | "PROJECT_REQUIRED"
            | "PROJECT_MISMATCH"
            | "PROJECT_ENTITY_MISMATCH"
            | error_codes::TOOL_NOT_OFFERED
            | error_codes::UNKNOWN_TOOL
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::tool::build_default_agent_registry;
    use crate::ai::tool::build_default_safe_registry;
    use serde_json::json;

    fn offered_all(reg: &ToolRegistry) -> HashSet<String> {
        reg.provider_callable_declarations()
            .iter()
            .map(|d| d.id.as_str().to_string())
            .collect()
    }

    fn offered_agent(reg: &ToolRegistry) -> HashSet<String> {
        reg.agent_callable_declarations()
            .iter()
            .map(|d| d.id.as_str().to_string())
            .collect()
    }

    #[test]
    fn unbound_rejects_project_content() {
        let reg = build_default_safe_registry();
        let offered = offered_all(&reg);
        let call = ToolCall {
            call_id: "c1".into(),
            tool_id: crate::ai::tool::types::ToolId::new("search_project"),
            arguments: json!({"project_id":"p1","query":"x"}),
        };
        let err = authorize_tool_call(&reg, &offered, None, &call).unwrap_err();
        assert_eq!(err.code, "PROJECT_REQUIRED");
        assert!(is_security_denial(&err.code));
    }

    #[test]
    fn bound_rejects_other_project_id() {
        let reg = build_default_safe_registry();
        let offered = offered_all(&reg);
        let call = ToolCall {
            call_id: "c1".into(),
            tool_id: crate::ai::tool::types::ToolId::new("list_chapters"),
            arguments: json!({"project_id":"B"}),
        };
        let err = authorize_tool_call(&reg, &offered, Some("A"), &call).unwrap_err();
        assert_eq!(err.code, "PROJECT_MISMATCH");
    }

    #[test]
    fn unbound_allows_list_projects() {
        let reg = build_default_safe_registry();
        let offered = offered_all(&reg);
        let call = ToolCall {
            call_id: "c1".into(),
            tool_id: crate::ai::tool::types::ToolId::new("list_projects"),
            arguments: json!({}),
        };
        authorize_tool_call(&reg, &offered, None, &call).unwrap();
    }

    #[test]
    fn unbound_allows_create_project_write() {
        let reg = build_default_agent_registry();
        let offered = offered_agent(&reg);
        let call = ToolCall {
            call_id: "c1".into(),
            tool_id: crate::ai::tool::types::ToolId::new("create_project"),
            arguments: json!({
                "name": "New Book",
                "chapter_title": "Chapter 1",
                "chapter_content": "Once upon a time."
            }),
        };
        let decl = authorize_agent_call(&reg, &offered, None, &call).unwrap();
        assert_eq!(decl.risk_tier, RiskTier::Write);
        assert!(!decl.requires_project);
        // Read-only path still denies WRITE.
        let err = authorize_tool_call(&reg, &offered, None, &call).unwrap_err();
        assert_eq!(err.code, "FORBIDDEN_RISK");
    }

    #[test]
    fn agent_authorization_allows_write_but_readonly_denies() {
        let reg = build_default_agent_registry();
        let offered = offered_agent(&reg);
        let call = ToolCall {
            call_id: "c1".into(),
            tool_id: crate::ai::tool::types::ToolId::new("create_tag"),
            arguments: json!({"project_id":"A","name":"x"}),
        };
        // Write-capable authorization allows it (runtime will propose).
        let decl = authorize_agent_call(&reg, &offered, Some("A"), &call).unwrap();
        assert_eq!(decl.risk_tier, RiskTier::Write);
        // Read-only authorization rejects it.
        let err = authorize_tool_call(&reg, &offered, Some("A"), &call).unwrap_err();
        assert_eq!(err.code, "FORBIDDEN_RISK");
    }
}
