use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
pub struct SearchProjectInput {
    pub project_id: String,
    pub query: String,
    #[serde(default)]
    pub type_id: Option<String>,
    #[serde(default)]
    pub tag_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum SearchHit {
    Chapter {
        id: String,
        project_id: String,
        volume_id: String,
        title: String,
        matched_fields: Vec<String>,
    },
    KnowledgeEntry {
        id: String,
        project_id: String,
        type_id: String,
        name: String,
        summary: String,
        matched_fields: Vec<String>,
    },
}

/// Escape `\`, `%`, and `_` for use with `LIKE ? ESCAPE '\'`.
/// Does not add surrounding `%` wildcards; the caller builds the full pattern.
pub fn escape_like_pattern(input: &str) -> String {
    let mut escaped = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '\\' => escaped.push_str("\\\\"),
            '%' => escaped.push_str("\\%"),
            '_' => escaped.push_str("\\_"),
            other => escaped.push(other),
        }
    }
    escaped
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    #[test]
    fn escape_like_pattern_leaves_plain_ascii_unchanged() {
        assert_eq!(escape_like_pattern("hello world"), "hello world");
    }

    #[test]
    fn escape_like_pattern_leaves_chinese_unchanged() {
        assert_eq!(escape_like_pattern("角色设定"), "角色设定");
    }

    #[test]
    fn escape_like_pattern_escapes_percent() {
        assert_eq!(escape_like_pattern("100%"), "100\\%");
    }

    #[test]
    fn escape_like_pattern_escapes_underscore() {
        assert_eq!(escape_like_pattern("a_b"), "a\\_b");
    }

    #[test]
    fn escape_like_pattern_escapes_backslash() {
        assert_eq!(escape_like_pattern(r"a\b"), r"a\\b");
    }

    #[test]
    fn escape_like_pattern_escapes_mixed_in_order() {
        // First `\`, then `%`, then `_` — input already has all three.
        assert_eq!(escape_like_pattern(r"\%_"), r"\\\%\_");
        assert_eq!(escape_like_pattern(r"a\%_b"), r"a\\\%\_b");
    }

    #[test]
    fn escape_like_pattern_empty_string() {
        assert_eq!(escape_like_pattern(""), "");
    }

    #[test]
    fn search_hit_chapter_serializes_with_kind_at_same_level() {
        let hit = SearchHit::Chapter {
            id: "c1".to_string(),
            project_id: "p1".to_string(),
            volume_id: "v1".to_string(),
            title: "Opening".to_string(),
            matched_fields: vec!["title".to_string(), "content".to_string()],
        };
        let value = serde_json::to_value(&hit).expect("serialize");
        assert_eq!(
            value,
            json!({
                "kind": "chapter",
                "id": "c1",
                "project_id": "p1",
                "volume_id": "v1",
                "title": "Opening",
                "matched_fields": ["title", "content"],
            })
        );
        assert!(value.get("Chapter").is_none());
    }

    #[test]
    fn search_hit_knowledge_entry_serializes_with_kind_at_same_level() {
        let hit = SearchHit::KnowledgeEntry {
            id: "e1".to_string(),
            project_id: "p1".to_string(),
            type_id: "t1".to_string(),
            name: "Hero".to_string(),
            summary: "brief".to_string(),
            matched_fields: vec!["name".to_string()],
        };
        let value = serde_json::to_value(&hit).expect("serialize");
        assert_eq!(
            value.get("kind"),
            Some(&Value::String("knowledge_entry".into()))
        );
        assert_eq!(
            value,
            json!({
                "kind": "knowledge_entry",
                "id": "e1",
                "project_id": "p1",
                "type_id": "t1",
                "name": "Hero",
                "summary": "brief",
                "matched_fields": ["name"],
            })
        );
        assert!(value.get("KnowledgeEntry").is_none());
    }
}
