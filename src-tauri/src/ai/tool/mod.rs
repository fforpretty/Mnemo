//! Provider-neutral tool protocol (Phase 7-D).
//!
//! Declarations, registry, schema validation, and OpenAI tools translation.
//! No Agent Runtime, no Service dispatch, no tool execution loop.

pub mod declarations;
pub mod openai_tools;
pub mod registry;
pub mod schema;
pub mod types;

// Re-exports form the stable protocol surface for later Runtime wiring (7-E).
#[allow(unused_imports)]
pub use declarations::{
    build_default_agent_registry, build_default_safe_registry, default_mutating_declarations,
    default_safe_declarations, CHAPTER_CONTENT_ABS_MAX_CHARS, DEFAULT_CHAPTER_CONTENT_MAX_CHARS,
};
#[allow(unused_imports)]
pub use openai_tools::{
    declarations_to_openai_tools, offered_tool_ids_from_openai_tools, openai_tool_error_message,
    openai_tool_result_message, tool_calls_from_openai_message, ProviderToolCapability,
};
pub use registry::ToolRegistry;
#[allow(unused_imports)]
pub use schema::{validate_schema_subset, validate_tool_arguments, ALLOWED_SCHEMA_KEYWORDS};
#[allow(unused_imports)]
pub use types::{
    error_codes, RiskTier, ScopeClass, ToolCall, ToolDeclaration, ToolError, ToolId, ToolResult,
};
