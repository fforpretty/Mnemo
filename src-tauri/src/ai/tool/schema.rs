//! Lightweight JSON Schema **subset** validator for tool arguments.
//!
//! ## Supported keywords (fail-closed)
//! Any other keyword in a schema object is **rejected** at schema-check time
//! (registration / validation), so callers cannot assume silent constraints.
//!
//! Allowed keys:
//! - `type`: object | string | number | integer | boolean | array
//! - `properties`, `required`, `additionalProperties` (false/absent → reject unknown)
//! - `enum`
//! - `minLength`, `maxLength`
//! - `minItems`, `maxItems`
//! - `minimum`, `maximum` (numbers)
//! - `items` (single schema for array elements)
//! - `description` (metadata only; not enforced as a constraint)
//!
//! Not a full JSON Schema implementation. Global caps apply regardless of schema.

use serde_json::Value;

use super::types::{error_codes, ToolError};

/// Max UTF-8 bytes of serialized arguments (and of raw provider argument strings).
pub const MAX_ARGUMENTS_BYTES: usize = 32 * 1024;
/// Max nesting depth of JSON values (object/array nesting).
pub const MAX_ARGUMENTS_DEPTH: usize = 8;
/// Hard cap on any single string even if schema allows more.
pub const ABSOLUTE_MAX_STRING_CHARS: usize = 8_000;
/// Hard cap on any array length.
pub const ABSOLUTE_MAX_ARRAY_ITEMS: usize = 100;

/// Keywords permitted in this subset. Anything else fails closed.
pub const ALLOWED_SCHEMA_KEYWORDS: &[&str] = &[
    "type",
    "properties",
    "required",
    "additionalProperties",
    "enum",
    "minLength",
    "maxLength",
    "minItems",
    "maxItems",
    "minimum",
    "maximum",
    "items",
    "description",
];

/// Reject schemas that use unsupported keywords (recursive).
pub fn validate_schema_subset(schema: &Value) -> Result<(), ToolError> {
    validate_schema_node(schema, 0)
}

fn validate_schema_node(schema: &Value, depth: usize) -> Result<(), ToolError> {
    if depth > MAX_ARGUMENTS_DEPTH {
        return Err(ToolError::new(
            "",
            error_codes::UNSUPPORTED_SCHEMA,
            "schema nesting exceeds depth limit",
        ));
    }
    let Some(obj) = schema.as_object() else {
        return Err(ToolError::new(
            "",
            error_codes::UNSUPPORTED_SCHEMA,
            "schema must be a JSON object",
        ));
    };
    for key in obj.keys() {
        if !ALLOWED_SCHEMA_KEYWORDS
            .iter()
            .any(|allowed| *allowed == key.as_str())
        {
            return Err(ToolError::new(
                "",
                error_codes::UNSUPPORTED_SCHEMA,
                format!("unsupported schema keyword '{key}'"),
            ));
        }
    }

    if let Some(props) = obj.get("properties").and_then(|p| p.as_object()) {
        for prop_schema in props.values() {
            validate_schema_node(prop_schema, depth + 1)?;
        }
    }
    if let Some(items) = obj.get("items") {
        validate_schema_node(items, depth + 1)?;
    }
    Ok(())
}

/// Validate `arguments` against a subset schema. `call_id` is copied into ToolError.
pub fn validate_tool_arguments(
    call_id: &str,
    schema: &Value,
    arguments: &Value,
) -> Result<(), ToolError> {
    // Fail closed: refuse to validate against an unsupported schema document.
    validate_schema_subset(schema).map_err(|err| {
        ToolError::new(
            call_id,
            err.code,
            err.message,
        )
    })?;

    let encoded = serde_json::to_vec(arguments).map_err(|_| {
        ToolError::new(
            call_id,
            error_codes::INVALID_ARGUMENTS,
            "arguments are not serializable JSON",
        )
    })?;
    if encoded.len() > MAX_ARGUMENTS_BYTES {
        return Err(ToolError::new(
            call_id,
            error_codes::ARGUMENTS_TOO_LARGE,
            "arguments exceed size limit",
        ));
    }
    if json_depth(arguments) > MAX_ARGUMENTS_DEPTH {
        return Err(ToolError::new(
            call_id,
            error_codes::ARGUMENTS_TOO_DEEP,
            "arguments exceed nesting depth limit",
        ));
    }
    validate_value(call_id, schema, arguments, 0)
}

fn json_depth(value: &Value) -> usize {
    match value {
        Value::Object(map) => 1 + map.values().map(json_depth).max().unwrap_or(0),
        Value::Array(items) => 1 + items.iter().map(json_depth).max().unwrap_or(0),
        _ => 0,
    }
}

fn validate_value(
    call_id: &str,
    schema: &Value,
    value: &Value,
    depth: usize,
) -> Result<(), ToolError> {
    if depth > MAX_ARGUMENTS_DEPTH {
        return Err(ToolError::new(
            call_id,
            error_codes::ARGUMENTS_TOO_DEEP,
            "arguments exceed nesting depth limit",
        ));
    }

    if let Some(enum_vals) = schema.get("enum").and_then(|v| v.as_array()) {
        if !enum_vals.iter().any(|allowed| allowed == value) {
            return Err(invalid(call_id, "value is not in enum"));
        }
    }

    let expected_type = schema.get("type").and_then(|t| t.as_str());
    match expected_type {
        Some("object") => validate_object(call_id, schema, value, depth)?,
        Some("string") => validate_string(call_id, schema, value)?,
        Some("number") => validate_number(call_id, schema, value, false)?,
        Some("integer") => validate_number(call_id, schema, value, true)?,
        Some("boolean") => {
            if !value.is_boolean() {
                return Err(invalid(call_id, "expected boolean"));
            }
        }
        Some("array") => validate_array(call_id, schema, value, depth)?,
        Some(other) => {
            return Err(invalid(
                call_id,
                &format!("unsupported schema type '{other}'"),
            ));
        }
        None => {
            // No type keyword: still apply enum if present; otherwise accept
            // (including null). Callers that need a type must declare `type`.
        }
    }
    Ok(())
}

fn validate_object(
    call_id: &str,
    schema: &Value,
    value: &Value,
    depth: usize,
) -> Result<(), ToolError> {
    let obj = value
        .as_object()
        .ok_or_else(|| invalid(call_id, "expected object"))?;

    if let Some(required) = schema.get("required").and_then(|r| r.as_array()) {
        for key in required {
            let Some(name) = key.as_str() else {
                continue;
            };
            if !obj.contains_key(name) {
                return Err(invalid(
                    call_id,
                    &format!("missing required property '{name}'"),
                ));
            }
        }
    }

    let properties = schema
        .get("properties")
        .and_then(|p| p.as_object())
        .cloned()
        .unwrap_or_default();

    // Default: reject unknown fields (additionalProperties omitted or false).
    let allow_additional = schema
        .get("additionalProperties")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);

    for (key, child) in obj {
        match properties.get(key) {
            Some(prop_schema) => validate_value(call_id, prop_schema, child, depth + 1)?,
            None if allow_additional => {}
            None => {
                return Err(invalid(
                    call_id,
                    &format!("unknown property '{key}'"),
                ));
            }
        }
    }
    Ok(())
}

fn validate_string(call_id: &str, schema: &Value, value: &Value) -> Result<(), ToolError> {
    let s = value
        .as_str()
        .ok_or_else(|| invalid(call_id, "expected string"))?;
    let chars = s.chars().count();
    if chars > ABSOLUTE_MAX_STRING_CHARS {
        return Err(invalid(call_id, "string exceeds absolute length limit"));
    }
    if let Some(min) = schema.get("minLength").and_then(|v| v.as_u64()) {
        if (chars as u64) < min {
            return Err(invalid(call_id, "string shorter than minLength"));
        }
    }
    if let Some(max) = schema.get("maxLength").and_then(|v| v.as_u64()) {
        if (chars as u64) > max {
            return Err(invalid(call_id, "string longer than maxLength"));
        }
    }
    Ok(())
}

fn validate_number(
    call_id: &str,
    schema: &Value,
    value: &Value,
    integer_only: bool,
) -> Result<(), ToolError> {
    let n = value
        .as_f64()
        .ok_or_else(|| invalid(call_id, "expected number"))?;
    if integer_only {
        if let Some(i) = value.as_i64() {
            let _ = i;
        } else if value.as_u64().is_none() {
            // JSON numbers that are not whole integers
            if n.fract() != 0.0 {
                return Err(invalid(call_id, "expected integer"));
            }
        }
    }
    if let Some(min) = schema.get("minimum").and_then(|v| v.as_f64()) {
        if n < min {
            return Err(invalid(call_id, "number below minimum"));
        }
    }
    if let Some(max) = schema.get("maximum").and_then(|v| v.as_f64()) {
        if n > max {
            return Err(invalid(call_id, "number above maximum"));
        }
    }
    Ok(())
}

fn validate_array(
    call_id: &str,
    schema: &Value,
    value: &Value,
    depth: usize,
) -> Result<(), ToolError> {
    let arr = value
        .as_array()
        .ok_or_else(|| invalid(call_id, "expected array"))?;
    if arr.len() > ABSOLUTE_MAX_ARRAY_ITEMS {
        return Err(invalid(call_id, "array exceeds absolute item limit"));
    }
    if let Some(min) = schema.get("minItems").and_then(|v| v.as_u64()) {
        if (arr.len() as u64) < min {
            return Err(invalid(call_id, "array shorter than minItems"));
        }
    }
    if let Some(max) = schema.get("maxItems").and_then(|v| v.as_u64()) {
        if (arr.len() as u64) > max {
            return Err(invalid(call_id, "array longer than maxItems"));
        }
    }
    if let Some(items_schema) = schema.get("items") {
        for item in arr {
            validate_value(call_id, items_schema, item, depth + 1)?;
        }
    }
    Ok(())
}

fn invalid(call_id: &str, message: &str) -> ToolError {
    ToolError::new(call_id, error_codes::INVALID_ARGUMENTS, message)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn object_schema() -> Value {
        json!({
            "type": "object",
            "properties": {
                "project_id": { "type": "string", "minLength": 1, "maxLength": 64 },
                "limit": { "type": "integer", "minimum": 1, "maximum": 10 },
                "kind": { "type": "string", "enum": ["a", "b"] }
            },
            "required": ["project_id"],
            "additionalProperties": false
        })
    }

    #[test]
    fn rejects_non_object_root() {
        let err = validate_tool_arguments("c", &object_schema(), &json!("x")).unwrap_err();
        assert_eq!(err.code, error_codes::INVALID_ARGUMENTS);
    }

    #[test]
    fn rejects_missing_required() {
        let err = validate_tool_arguments("c", &object_schema(), &json!({})).unwrap_err();
        assert!(err.message.contains("missing required"));
    }

    #[test]
    fn rejects_wrong_type() {
        let err = validate_tool_arguments(
            "c",
            &object_schema(),
            &json!({"project_id": 1}),
        )
        .unwrap_err();
        assert_eq!(err.code, error_codes::INVALID_ARGUMENTS);
    }

    #[test]
    fn rejects_unknown_field() {
        let err = validate_tool_arguments(
            "c",
            &object_schema(),
            &json!({"project_id": "p", "extra": true}),
        )
        .unwrap_err();
        assert!(err.message.contains("unknown property"));
    }

    #[test]
    fn rejects_enum_out_of_range() {
        let err = validate_tool_arguments(
            "c",
            &object_schema(),
            &json!({"project_id": "p", "kind": "z"}),
        )
        .unwrap_err();
        assert!(err.message.contains("enum"));
    }

    #[test]
    fn rejects_overlong_string() {
        let long = "x".repeat(100);
        let schema = json!({
            "type": "object",
            "properties": { "q": { "type": "string", "maxLength": 10 } },
            "required": ["q"],
            "additionalProperties": false
        });
        let err = validate_tool_arguments("c", &schema, &json!({"q": long})).unwrap_err();
        assert!(err.message.contains("maxLength") || err.message.contains("length"));
    }

    #[test]
    fn rejects_oversized_array() {
        let schema = json!({
            "type": "object",
            "properties": {
                "ids": { "type": "array", "maxItems": 2, "items": { "type": "string" } }
            },
            "required": ["ids"],
            "additionalProperties": false
        });
        let err = validate_tool_arguments(
            "c",
            &schema,
            &json!({"ids": ["a", "b", "c"]}),
        )
        .unwrap_err();
        assert!(err.message.contains("maxItems") || err.message.contains("array"));
    }

    #[test]
    fn rejects_too_large_payload() {
        let big = "y".repeat(MAX_ARGUMENTS_BYTES);
        let schema = json!({
            "type": "object",
            "properties": { "q": { "type": "string", "maxLength": 100000 } },
            "required": ["q"],
            "additionalProperties": false
        });
        let err = validate_tool_arguments("c", &schema, &json!({"q": big})).unwrap_err();
        assert_eq!(err.code, error_codes::ARGUMENTS_TOO_LARGE);
    }

    #[test]
    fn rejects_too_deep_nesting() {
        let mut v = json!({"x": 1});
        for _ in 0..20 {
            v = json!({"n": v});
        }
        let schema = json!({
            "type": "object",
            "additionalProperties": true
        });
        let err = validate_tool_arguments("c", &schema, &v).unwrap_err();
        assert_eq!(err.code, error_codes::ARGUMENTS_TOO_DEEP);
    }

    #[test]
    fn accepts_valid_object() {
        validate_tool_arguments(
            "c",
            &object_schema(),
            &json!({"project_id": "p1", "limit": 3, "kind": "a"}),
        )
        .unwrap();
    }

    #[test]
    fn rejects_unknown_schema_keyword() {
        let schema = json!({
            "type": "object",
            "properties": {
                "q": { "type": "string", "pattern": "^[a-z]+$" }
            },
            "additionalProperties": false
        });
        let err = validate_schema_subset(&schema).unwrap_err();
        assert_eq!(err.code, error_codes::UNSUPPORTED_SCHEMA);
        assert!(err.message.contains("pattern"));
    }

    #[test]
    fn validate_args_rejects_schema_with_unknown_keyword() {
        let schema = json!({
            "type": "object",
            "properties": {},
            "additionalProperties": false,
            "oneOf": []
        });
        let err = validate_tool_arguments("c", &schema, &json!({})).unwrap_err();
        assert_eq!(err.code, error_codes::UNSUPPORTED_SCHEMA);
    }

    #[test]
    fn null_rejected_when_type_declared() {
        let schema = json!({
            "type": "object",
            "properties": { "q": { "type": "string" } },
            "required": ["q"],
            "additionalProperties": false
        });
        let err = validate_tool_arguments("c", &schema, &json!({"q": null})).unwrap_err();
        assert_eq!(err.code, error_codes::INVALID_ARGUMENTS);
    }

    #[test]
    fn null_accepted_when_type_omitted_with_enum_only_or_no_constraint() {
        // No `type`: enum still applies; bare accept without enum.
        let loose = json!({
            "type": "object",
            "properties": { "q": { "description": "anything" } },
            "additionalProperties": false
        });
        validate_tool_arguments("c", &loose, &json!({"q": null})).unwrap();
    }

    #[test]
    fn minimum_maximum_boundaries() {
        let schema = json!({
            "type": "object",
            "properties": {
                "n": { "type": "number", "minimum": 1.0, "maximum": 3.0 }
            },
            "required": ["n"],
            "additionalProperties": false
        });
        validate_tool_arguments("c", &schema, &json!({"n": 1.0})).unwrap();
        validate_tool_arguments("c", &schema, &json!({"n": 3.0})).unwrap();
        assert!(validate_tool_arguments("c", &schema, &json!({"n": 0.999}))
            .unwrap_err()
            .message
            .contains("minimum"));
        assert!(validate_tool_arguments("c", &schema, &json!({"n": 3.001}))
            .unwrap_err()
            .message
            .contains("maximum"));
    }

    #[test]
    fn integer_rejects_fractional() {
        let schema = json!({
            "type": "object",
            "properties": {
                "n": { "type": "integer", "minimum": 1, "maximum": 10 }
            },
            "required": ["n"],
            "additionalProperties": false
        });
        validate_tool_arguments("c", &schema, &json!({"n": 2})).unwrap();
        let err = validate_tool_arguments("c", &schema, &json!({"n": 2.5})).unwrap_err();
        assert!(err.message.contains("integer"));
    }

    #[test]
    fn nested_array_depth_boundary() {
        let schema = json!({
            "type": "object",
            "properties": {
                "tree": {
                    "type": "array",
                    "items": {
                        "type": "array",
                        "items": { "type": "string" }
                    }
                }
            },
            "required": ["tree"],
            "additionalProperties": false
        });
        validate_tool_arguments("c", &schema, &json!({"tree": [["a"], ["b"]]})).unwrap();

        let mut deep = json!("leaf");
        for _ in 0..20 {
            deep = json!([deep]);
        }
        let deep_schema = json!({
            "type": "object",
            "properties": { "tree": { "type": "array", "items": {} } },
            "required": ["tree"],
            "additionalProperties": false
        });
        // items: {} has no unsupported keys and no type — still depth-capped on value.
        let err = validate_tool_arguments("c", &deep_schema, &json!({"tree": deep})).unwrap_err();
        assert_eq!(err.code, error_codes::ARGUMENTS_TOO_DEEP);
    }
}
