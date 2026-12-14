use serde::Serialize;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum RecentlyEditedItem {
    Chapter {
        id: String,
        project_id: String,
        project_name: String,
        volume_id: String,
        title: String,
        updated_at: String,
    },
    KnowledgeEntry {
        id: String,
        project_id: String,
        project_name: String,
        type_id: String,
        name: String,
        updated_at: String,
    },
}
