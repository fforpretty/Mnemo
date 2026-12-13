//! First SAFE tool declarations (Phase 7-D). Declarations only — no Service handlers.

use serde_json::json;

use super::registry::ToolRegistry;
use super::types::{RiskTier, ScopeClass, ToolDeclaration, ToolId};

/// Default max chapter body characters exposed via future get_chapter reads (7-E).
pub const DEFAULT_CHAPTER_CONTENT_MAX_CHARS: u64 = 4_000;
/// Hard ceiling for the optional max_content_chars argument.
pub const CHAPTER_CONTENT_ABS_MAX_CHARS: u64 = 8_000;

fn project_id_required_params() -> serde_json::Value {
    json!({
        "type": "object",
        "properties": {
            "project_id": {
                "type": "string",
                "minLength": 1,
                "maxLength": 64,
                "description": "Target project id (must match authorized bound project at execution)."
            }
        },
        "required": ["project_id"],
        "additionalProperties": false
    })
}

/// Build the Phase 7-D allowlist registry (SAFE tools only for Provider Schema).
pub fn build_default_safe_registry() -> ToolRegistry {
    let mut registry = ToolRegistry::new();
    for decl in default_safe_declarations() {
        registry
            .register(decl)
            .expect("default SAFE tool ids must be unique");
    }
    registry
}

pub fn default_safe_declarations() -> Vec<ToolDeclaration> {
    vec![
        ToolDeclaration {
            id: ToolId::new("list_projects"),
            name: "list_projects".into(),
            description: "List local projects (metadata only: id, name, status, timestamps). No chapter or knowledge body content.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "include_archived": {
                        "type": "boolean",
                        "description": "When true, include archived projects."
                    }
                },
                "additionalProperties": false
            }),
            risk_tier: RiskTier::Safe,
            scope_class: ScopeClass::GlobalMetadata,
            requires_project: false,
        },
        ToolDeclaration {
            id: ToolId::new("get_project"),
            name: "get_project".into(),
            description: "Get one project metadata record by id. Does not return chapter or knowledge bodies.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "project_id": {
                        "type": "string",
                        "minLength": 1,
                        "maxLength": 64
                    }
                },
                "required": ["project_id"],
                "additionalProperties": false
            }),
            risk_tier: RiskTier::Safe,
            scope_class: ScopeClass::GlobalMetadata,
            requires_project: false,
        },
        ToolDeclaration {
            id: ToolId::new("search_project"),
            name: "search_project".into(),
            description: "Search chapters and knowledge entries within one project (titles/content LIKE). Requires project scope.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "project_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                    "query": { "type": "string", "minLength": 1, "maxLength": 500 },
                    "type_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                    "tag_id": { "type": "string", "minLength": 1, "maxLength": 64 }
                },
                "required": ["project_id", "query"],
                "additionalProperties": false
            }),
            risk_tier: RiskTier::Safe,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        ToolDeclaration {
            id: ToolId::new("list_chapters"),
            name: "list_chapters".into(),
            description: "List chapters for a project (metadata: id, title, volume, order). Does not return full body text.".into(),
            parameters: project_id_required_params(),
            risk_tier: RiskTier::Safe,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        ToolDeclaration {
            id: ToolId::new("get_chapter"),
            name: "get_chapter".into(),
            description: "Get chapter metadata and an optional truncated body excerpt. Body is never unbounded; use max_content_chars.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "project_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                    "chapter_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                    "include_content": {
                        "type": "boolean",
                        "description": "When true, include a truncated Markdown body excerpt."
                    },
                    "max_content_chars": {
                        "type": "integer",
                        "minimum": 1,
                        "maximum": CHAPTER_CONTENT_ABS_MAX_CHARS,
                        "description": "Max Unicode scalar values of body excerpt when include_content is true."
                    }
                },
                "required": ["project_id", "chapter_id"],
                "additionalProperties": false
            }),
            risk_tier: RiskTier::Safe,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        ToolDeclaration {
            id: ToolId::new("list_knowledge_entries"),
            name: "list_knowledge_entries".into(),
            description: "List knowledge entries for a project (id, name, type, summary). Not full custom field dumps.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "project_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                    "type_id": { "type": "string", "minLength": 1, "maxLength": 64 }
                },
                "required": ["project_id"],
                "additionalProperties": false
            }),
            risk_tier: RiskTier::Safe,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        ToolDeclaration {
            id: ToolId::new("get_knowledge_entry"),
            name: "get_knowledge_entry".into(),
            description: "Get one knowledge entry in a project (metadata + fields as stored). Requires project scope.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "project_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                    "entry_id": { "type": "string", "minLength": 1, "maxLength": 64 }
                },
                "required": ["project_id", "entry_id"],
                "additionalProperties": false
            }),
            risk_tier: RiskTier::Safe,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
    ]
}

/// Build the **write-capable** Agent registry (SAFE + WRITE + DANGER).
///
/// WRITE/DANGER declarations are exposed to the model so it can *propose* them,
/// but the runtime intercepts those tiers and never executes without a Proposal
/// + Confirmation Ticket (ADR-030).
pub fn build_default_agent_registry() -> ToolRegistry {
    let mut registry = ToolRegistry::new();
    for decl in default_safe_declarations() {
        registry
            .register(decl)
            .expect("default SAFE tool ids must be unique");
    }
    for decl in default_mutating_declarations() {
        registry
            .register(decl)
            .expect("default mutating tool ids must be unique");
    }
    registry
}

fn project_scoped_params(extra: serde_json::Value, required: &[&str]) -> serde_json::Value {
    let mut props = serde_json::Map::new();
    props.insert(
        "project_id".into(),
        json!({ "type": "string", "minLength": 1, "maxLength": 64 }),
    );
    if let Some(extra_obj) = extra.as_object() {
        for (key, value) in extra_obj {
            props.insert(key.clone(), value.clone());
        }
    }
    let mut required_all: Vec<String> = vec!["project_id".into()];
    for key in required {
        if *key != "project_id" {
            required_all.push((*key).to_string());
        }
    }
    json!({
        "type": "object",
        "properties": props,
        "required": required_all,
        "additionalProperties": false
    })
}

/// WRITE + DANGER + protected-content declarations (Phase 7-F/7-G/7-H).
pub fn default_mutating_declarations() -> Vec<ToolDeclaration> {
    vec![
        // ——— WRITE: create project (global; works unbound) ———
        ToolDeclaration {
            id: ToolId::new("create_project"),
            name: "create_project".into(),
            description: "Create a new writing project (global WRITE; works without a bound project). Optionally seed a first volume + chapter with initial Markdown body. Requires user confirmation before it is applied.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "name": {
                        "type": "string",
                        "minLength": 1,
                        "maxLength": 200,
                        "description": "Project title."
                    },
                    "description": {
                        "type": "string",
                        "maxLength": 4000,
                        "description": "Optional project synopsis / description."
                    },
                    "volume_title": {
                        "type": "string",
                        "minLength": 1,
                        "maxLength": 200,
                        "description": "Optional first volume title. If any seed field is set, a volume is created (default Volume 1)."
                    },
                    "chapter_title": {
                        "type": "string",
                        "minLength": 1,
                        "maxLength": 200,
                        "description": "Optional first chapter title. If any seed field is set, a chapter is created (default Chapter 1)."
                    },
                    "chapter_content": {
                        "type": "string",
                        "maxLength": 8000,
                        "description": "Optional Markdown body for the first chapter."
                    }
                },
                "required": ["name"],
                "additionalProperties": false
            }),
            risk_tier: RiskTier::Write,
            scope_class: ScopeClass::GlobalMetadata,
            requires_project: false,
        },
        // ——— WRITE: tag family (7-F reference family) ———
        ToolDeclaration {
            id: ToolId::new("create_tag"),
            name: "create_tag".into(),
            description: "Create a new tag in the project. WRITE: requires user confirmation before it is applied.".into(),
            parameters: project_scoped_params(json!({
                "name": { "type": "string", "minLength": 1, "maxLength": 100 }
            }), &["name"]),
            risk_tier: RiskTier::Write,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        ToolDeclaration {
            id: ToolId::new("rename_tag"),
            name: "rename_tag".into(),
            description: "Rename an existing tag. WRITE: requires user confirmation.".into(),
            parameters: project_scoped_params(json!({
                "tag_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                "name": { "type": "string", "minLength": 1, "maxLength": 100 }
            }), &["tag_id", "name"]),
            risk_tier: RiskTier::Write,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        ToolDeclaration {
            id: ToolId::new("attach_tag_to_entry"),
            name: "attach_tag_to_entry".into(),
            description: "Attach an existing tag to a knowledge entry. WRITE: requires user confirmation.".into(),
            parameters: project_scoped_params(json!({
                "entry_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                "tag_id": { "type": "string", "minLength": 1, "maxLength": 64 }
            }), &["entry_id", "tag_id"]),
            risk_tier: RiskTier::Write,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        ToolDeclaration {
            id: ToolId::new("detach_tag_from_entry"),
            name: "detach_tag_from_entry".into(),
            description: "Detach a tag from a knowledge entry. WRITE: requires user confirmation.".into(),
            parameters: project_scoped_params(json!({
                "entry_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                "tag_id": { "type": "string", "minLength": 1, "maxLength": 64 }
            }), &["entry_id", "tag_id"]),
            risk_tier: RiskTier::Write,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        // ——— WRITE: knowledge entry metadata ———
        ToolDeclaration {
            id: ToolId::new("update_knowledge_entry"),
            name: "update_knowledge_entry".into(),
            description: "Update a knowledge entry's name/summary/content/custom_fields. Omitted fields are kept. WRITE: requires user confirmation.".into(),
            parameters: project_scoped_params(json!({
                "entry_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                "name": { "type": "string", "minLength": 1, "maxLength": 200 },
                "summary": { "type": "string", "maxLength": 4000 },
                "content": { "type": "string", "maxLength": 8000 },
                "custom_fields": { "type": "string", "maxLength": 8000 }
            }), &["entry_id"]),
            risk_tier: RiskTier::Write,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        ToolDeclaration {
            id: ToolId::new("create_knowledge_entry"),
            name: "create_knowledge_entry".into(),
            description: "Create a knowledge entry of the given type. WRITE: requires user confirmation.".into(),
            parameters: project_scoped_params(json!({
                "type_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                "name": { "type": "string", "minLength": 1, "maxLength": 200 },
                "summary": { "type": "string", "maxLength": 4000 },
                "content": { "type": "string", "maxLength": 8000 }
            }), &["type_id", "name"]),
            risk_tier: RiskTier::Write,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        // ——— WRITE: protected chapter body (7-G; diff + hash precondition) ———
        ToolDeclaration {
            id: ToolId::new("edit_chapter_content"),
            name: "edit_chapter_content".into(),
            description: "Propose a full replacement of a chapter's Markdown body. Requires user diff review + confirmation; conflict if the body changed since proposal (ADR-031).".into(),
            parameters: project_scoped_params(json!({
                "chapter_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                "after": { "type": "string", "maxLength": 8000 },
                "note": { "type": "string", "maxLength": 500 }
            }), &["chapter_id", "after"]),
            risk_tier: RiskTier::Write,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        // ——— DANGER: deletes (7-H; preview + strong confirm) ———
        ToolDeclaration {
            id: ToolId::new("delete_tag"),
            name: "delete_tag".into(),
            description: "Delete a tag from the project. DANGER: requires preview + strong confirmation.".into(),
            parameters: project_scoped_params(json!({
                "tag_id": { "type": "string", "minLength": 1, "maxLength": 64 }
            }), &["tag_id"]),
            risk_tier: RiskTier::Danger,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        ToolDeclaration {
            id: ToolId::new("delete_knowledge_entry"),
            name: "delete_knowledge_entry".into(),
            description: "Permanently delete a knowledge entry. DANGER: requires preview + strong confirmation.".into(),
            parameters: project_scoped_params(json!({
                "entry_id": { "type": "string", "minLength": 1, "maxLength": 64 }
            }), &["entry_id"]),
            risk_tier: RiskTier::Danger,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        ToolDeclaration {
            id: ToolId::new("delete_chapter"),
            name: "delete_chapter".into(),
            description: "Permanently delete a chapter and its sub-chapters. DANGER: requires preview + strong confirmation.".into(),
            parameters: project_scoped_params(json!({
                "chapter_id": { "type": "string", "minLength": 1, "maxLength": 64 }
            }), &["chapter_id"]),
            risk_tier: RiskTier::Danger,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        ToolDeclaration {
            id: ToolId::new("delete_project"),
            name: "delete_project".into(),
            description: "Permanently delete an entire project and all its data. DANGER: requires strong confirmation; irreversible.".into(),
            parameters: project_scoped_params(json!({}), &[]),
            risk_tier: RiskTier::Danger,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::tool::types::RiskTier;

    #[test]
    fn default_registry_is_all_safe_and_unique() {
        let reg = build_default_safe_registry();
        assert_eq!(reg.len(), 7);
        for d in reg.iter() {
            assert_eq!(d.risk_tier, RiskTier::Safe);
        }
        let project_tools = [
            "search_project",
            "list_chapters",
            "get_chapter",
            "list_knowledge_entries",
            "get_knowledge_entry",
        ];
        for id in project_tools {
            let d = reg.get_str(id).unwrap();
            assert!(d.requires_project);
            assert_eq!(d.scope_class, ScopeClass::ProjectContent);
        }
        assert!(!reg.get_str("list_projects").unwrap().requires_project);
        assert_eq!(
            reg.get_str("list_projects").unwrap().scope_class,
            ScopeClass::GlobalMetadata
        );
    }

    #[test]
    fn provider_callable_matches_all_default_safe() {
        let reg = build_default_safe_registry();
        assert_eq!(reg.provider_callable_declarations().len(), 7);
    }
}
