use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppError;
use crate::models::AiProviderConfig;

pub fn list(connection: &Connection) -> Result<Vec<AiProviderConfig>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, display_name, base_url, model, enabled, supports_tools, created_at, updated_at
         FROM ai_provider_configs
         ORDER BY updated_at DESC, display_name ASC",
    )?;
    let rows = statement.query_map([], map_config)?;
    let mut configs = Vec::new();
    for row in rows {
        configs.push(row?);
    }
    Ok(configs)
}

pub fn get_by_id(connection: &Connection, id: &str) -> Result<Option<AiProviderConfig>, AppError> {
    connection
        .query_row(
            "SELECT id, display_name, base_url, model, enabled, supports_tools, created_at, updated_at
             FROM ai_provider_configs
             WHERE id = ?1",
            [id],
            map_config,
        )
        .optional()
        .map_err(AppError::from)
}

pub fn insert(connection: &Connection, config: &AiProviderConfig) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO ai_provider_configs (
            id, display_name, base_url, model, enabled, supports_tools, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            config.id,
            config.display_name,
            config.base_url,
            config.model,
            bool_to_sql(config.enabled),
            bool_to_sql(config.supports_tools),
            config.created_at,
            config.updated_at,
        ],
    )?;
    Ok(())
}

pub fn update_metadata(connection: &Connection, config: &AiProviderConfig) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE ai_provider_configs
         SET display_name = ?2, base_url = ?3, model = ?4, supports_tools = ?5, updated_at = ?6
         WHERE id = ?1",
        params![
            config.id,
            config.display_name,
            config.base_url,
            config.model,
            bool_to_sql(config.supports_tools),
            config.updated_at,
        ],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!(
            "ai provider config not found: {}",
            config.id
        )));
    }
    Ok(())
}

/// Sets `enabled` for one row. Returns NotFound when the id does not exist.
pub fn set_enabled(
    connection: &Connection,
    id: &str,
    enabled: bool,
    updated_at: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE ai_provider_configs
         SET enabled = ?2, updated_at = ?3
         WHERE id = ?1",
        params![id, bool_to_sql(enabled), updated_at],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!(
            "ai provider config not found: {id}"
        )));
    }
    Ok(())
}

/// Clears every currently enabled row (used inside enable transactions).
pub fn disable_all_enabled(connection: &Connection, updated_at: &str) -> Result<(), AppError> {
    connection.execute(
        "UPDATE ai_provider_configs
         SET enabled = 0, updated_at = ?1
         WHERE enabled = 1",
        [updated_at],
    )?;
    Ok(())
}

pub fn delete(connection: &Connection, id: &str) -> Result<(), AppError> {
    let changed = connection.execute("DELETE FROM ai_provider_configs WHERE id = ?1", [id])?;
    if changed == 0 {
        return Err(AppError::NotFound(format!(
            "ai provider config not found: {id}"
        )));
    }
    Ok(())
}

fn bool_to_sql(value: bool) -> i64 {
    if value {
        1
    } else {
        0
    }
}

fn map_config(row: &rusqlite::Row<'_>) -> Result<AiProviderConfig, rusqlite::Error> {
    let enabled_flag: i64 = row.get(4)?;
    let supports_tools_flag: i64 = row.get(5)?;
    Ok(AiProviderConfig {
        id: row.get(0)?,
        display_name: row.get(1)?,
        base_url: row.get(2)?,
        model: row.get(3)?,
        enabled: enabled_flag != 0,
        supports_tools: supports_tools_flag != 0,
        created_at: row.get(6)?,
        updated_at: row.get(7)?,
    })
}
