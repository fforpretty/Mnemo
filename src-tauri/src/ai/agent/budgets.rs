//! Hard budgets for read-only Agent tasks (Phase 7-E).

use std::time::Duration;

/// Max model turns (HTTP complete_turn calls) per task.
/// Raised for WRITE auto-apply batches (ADR-030); still gated by wall-clock.
pub const MAX_MODEL_ROUNDS: u32 = 16;
/// Wall-clock limit for one task (excludes nothing — cancel/check between steps).
pub const MAX_TASK_WALL_CLOCK: Duration = Duration::from_secs(120);

/// Default chapter body excerpt (Unicode scalars).
pub const CHAPTER_CONTENT_DEFAULT_CHARS: usize = 4_000;
/// Hard ceiling for chapter body excerpt.
pub const CHAPTER_CONTENT_ABS_MAX_CHARS: usize = 8_000;
/// Knowledge entry serialized field budget.
pub const KNOWLEDGE_ENTRY_MAX_BYTES: usize = 16 * 1024;
/// Single ToolResult JSON serialization cap.
pub const TOOL_RESULT_MAX_BYTES: usize = 32 * 1024;
/// Cumulative tool-result bytes injected into the task context.
pub const TASK_TOOL_RESULTS_MAX_BYTES: usize = 128 * 1024;

/// Truncate a string to at most `max_chars` Unicode scalars.
pub fn truncate_chars(input: &str, max_chars: usize) -> (String, bool) {
    let count = input.chars().count();
    if count <= max_chars {
        return (input.to_string(), false);
    }
    let truncated: String = input.chars().take(max_chars).collect();
    (truncated, true)
}

/// Ensure serialized JSON fits `max_bytes`. Returns truncated marker object if needed.
pub fn enforce_json_byte_cap(value: serde_json::Value, max_bytes: usize) -> (serde_json::Value, usize) {
    let encoded = serde_json::to_vec(&value).unwrap_or_default();
    if encoded.len() <= max_bytes {
        return (value, encoded.len());
    }
    // Replace with a compact truncated envelope — never silently return oversized JSON.
    let marker = serde_json::json!({
        "truncated": true,
        "reason": "tool_result_byte_cap",
        "original_bytes": encoded.len(),
        "max_bytes": max_bytes,
    });
    let marker_bytes = serde_json::to_vec(&marker).map(|v| v.len()).unwrap_or(0);
    (marker, marker_bytes)
}
