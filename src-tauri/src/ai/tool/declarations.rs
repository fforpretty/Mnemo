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
            id: ToolId::new("open_writing_project"),
            name: "open_writing_project".into(),
            description: "Navigate the OPALUS UI to open a project's Writing workspace. Use when the user asks to open/switch to a project. Does not invent ids — pass project_id from list_projects/get_project.".into(),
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
            id: ToolId::new("open_chapter"),
            name: "open_chapter".into(),
            description: "Navigate the OPALUS UI to open a chapter in Writing. Use when the user asks to open a specific chapter. Requires project_id and chapter_id from prior tool results.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "project_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                    "chapter_id": { "type": "string", "minLength": 1, "maxLength": 64 }
                },
                "required": ["project_id", "chapter_id"],
                "additionalProperties": false
            }),
            risk_tier: RiskTier::Safe,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        ToolDeclaration {
            id: ToolId::new("open_knowledge_entry"),
            name: "open_knowledge_entry".into(),
            description: "Navigate the OPALUS UI to open a knowledge entry. Use when the user asks to open a setting/entry. Requires project_id and entry_id from prior tool results.".into(),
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
        ToolDeclaration {
            id: ToolId::new("search_project"),
            name: "search_project".into(),
            description: "Search chapters and knowledge entries within one project (titles/content LIKE). Requires project scope.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "project_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                    "query": { "type": "string", "minLength": 1, "maxLength": 500 },
                    "type_id": {
                        "type": "string",
                        "minLength": 1,
                        "maxLength": 64,
                        "description": "Optional knowledge type UUID from list_knowledge_types (not a name slug)."
                    },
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
            id: ToolId::new("list_knowledge_types"),
            name: "list_knowledge_types".into(),
            description: "List knowledge types usable in a project (builtin + custom): id UUID, name, description, is_builtin. Call this before create_knowledge_entry or filtering by type_id — type_id must be the returned id, never a name slug like character. If nothing fits, create_knowledge_type then use the new id.".into(),
            parameters: project_id_required_params(),
            risk_tier: RiskTier::Safe,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        ToolDeclaration {
            id: ToolId::new("list_knowledge_entries"),
            name: "list_knowledge_entries".into(),
            description: "List knowledge entries for a project (id, name, type, summary). Not full custom field dumps. Optional type_id must be a UUID from list_knowledge_types.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "project_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                    "type_id": {
                        "type": "string",
                        "minLength": 1,
                        "maxLength": 64,
                        "description": "Optional knowledge type UUID from list_knowledge_types (not a name slug)."
                    }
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
        ToolDeclaration {
            id: ToolId::new("list_relationships"),
            name: "list_relationships".into(),
            description: "List formal relationships for a chapter or knowledge entry (type, direction, counterpart ids/names). Does not include pending suggestions.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "project_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                    "focus_kind": {
                        "type": "string",
                        "enum": ["chapter", "knowledge_entry"],
                        "description": "Whether focus_id is a chapter or knowledge entry."
                    },
                    "focus_id": { "type": "string", "minLength": 1, "maxLength": 64 }
                },
                "required": ["project_id", "focus_kind", "focus_id"],
                "additionalProperties": false
            }),
            risk_tier: RiskTier::Safe,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        ToolDeclaration {
            id: ToolId::new("get_staged_import_summary"),
            name: "get_staged_import_summary".into(),
            description: "Summarize a user-staged text import (from the Import UI or Agent attach). Returns label, char count, and chapter preview titles — not the full body. Use before apply_staged_import.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "staged_import_id": {
                        "type": "string",
                        "minLength": 1,
                        "maxLength": 64
                    },
                    "mode": {
                        "type": "string",
                        "enum": ["single", "split_md_headings"],
                        "description": "Preview split mode. Default single (one chapter)."
                    }
                },
                "required": ["staged_import_id"],
                "additionalProperties": false
            }),
            risk_tier: RiskTier::Safe,
            scope_class: ScopeClass::GlobalMetadata,
            requires_project: false,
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
            description: "Create a new writing project (global WRITE; works without a bound project). When the user wants a first chapter in the same request, finish it in THIS call: pass chapter_title + chapter_content, or staged_import_id for attached/pasted drafts. Do not create an empty project and wait for a follow-up tool. volume_title alone does not invent an empty chapter.".into(),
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
                        "description": "Optional first volume title. Creates a volume when set (or when a chapter/import seed is set; default Volume 1). Does not create a chapter by itself."
                    },
                    "chapter_title": {
                        "type": "string",
                        "minLength": 1,
                        "maxLength": 200,
                        "description": "Optional first chapter title. With chapter_content, creates that chapter. With staged_import_id + mode single, used as the imported chapter title."
                    },
                    "chapter_content": {
                        "type": "string",
                        "maxLength": 8000,
                        "description": "Optional Markdown/plain body for the first chapter. Prefer with chapter_title. For longer attached drafts, use staged_import_id instead."
                    },
                    "staged_import_id": {
                        "type": "string",
                        "minLength": 1,
                        "maxLength": 64,
                        "description": "Optional staged import id from the user attach/paste flow. Creates a volume and imports chapters in the same create_project call."
                    },
                    "import_mode": {
                        "type": "string",
                        "enum": ["single", "split_md_headings"],
                        "description": "How to split staged_import_id (default single)."
                    }
                },
                "required": ["name"],
                "additionalProperties": false
            }),
            risk_tier: RiskTier::Write,
            scope_class: ScopeClass::GlobalMetadata,
            requires_project: false,
        },
        // ——— WRITE: chapter create + staged import ———
        ToolDeclaration {
            id: ToolId::new("create_chapter"),
            name: "create_chapter".into(),
            description: "Create a chapter in a volume. Optional initial Markdown/plain body (max 32000 chars). For large drafts, stage via import and use apply_staged_import instead.".into(),
            parameters: project_scoped_params(
                json!({
                    "volume_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                    "title": { "type": "string", "minLength": 1, "maxLength": 200 },
                    "content": {
                        "type": "string",
                        "maxLength": 32000,
                        "description": "Optional initial chapter body."
                    },
                    "parent_id": {
                        "type": "string",
                        "minLength": 1,
                        "maxLength": 64,
                        "description": "Optional parent chapter id."
                    }
                }),
                &["volume_id", "title"],
            ),
            risk_tier: RiskTier::Write,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        ToolDeclaration {
            id: ToolId::new("apply_staged_import"),
            name: "apply_staged_import".into(),
            description: "Apply a staged text import into a volume as one or more chapters. Requires a staged_import_id from the user attach/import flow. Does not read arbitrary filesystem paths.".into(),
            parameters: project_scoped_params(
                json!({
                    "staged_import_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                    "volume_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                    "mode": {
                        "type": "string",
                        "enum": ["single", "split_md_headings"],
                        "description": "single = one chapter; split_md_headings = split on # / ##."
                    },
                    "title_overrides": {
                        "type": "array",
                        "items": { "type": "string", "minLength": 1, "maxLength": 200 },
                        "description": "Optional titles matching planned chapter count."
                    }
                }),
                &["staged_import_id", "volume_id"],
            ),
            risk_tier: RiskTier::Write,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        // ——— WRITE: tag family (7-F reference family) ———
        ToolDeclaration {
            id: ToolId::new("create_tag"),
            name: "create_tag".into(),
            description: "Create a new tag in the project.".into(),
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
            description: "Rename an existing tag.".into(),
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
            description: "Attach an existing tag to a knowledge entry.".into(),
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
            description: "Detach a tag from a knowledge entry.".into(),
            parameters: project_scoped_params(json!({
                "entry_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                "tag_id": { "type": "string", "minLength": 1, "maxLength": 64 }
            }), &["entry_id", "tag_id"]),
            risk_tier: RiskTier::Write,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        // ——— WRITE: knowledge types + entry metadata ———
        ToolDeclaration {
            id: ToolId::new("create_knowledge_type"),
            name: "create_knowledge_type".into(),
            description: "Create a custom knowledge type in the project when builtins (Character, Location, …) do not fit. Returns the new type UUID for create_knowledge_entry. Prefer an existing type from list_knowledge_types when it fits; do not invent type_id values.".into(),
            parameters: project_scoped_params(json!({
                "name": {
                    "type": "string",
                    "minLength": 1,
                    "maxLength": 100,
                    "description": "Display name for the custom type (must be unique in the project)."
                },
                "description": {
                    "type": "string",
                    "maxLength": 1000,
                    "description": "Optional short description of what this type is for."
                }
            }), &["name"]),
            risk_tier: RiskTier::Write,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        ToolDeclaration {
            id: ToolId::new("update_knowledge_entry"),
            name: "update_knowledge_entry".into(),
            description: "Update a knowledge entry's name/summary/content/custom_fields. Omitted fields are kept.".into(),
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
            description: "Create a knowledge entry of the given type. type_id must be a UUID from list_knowledge_types or a just-created create_knowledge_type id (e.g. builtin Character), never a name slug like character or person.".into(),
            parameters: project_scoped_params(json!({
                "type_id": {
                    "type": "string",
                    "minLength": 1,
                    "maxLength": 64,
                    "description": "Knowledge type UUID from list_knowledge_types (not a name slug)."
                },
                "name": { "type": "string", "minLength": 1, "maxLength": 200 },
                "summary": { "type": "string", "maxLength": 4000 },
                "content": { "type": "string", "maxLength": 8000 }
            }), &["type_id", "name"]),
            risk_tier: RiskTier::Write,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        // ——— WRITE: relationships (gated by Settings; default off) ———
        ToolDeclaration {
            id: ToolId::new("create_relationship"),
            name: "create_relationship".into(),
            description: "Create a formal relationship between two entities in a project. Allowed pairs: knowledge_entry↔knowledge_entry, or chapter↔knowledge_entry. Prefer list_relationships first to avoid duplicates.".into(),
            parameters: project_scoped_params(json!({
                "source_type": {
                    "type": "string",
                    "enum": ["chapter", "knowledge_entry"]
                },
                "source_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                "target_type": {
                    "type": "string",
                    "enum": ["chapter", "knowledge_entry"]
                },
                "target_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                "relationship_type": {
                    "type": "string",
                    "minLength": 1,
                    "maxLength": 100,
                    "description": "Short type label, e.g. mentions, related_to."
                },
                "description": { "type": "string", "maxLength": 2000 }
            }), &["source_type", "source_id", "target_type", "target_id", "relationship_type"]),
            risk_tier: RiskTier::Write,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        ToolDeclaration {
            id: ToolId::new("delete_relationship"),
            name: "delete_relationship".into(),
            description: "Delete one formal relationship by id (undoable WRITE). Use list_relationships to obtain the id.".into(),
            parameters: project_scoped_params(json!({
                "relationship_id": { "type": "string", "minLength": 1, "maxLength": 64 }
            }), &["relationship_id"]),
            risk_tier: RiskTier::Write,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        // ——— WRITE: chapter title ———
        ToolDeclaration {
            id: ToolId::new("rename_chapter"),
            name: "rename_chapter".into(),
            description: "Rename a chapter's title only (does not change body). Use when the user asks to change/rename a chapter title.".into(),
            parameters: project_scoped_params(json!({
                "chapter_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                "title": {
                    "type": "string",
                    "minLength": 1,
                    "maxLength": 200,
                    "description": "New chapter title."
                }
            }), &["chapter_id", "title"]),
            risk_tier: RiskTier::Write,
            scope_class: ScopeClass::ProjectContent,
            requires_project: true,
        },
        // ——— WRITE: protected chapter body (7-G; diff + hash precondition) ———
        ToolDeclaration {
            id: ToolId::new("edit_chapter_content"),
            name: "edit_chapter_content".into(),
            description: "Replace a chapter's Markdown body (full replacement). Fails if the body changed since this edit was prepared. Does not rename the chapter — use rename_chapter for titles.".into(),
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
            description: "Delete a tag from the project (destructive).".into(),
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
            description: "Permanently delete a knowledge entry (destructive).".into(),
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
            description: "Permanently delete a chapter and its sub-chapters (destructive).".into(),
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
            description: "Permanently delete an entire project and all its data (destructive, irreversible).".into(),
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
        assert_eq!(reg.len(), 13);
        for d in reg.iter() {
            assert_eq!(d.risk_tier, RiskTier::Safe);
        }
        let project_tools = [
            "search_project",
            "list_chapters",
            "get_chapter",
            "list_knowledge_types",
            "list_knowledge_entries",
            "get_knowledge_entry",
            "list_relationships",
            "open_chapter",
            "open_knowledge_entry",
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
        assert!(!reg.get_str("open_writing_project").unwrap().requires_project);
        assert!(!reg
            .get_str("get_staged_import_summary")
            .unwrap()
            .requires_project);
    }

    #[test]
    fn provider_callable_matches_all_default_safe() {
        let reg = build_default_safe_registry();
        assert_eq!(reg.provider_callable_declarations().len(), 13);
    }
}
