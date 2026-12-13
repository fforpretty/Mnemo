//! Code-allowlisted tool registry. No model registration. No Service dispatch.

use std::collections::{HashMap, HashSet};

use super::schema::{validate_schema_subset, validate_tool_arguments};
use super::types::{
    error_codes, RiskTier, ToolCall, ToolDeclaration, ToolError, ToolId,
};

#[derive(Debug, Default)]
pub struct ToolRegistry {
    by_id: HashMap<String, ToolDeclaration>,
}

impl ToolRegistry {
    pub fn new() -> Self {
        Self {
            by_id: HashMap::new(),
        }
    }

    /// Register a declaration. Duplicate ToolId fails.
    /// Parameters schema must pass subset fail-closed checks.
    pub fn register(&mut self, declaration: ToolDeclaration) -> Result<(), ToolError> {
        validate_schema_subset(&declaration.parameters)?;
        let key = declaration.id.as_str().to_string();
        if self.by_id.contains_key(&key) {
            return Err(ToolError::new(
                "",
                error_codes::DUPLICATE_TOOL,
                format!("duplicate tool id '{key}'"),
            ));
        }
        self.by_id.insert(key, declaration);
        Ok(())
    }

    pub fn get(&self, id: &ToolId) -> Option<&ToolDeclaration> {
        self.by_id.get(id.as_str())
    }

    pub fn get_str(&self, id: &str) -> Option<&ToolDeclaration> {
        self.by_id.get(id)
    }

    pub fn len(&self) -> usize {
        self.by_id.len()
    }

    pub fn is_empty(&self) -> bool {
        self.by_id.is_empty()
    }

    pub fn iter(&self) -> impl Iterator<Item = &ToolDeclaration> {
        self.by_id.values()
    }

    /// Tools eligible for Provider `tools` Schema on the **read-only** Ask path:
    /// **SAFE only**. FORBIDDEN / WRITE / DANGER never appear here.
    pub fn provider_callable_declarations(&self) -> Vec<&ToolDeclaration> {
        let mut out: Vec<&ToolDeclaration> = self
            .by_id
            .values()
            .filter(|d| d.risk_tier == RiskTier::Safe)
            .collect();
        out.sort_by(|a, b| a.id.as_str().cmp(b.id.as_str()));
        out
    }

    /// Tools offered to the **write-capable** Agent: SAFE + WRITE + DANGER.
    ///
    /// WRITE/DANGER calls never execute directly — the runtime intercepts them
    /// and creates a Proposal (ADR-030). FORBIDDEN is always excluded.
    pub fn agent_callable_declarations(&self) -> Vec<&ToolDeclaration> {
        let mut out: Vec<&ToolDeclaration> = self
            .by_id
            .values()
            .filter(|d| d.risk_tier != RiskTier::Forbidden)
            .collect();
        out.sort_by(|a, b| a.id.as_str().cmp(b.id.as_str()));
        out
    }

    /// Look up + validate arguments. Does **not** execute anything.
    pub fn validate_call(&self, call: &ToolCall) -> Result<&ToolDeclaration, ToolError> {
        let Some(decl) = self.get(&call.tool_id) else {
            return Err(ToolError::new(
                &call.call_id,
                error_codes::UNKNOWN_TOOL,
                format!("unknown tool '{}'", call.tool_id),
            ));
        };
        validate_tool_arguments(&call.call_id, &decl.parameters, &call.arguments)?;
        Ok(decl)
    }

    /// Protocol-boundary validation for a turn's parsed tool calls.
    ///
    /// - Each `tool_id` must be in `offered_tool_ids` (tools sent on this request)
    /// - Each call must pass [`Self::validate_call`] (registry + schema)
    /// - Does **not** dispatch to Services or run tools
    pub fn validate_turn_tool_calls(
        &self,
        offered_tool_ids: &HashSet<String>,
        calls: &[ToolCall],
    ) -> Result<(), ToolError> {
        for call in calls {
            if call.call_id.trim().is_empty() {
                return Err(ToolError::new(
                    &call.call_id,
                    error_codes::PROVIDER_PROTOCOL,
                    "tool_call id must not be empty",
                ));
            }
            if !offered_tool_ids.contains(call.tool_id.as_str()) {
                return Err(ToolError::new(
                    &call.call_id,
                    error_codes::TOOL_NOT_OFFERED,
                    format!(
                        "tool '{}' was not offered on this request",
                        call.tool_id
                    ),
                ));
            }
            self.validate_call(call)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::tool::types::ScopeClass;
    use serde_json::json;

    fn sample_decl(id: &str, tier: RiskTier) -> ToolDeclaration {
        ToolDeclaration {
            id: ToolId::new(id),
            name: id.to_string(),
            description: "test".into(),
            parameters: json!({
                "type": "object",
                "properties": {},
                "additionalProperties": false
            }),
            risk_tier: tier,
            scope_class: ScopeClass::GlobalMetadata,
            requires_project: false,
        }
    }

    #[test]
    fn registers_and_looks_up() {
        let mut reg = ToolRegistry::new();
        reg.register(sample_decl("list_projects", RiskTier::Safe))
            .unwrap();
        assert!(reg.get_str("list_projects").is_some());
    }

    #[test]
    fn rejects_duplicate_id() {
        let mut reg = ToolRegistry::new();
        reg.register(sample_decl("x", RiskTier::Safe)).unwrap();
        let err = reg.register(sample_decl("x", RiskTier::Safe)).unwrap_err();
        assert_eq!(err.code, error_codes::DUPLICATE_TOOL);
    }

    #[test]
    fn rejects_unsupported_schema_on_register() {
        let mut reg = ToolRegistry::new();
        let mut decl = sample_decl("bad", RiskTier::Safe);
        decl.parameters = json!({
            "type": "object",
            "properties": {},
            "patternProperties": {}
        });
        let err = reg.register(decl).unwrap_err();
        assert_eq!(err.code, error_codes::UNSUPPORTED_SCHEMA);
    }

    #[test]
    fn unknown_tool_on_validate() {
        let reg = ToolRegistry::new();
        let call = ToolCall {
            call_id: "1".into(),
            tool_id: ToolId::new("missing"),
            arguments: json!({}),
        };
        let err = reg.validate_call(&call).unwrap_err();
        assert_eq!(err.code, error_codes::UNKNOWN_TOOL);
    }

    #[test]
    fn provider_callable_excludes_forbidden_write_danger() {
        let mut reg = ToolRegistry::new();
        reg.register(sample_decl("safe_one", RiskTier::Safe))
            .unwrap();
        reg.register(sample_decl("write_one", RiskTier::Write))
            .unwrap();
        reg.register(sample_decl("danger_one", RiskTier::Danger))
            .unwrap();
        reg.register(sample_decl("forbid_one", RiskTier::Forbidden))
            .unwrap();
        let callable: Vec<&str> = reg
            .provider_callable_declarations()
            .iter()
            .map(|d| d.id.as_str())
            .collect();
        assert_eq!(callable, vec!["safe_one"]);
    }

    #[test]
    fn model_cannot_override_risk_via_arguments() {
        let mut reg = ToolRegistry::new();
        reg.register(sample_decl("safe_one", RiskTier::Safe))
            .unwrap();
        let call = ToolCall {
            call_id: "1".into(),
            tool_id: ToolId::new("safe_one"),
            arguments: json!({"risk_tier": "danger"}),
        };
        let err = reg.validate_call(&call).unwrap_err();
        assert_eq!(err.code, error_codes::INVALID_ARGUMENTS);
        assert_eq!(
            reg.get_str("safe_one").unwrap().risk_tier,
            RiskTier::Safe
        );
    }

    #[test]
    fn turn_validation_rejects_tool_not_offered() {
        let mut reg = ToolRegistry::new();
        reg.register(sample_decl("list_projects", RiskTier::Safe))
            .unwrap();
        let offered = HashSet::from(["list_projects".to_string()]);
        let calls = vec![ToolCall {
            call_id: "c1".into(),
            tool_id: ToolId::new("get_project"),
            arguments: json!({}),
        }];
        // get_project not in registry either → TOOL_NOT_OFFERED checked first
        let err = reg
            .validate_turn_tool_calls(&offered, &calls)
            .unwrap_err();
        assert_eq!(err.code, error_codes::TOOL_NOT_OFFERED);
    }

    #[test]
    fn turn_validation_runs_schema() {
        let mut reg = ToolRegistry::new();
        reg.register(ToolDeclaration {
            id: ToolId::new("get_project"),
            name: "get_project".into(),
            description: "t".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "project_id": { "type": "string", "minLength": 1 }
                },
                "required": ["project_id"],
                "additionalProperties": false
            }),
            risk_tier: RiskTier::Safe,
            scope_class: ScopeClass::GlobalMetadata,
            requires_project: false,
        })
        .unwrap();
        let offered = HashSet::from(["get_project".to_string()]);
        let calls = vec![ToolCall {
            call_id: "c1".into(),
            tool_id: ToolId::new("get_project"),
            arguments: json!({}),
        }];
        let err = reg
            .validate_turn_tool_calls(&offered, &calls)
            .unwrap_err();
        assert_eq!(err.code, error_codes::INVALID_ARGUMENTS);
    }
}
