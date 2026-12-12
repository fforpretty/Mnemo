//! Lightweight JSON validation for KnowledgeType.schema and KnowledgeEntry.custom_fields (ADR-016).

use std::collections::HashSet;

use serde_json::{json, Map, Value};

use crate::error::AppError;

const ALLOWED_FIELD_TYPES: &[&str] = &["text", "textarea", "number", "boolean"];

/// Normalize and validate `KnowledgeType.schema` for create/update writes.
///
/// - `None` / blank / `{}` → `"{}"` (legacy empty).
/// - Non-empty objects must include a `fields` array of `{ key, label, type }`.
/// - Invalid input is rejected; never silently rewritten to `{}`.
pub fn normalize_schema(schema: Option<&str>) -> Result<String, AppError> {
    let value = schema.unwrap_or("{}").trim();
    if value.is_empty() {
        return Ok("{}".to_string());
    }

    let parsed: Value = serde_json::from_str(value)
        .map_err(|_| AppError::Validation("knowledge type schema is not valid JSON".to_string()))?;

    let object = parsed.as_object().ok_or_else(|| {
        AppError::Validation("knowledge type schema root must be a JSON object".to_string())
    })?;

    if object.is_empty() {
        return Ok("{}".to_string());
    }

    let fields_value = object.get("fields").ok_or_else(|| {
        AppError::Validation("knowledge type schema must include a fields array".to_string())
    })?;

    for key in object.keys() {
        if key != "fields" {
            return Err(AppError::Validation(format!(
                "knowledge type schema has unsupported property: {key}"
            )));
        }
    }

    let fields = fields_value.as_array().ok_or_else(|| {
        AppError::Validation("knowledge type schema fields must be an array".to_string())
    })?;

    let mut seen_keys = HashSet::new();
    let mut normalized_fields = Vec::with_capacity(fields.len());

    for (index, field) in fields.iter().enumerate() {
        let field_object = field.as_object().ok_or_else(|| {
            AppError::Validation(format!(
                "knowledge type schema fields[{index}] must be a JSON object"
            ))
        })?;

        let key = required_trimmed_string(field_object, "key", index)?;
        let label = required_trimmed_string(field_object, "label", index)?;
        let field_type = required_trimmed_string(field_object, "type", index)?;

        if !ALLOWED_FIELD_TYPES.contains(&field_type.as_str()) {
            return Err(AppError::Validation(format!(
                "knowledge type schema fields[{index}] has unsupported type: {field_type}"
            )));
        }

        if !seen_keys.insert(key.clone()) {
            return Err(AppError::Validation(format!(
                "knowledge type schema has duplicate field key: {key}"
            )));
        }

        normalized_fields.push(json!({
            "key": key,
            "label": label,
            "type": field_type,
        }));
    }

    serde_json::to_string(&json!({ "fields": normalized_fields })).map_err(|error| {
        AppError::Internal(format!(
            "failed to serialize knowledge type schema: {error}"
        ))
    })
}

/// Normalize and validate `KnowledgeEntry.custom_fields` for create/update writes.
///
/// - `None` / blank → `"{}"`.
/// - Must be a JSON object; all keys (including orphans / nested values) are retained.
/// - Does not type-check values against a schema (UI responsibility for edited fields).
pub fn normalize_custom_fields(value: Option<&str>) -> Result<String, AppError> {
    match value {
        None => Ok("{}".to_string()),
        Some(raw) => {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                return Ok("{}".to_string());
            }

            let parsed: Value = serde_json::from_str(trimmed).map_err(|_| {
                AppError::Validation("knowledge entry custom_fields is not valid JSON".to_string())
            })?;

            if !parsed.is_object() {
                return Err(AppError::Validation(
                    "knowledge entry custom_fields root must be a JSON object".to_string(),
                ));
            }

            serde_json::to_string(&parsed).map_err(|error| {
                AppError::Internal(format!(
                    "failed to serialize knowledge entry custom_fields: {error}"
                ))
            })
        }
    }
}

fn required_trimmed_string(
    object: &Map<String, Value>,
    property: &str,
    index: usize,
) -> Result<String, AppError> {
    let value = object.get(property).ok_or_else(|| {
        AppError::Validation(format!(
            "knowledge type schema fields[{index}] missing {property}"
        ))
    })?;

    let as_str = value.as_str().ok_or_else(|| {
        AppError::Validation(format!(
            "knowledge type schema fields[{index}] {property} must be a string"
        ))
    })?;

    let trimmed = as_str.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(format!(
            "knowledge type schema fields[{index}] {property} must be non-empty"
        )));
    }
    Ok(trimmed.to_string())
}

#[cfg(test)]
mod tests {
    use super::{normalize_custom_fields, normalize_schema};
    use crate::error::AppError;

    fn assert_validation(result: Result<String, AppError>, contains: &str) {
        match result {
            Err(AppError::Validation(message)) => assert!(
                message.contains(contains),
                "expected validation message containing {contains:?}, got {message:?}"
            ),
            other => panic!("expected Validation error containing {contains:?}, got {other:?}"),
        }
    }

    #[test]
    fn schema_accepts_legacy_empty_object() {
        assert_eq!(normalize_schema(None).unwrap(), "{}");
        assert_eq!(normalize_schema(Some("")).unwrap(), "{}");
        assert_eq!(normalize_schema(Some("  ")).unwrap(), "{}");
        assert_eq!(normalize_schema(Some("{}")).unwrap(), "{}");
    }

    #[test]
    fn schema_accepts_empty_fields_array() {
        assert_eq!(
            normalize_schema(Some(r#"{"fields":[]}"#)).unwrap(),
            r#"{"fields":[]}"#
        );
    }

    #[test]
    fn schema_accepts_all_four_field_types() {
        let input = r#"{
            "fields": [
                { "key": "age", "label": "Age", "type": "number" },
                { "key": "occupation", "label": " Occupation ", "type": "text" },
                { "key": "personality", "label": "Personality", "type": "textarea" },
                { "key": "is_alive", "label": "Is Alive", "type": "boolean" }
            ]
        }"#;
        let normalized = normalize_schema(Some(input)).unwrap();
        let value: serde_json::Value = serde_json::from_str(&normalized).unwrap();
        let fields = value["fields"].as_array().unwrap();
        assert_eq!(fields.len(), 4);
        assert_eq!(fields[0]["key"], "age");
        assert_eq!(fields[1]["label"], "Occupation");
        assert_eq!(fields[2]["type"], "textarea");
        assert_eq!(fields[3]["type"], "boolean");
    }

    #[test]
    fn schema_rejects_invalid_json() {
        assert_validation(normalize_schema(Some("{")), "not valid JSON");
    }

    #[test]
    fn schema_rejects_array_root() {
        assert_validation(
            normalize_schema(Some(r#"[]"#)),
            "root must be a JSON object",
        );
    }

    #[test]
    fn schema_rejects_missing_fields() {
        assert_validation(
            normalize_schema(Some(r#"{"name":"x"}"#)),
            "must include a fields array",
        );
    }

    #[test]
    fn schema_rejects_unsupported_root_property() {
        assert_validation(
            normalize_schema(Some(r#"{"fields":[],"extra":1}"#)),
            "unsupported property",
        );
    }

    #[test]
    fn schema_rejects_fields_not_array() {
        assert_validation(
            normalize_schema(Some(r#"{"fields":{}}"#)),
            "fields must be an array",
        );
    }

    #[test]
    fn schema_rejects_missing_key_label_type() {
        assert_validation(
            normalize_schema(Some(r#"{"fields":[{"label":"A","type":"text"}]}"#)),
            "missing key",
        );
        assert_validation(
            normalize_schema(Some(r#"{"fields":[{"key":"a","type":"text"}]}"#)),
            "missing label",
        );
        assert_validation(
            normalize_schema(Some(r#"{"fields":[{"key":"a","label":"A"}]}"#)),
            "missing type",
        );
    }

    #[test]
    fn schema_rejects_empty_key_or_label() {
        assert_validation(
            normalize_schema(Some(
                r#"{"fields":[{"key":"  ","label":"A","type":"text"}]}"#,
            )),
            "key must be non-empty",
        );
        assert_validation(
            normalize_schema(Some(
                r#"{"fields":[{"key":"a","label":" ","type":"text"}]}"#,
            )),
            "label must be non-empty",
        );
    }

    #[test]
    fn schema_rejects_duplicate_keys() {
        assert_validation(
            normalize_schema(Some(
                r#"{"fields":[{"key":"a","label":"A","type":"text"},{"key":" a ","label":"B","type":"number"}]}"#,
            )),
            "duplicate field key",
        );
    }

    #[test]
    fn schema_rejects_unsupported_type() {
        assert_validation(
            normalize_schema(Some(
                r#"{"fields":[{"key":"a","label":"A","type":"date"}]}"#,
            )),
            "unsupported type",
        );
    }

    #[test]
    fn schema_does_not_silence_invalid_into_empty_object() {
        let err = normalize_schema(Some(r#"{"fields":"nope"}"#)).unwrap_err();
        assert!(matches!(err, AppError::Validation(_)));
        assert_ne!(
            normalize_schema(Some(r#"{"fields":"nope"}"#)).ok(),
            Some("{}".into())
        );
    }

    #[test]
    fn custom_fields_accepts_empty_and_blank() {
        assert_eq!(normalize_custom_fields(None).unwrap(), "{}");
        assert_eq!(normalize_custom_fields(Some("  ")).unwrap(), "{}");
        assert_eq!(normalize_custom_fields(Some("{}")).unwrap(), "{}");
    }

    #[test]
    fn custom_fields_accepts_object_and_preserves_unknown_keys() {
        let input = r#"{"age":25,"orphan":{"nested":[1,2]},"flag":true}"#;
        let normalized = normalize_custom_fields(Some(input)).unwrap();
        let value: serde_json::Value = serde_json::from_str(&normalized).unwrap();
        assert_eq!(value["age"], 25);
        assert_eq!(value["flag"], true);
        assert_eq!(value["orphan"]["nested"][1], 2);
    }

    #[test]
    fn custom_fields_rejects_invalid_json() {
        assert_validation(normalize_custom_fields(Some("{")), "not valid JSON");
    }

    #[test]
    fn custom_fields_rejects_array_root() {
        assert_validation(
            normalize_custom_fields(Some(r#"[1,2]"#)),
            "root must be a JSON object",
        );
    }
}
