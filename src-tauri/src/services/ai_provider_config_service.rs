use rusqlite::Connection;
use uuid::Uuid;

use crate::error::AppError;
use crate::models::{
    AiProviderConfig, AiProviderConfigDto, CreateAiProviderConfigInput, UpdateAiProviderConfigInput,
};
use crate::repositories::ai_provider_config_repository;
use crate::services::credential_store::{map_credential_error, CredentialPort};
use crate::time_util::utc_now_iso;

const MAX_TEXT_LEN: usize = 200;

pub fn list_provider_configs(connection: &Connection) -> Result<Vec<AiProviderConfig>, AppError> {
    ai_provider_config_repository::list(connection)
}

/// Returns the single enabled provider row, if any (partial unique index enforces ≤1).
pub fn get_enabled_provider_config(
    connection: &Connection,
) -> Result<Option<AiProviderConfig>, AppError> {
    Ok(list_provider_configs(connection)?
        .into_iter()
        .find(|config| config.enabled))
}

pub fn get_provider_config(
    connection: &Connection,
    id: &str,
) -> Result<AiProviderConfig, AppError> {
    ai_provider_config_repository::get_by_id(connection, id)?
        .ok_or_else(|| AppError::NotFound(format!("ai provider config not found: {id}")))
}

pub fn create_provider_config(
    connection: &Connection,
    input: CreateAiProviderConfigInput,
) -> Result<AiProviderConfig, AppError> {
    let display_name = normalize_required_text("display_name", &input.display_name)?;
    let model = normalize_required_text("model", &input.model)?;
    let base_url = normalize_base_url(&input.base_url)?;
    let now = utc_now_iso();

    let config = AiProviderConfig {
        id: Uuid::new_v4().to_string(),
        display_name,
        base_url,
        model,
        enabled: false,
        supports_tools: input.supports_tools,
        created_at: now.clone(),
        updated_at: now,
    };

    let tx = connection.unchecked_transaction()?;
    ai_provider_config_repository::insert(&tx, &config)?;
    tx.commit()?;
    Ok(config)
}

pub fn update_provider_config(
    connection: &Connection,
    input: UpdateAiProviderConfigInput,
) -> Result<AiProviderConfig, AppError> {
    let existing = get_provider_config(connection, &input.id)?;
    let display_name = normalize_required_text("display_name", &input.display_name)?;
    let model = normalize_required_text("model", &input.model)?;
    let base_url = normalize_base_url(&input.base_url)?;

    let config = AiProviderConfig {
        id: existing.id,
        display_name,
        base_url,
        model,
        enabled: existing.enabled,
        supports_tools: input.supports_tools,
        created_at: existing.created_at,
        updated_at: utc_now_iso(),
    };

    let tx = connection.unchecked_transaction()?;
    ai_provider_config_repository::update_metadata(&tx, &config)?;
    tx.commit()?;
    Ok(config)
}

/// Enable one config inside a single transaction: disable others, then enable target.
/// If the target id is missing, the transaction rolls back (no mass-disable left behind).
pub fn enable_provider_config(
    connection: &Connection,
    id: &str,
) -> Result<AiProviderConfig, AppError> {
    let now = utc_now_iso();
    let tx = connection.unchecked_transaction()?;
    ai_provider_config_repository::disable_all_enabled(&tx, &now)?;
    ai_provider_config_repository::set_enabled(&tx, id, true, &now)?;
    tx.commit()?;
    get_provider_config(connection, id)
}

pub fn disable_provider_config(
    connection: &Connection,
    id: &str,
) -> Result<AiProviderConfig, AppError> {
    let _existing = get_provider_config(connection, id)?;
    let now = utc_now_iso();
    let tx = connection.unchecked_transaction()?;
    ai_provider_config_repository::set_enabled(&tx, id, false, &now)?;
    tx.commit()?;
    get_provider_config(connection, id)
}

/// Deletes SQLite metadata only. Prefer [`delete_credential_for_provider`] first
/// (see command orchestration) so OS orphans are avoided when possible.
pub fn delete_provider_config(connection: &Connection, id: &str) -> Result<(), AppError> {
    let _existing = get_provider_config(connection, id)?;
    let tx = connection.unchecked_transaction()?;
    ai_provider_config_repository::delete(&tx, id)?;
    tx.commit()?;
    Ok(())
}

pub fn list_provider_config_dtos(
    connection: &Connection,
    credentials: &impl CredentialPort,
) -> Result<Vec<AiProviderConfigDto>, AppError> {
    let configs = list_provider_configs(connection)?;
    configs
        .into_iter()
        .map(|config| to_dto(config, credentials))
        .collect()
}

pub fn get_provider_config_dto(
    connection: &Connection,
    credentials: &impl CredentialPort,
    id: &str,
) -> Result<AiProviderConfigDto, AppError> {
    let config = get_provider_config(connection, id)?;
    to_dto(config, credentials)
}

pub fn create_provider_config_dto(
    connection: &Connection,
    credentials: &impl CredentialPort,
    input: CreateAiProviderConfigInput,
) -> Result<AiProviderConfigDto, AppError> {
    let config = create_provider_config(connection, input)?;
    to_dto(config, credentials)
}

pub fn update_provider_config_dto(
    connection: &Connection,
    credentials: &impl CredentialPort,
    input: UpdateAiProviderConfigInput,
) -> Result<AiProviderConfigDto, AppError> {
    let config = update_provider_config(connection, input)?;
    to_dto(config, credentials)
}

pub fn enable_provider_config_dto(
    connection: &Connection,
    credentials: &impl CredentialPort,
    id: &str,
) -> Result<AiProviderConfigDto, AppError> {
    let config = enable_provider_config(connection, id)?;
    to_dto(config, credentials)
}

pub fn disable_provider_config_dto(
    connection: &Connection,
    credentials: &impl CredentialPort,
    id: &str,
) -> Result<AiProviderConfigDto, AppError> {
    let config = disable_provider_config(connection, id)?;
    to_dto(config, credentials)
}

/// Set or replace the API key for an existing provider config.
pub fn set_api_key(
    connection: &Connection,
    credentials: &impl CredentialPort,
    id: &str,
    api_key: &str,
) -> Result<AiProviderConfigDto, AppError> {
    if api_key.trim().is_empty() {
        return Err(AppError::Validation("api_key is required".to_string()));
    }
    let config = get_provider_config(connection, id)?;
    credentials
        .set(&config.id, api_key)
        .map_err(map_credential_error)?;
    to_dto(config, credentials)
}

/// Clear the API key while keeping the provider config row.
pub fn clear_api_key(
    connection: &Connection,
    credentials: &impl CredentialPort,
    id: &str,
) -> Result<AiProviderConfigDto, AppError> {
    let config = get_provider_config(connection, id)?;
    credentials
        .delete(&config.id)
        .map_err(map_credential_error)?;
    to_dto(config, credentials)
}

/// Delete the OS credential for a provider id (idempotent). Does not touch SQLite.
pub fn delete_credential_for_provider(
    credentials: &impl CredentialPort,
    id: &str,
) -> Result<(), AppError> {
    credentials.delete(id).map_err(map_credential_error)
}

fn to_dto(
    config: AiProviderConfig,
    credentials: &impl CredentialPort,
) -> Result<AiProviderConfigDto, AppError> {
    let has_credential = credentials
        .has_credential(&config.id)
        .map_err(map_credential_error)?;
    Ok(AiProviderConfigDto {
        id: config.id,
        display_name: config.display_name,
        base_url: config.base_url,
        model: config.model,
        enabled: config.enabled,
        supports_tools: config.supports_tools,
        created_at: config.created_at,
        updated_at: config.updated_at,
        has_credential,
    })
}

fn normalize_required_text(field: &str, value: &str) -> Result<String, AppError> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(format!("{field} is required")));
    }
    if trimmed.len() > MAX_TEXT_LEN {
        return Err(AppError::Validation(format!(
            "{field} must be at most {MAX_TEXT_LEN} characters"
        )));
    }
    Ok(trimmed.to_string())
}

/// Validate and normalize provider base URL (no network I/O).
///
/// - Absolute `http`/`https` only
/// - Non-loopback hosts require HTTPS
/// - Loopback (`localhost`, `127.0.0.1`, `::1`) may use HTTP
/// - Rejects username/password userinfo
/// - Strips trailing `/`
/// - Rejects URLs whose path ends with `/v1` (ADR-023 joins `/v1/chat/completions`)
/// - Rejects paths containing `/chat/completions`
pub(crate) fn normalize_base_url(input: &str) -> Result<String, AppError> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("base_url is required".to_string()));
    }

    let Some(scheme_sep) = trimmed.find("://") else {
        return Err(AppError::Validation(
            "base_url must be an absolute http(s) URL".to_string(),
        ));
    };
    let scheme = &trimmed[..scheme_sep];
    let after_scheme = &trimmed[scheme_sep + 3..];
    if after_scheme.is_empty() {
        return Err(AppError::Validation(
            "base_url must include a host".to_string(),
        ));
    }

    let scheme_lower = scheme.to_ascii_lowercase();
    if scheme_lower != "https" && scheme_lower != "http" {
        return Err(AppError::Validation(
            "base_url scheme must be https or http".to_string(),
        ));
    }

    let authority_end = after_scheme
        .find(['/', '?', '#'])
        .unwrap_or(after_scheme.len());
    let authority = &after_scheme[..authority_end];
    if authority.is_empty() {
        return Err(AppError::Validation(
            "base_url must include a host".to_string(),
        ));
    }
    if authority.contains('@') {
        return Err(AppError::Validation(
            "base_url must not include username or password".to_string(),
        ));
    }

    let host = host_from_authority(authority)?;
    if scheme_lower == "http" && !is_loopback_host(host) {
        return Err(AppError::Validation(
            "http base_url is only allowed for localhost, 127.0.0.1, or ::1".to_string(),
        ));
    }

    let remainder = &after_scheme[authority_end..];
    let path = remainder.split(['?', '#']).next().unwrap_or("");
    if path.to_ascii_lowercase().contains("/chat/completions") {
        return Err(AppError::Validation(
            "base_url must not include /chat/completions".to_string(),
        ));
    }

    let path_trimmed = path.trim_end_matches('/');
    if path_trimmed.eq_ignore_ascii_case("/v1")
        || path_trimmed.to_ascii_lowercase().ends_with("/v1")
    {
        return Err(AppError::Validation(
            "base_url must not end with /v1; the client appends /v1/chat/completions".to_string(),
        ));
    }

    let mut normalized = format!("{scheme_lower}://{authority}");
    if !path_trimmed.is_empty() {
        normalized.push_str(path_trimmed);
    }

    Ok(normalized)
}

fn host_from_authority(authority: &str) -> Result<&str, AppError> {
    if authority.starts_with('[') {
        let Some(end) = authority.find(']') else {
            return Err(AppError::Validation(
                "base_url has an invalid IPv6 host".to_string(),
            ));
        };
        Ok(&authority[1..end])
    } else {
        Ok(authority.split(':').next().unwrap_or(authority))
    }
}

fn is_loopback_host(host: &str) -> bool {
    host.eq_ignore_ascii_case("localhost") || host == "127.0.0.1" || host == "::1"
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use rusqlite::params;

    fn open_test_db() -> Connection {
        db::open_memory_migrated().expect("migrated sqlite")
    }

    fn sample_create(name: &str, base_url: &str, model: &str) -> CreateAiProviderConfigInput {
        CreateAiProviderConfigInput {
            display_name: name.to_string(),
            base_url: base_url.to_string(),
            model: model.to_string(),
            supports_tools: false,
        }
    }

    #[test]
    fn empty_list_and_create_generates_uuid_disabled() {
        let connection = open_test_db();
        assert!(list_provider_configs(&connection).expect("list").is_empty());

        let created = create_provider_config(
            &connection,
            sample_create("OpenAI", "https://api.openai.com", "gpt-4o-mini"),
        )
        .expect("create");

        assert!(!created.id.is_empty());
        assert!(!created.enabled);
        assert_eq!(created.display_name, "OpenAI");
        assert_eq!(created.base_url, "https://api.openai.com");
        assert_eq!(created.model, "gpt-4o-mini");
        assert_eq!(created.created_at, created.updated_at);

        let listed = list_provider_configs(&connection).expect("list");
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].id, created.id);
    }

    #[test]
    fn multiple_configs_update_preserves_id_and_delete() {
        let connection = open_test_db();
        let a = create_provider_config(
            &connection,
            sample_create("A", "https://a.example.com", "m-a"),
        )
        .expect("a");
        std::thread::sleep(std::time::Duration::from_millis(1100));
        let b = create_provider_config(
            &connection,
            sample_create("B", "https://b.example.com", "m-b"),
        )
        .expect("b");

        let listed = list_provider_configs(&connection).expect("list");
        assert_eq!(listed.len(), 2);
        // Newer updated_at first (B created later).
        assert_eq!(listed[0].id, b.id);
        assert_eq!(listed[1].id, a.id);

        let updated = update_provider_config(
            &connection,
            UpdateAiProviderConfigInput {
                id: a.id.clone(),
                display_name: "A renamed".to_string(),
                base_url: "https://a.example.com/path".to_string(),
                model: "m-a2".to_string(),
                supports_tools: false,
            },
        )
        .expect("update");
        assert_eq!(updated.id, a.id);
        assert_eq!(updated.display_name, "A renamed");
        assert!(!updated.enabled);

        delete_provider_config(&connection, &b.id).expect("delete b");
        let remaining = list_provider_configs(&connection).expect("list");
        assert_eq!(remaining.len(), 1);
        assert_eq!(remaining[0].id, a.id);
    }

    #[test]
    fn sort_order_updated_at_desc_then_display_name() {
        let connection = open_test_db();
        let now = "2024-06-01T12:00:00Z";
        for (id, name) in [("id-b", "Beta"), ("id-a", "Alpha")] {
            connection
                .execute(
                    "INSERT INTO ai_provider_configs (
                        id, display_name, base_url, model, enabled, created_at, updated_at
                     ) VALUES (?1, ?2, 'https://example.com', 'm', 0, ?3, ?3)",
                    params![id, name, now],
                )
                .expect("insert");
        }

        let listed = list_provider_configs(&connection).expect("list");
        assert_eq!(listed.len(), 2);
        assert_eq!(listed[0].display_name, "Alpha");
        assert_eq!(listed[1].display_name, "Beta");
    }

    #[test]
    fn enable_switches_singleton_and_allows_all_disabled() {
        let connection = open_test_db();
        let a = create_provider_config(
            &connection,
            sample_create("A", "https://a.example.com", "m"),
        )
        .expect("a");
        let b = create_provider_config(
            &connection,
            sample_create("B", "https://b.example.com", "m"),
        )
        .expect("b");

        let enabled_a = enable_provider_config(&connection, &a.id).expect("enable a");
        assert!(enabled_a.enabled);
        assert!(!get_provider_config(&connection, &b.id).expect("b").enabled);

        let enabled_b = enable_provider_config(&connection, &b.id).expect("enable b");
        assert!(enabled_b.enabled);
        assert!(!get_provider_config(&connection, &a.id).expect("a").enabled);

        let disabled = disable_provider_config(&connection, &b.id).expect("disable b");
        assert!(!disabled.enabled);
        let listed = list_provider_configs(&connection).expect("list");
        assert!(listed.iter().all(|c| !c.enabled));
    }

    #[test]
    fn enable_missing_id_rolls_back_without_disabling_others() {
        let connection = open_test_db();
        let a = create_provider_config(
            &connection,
            sample_create("A", "https://a.example.com", "m"),
        )
        .expect("a");
        enable_provider_config(&connection, &a.id).expect("enable a");

        let err = enable_provider_config(&connection, "missing-id").expect_err("missing");
        assert!(matches!(err, AppError::NotFound(_)));

        let still = get_provider_config(&connection, &a.id).expect("a");
        assert!(
            still.enabled,
            "failed enable must not leave previously enabled row disabled"
        );
    }

    #[test]
    fn database_rejects_two_enabled_rows() {
        let connection = open_test_db();
        let now = "2024-01-01T00:00:00Z";
        connection
            .execute(
                "INSERT INTO ai_provider_configs (
                    id, display_name, base_url, model, enabled, created_at, updated_at
                 ) VALUES ('e1', 'One', 'https://example.com', 'm', 1, ?1, ?1)",
                [now],
            )
            .expect("first enabled");
        let result = connection.execute(
            "INSERT INTO ai_provider_configs (
                id, display_name, base_url, model, enabled, created_at, updated_at
             ) VALUES ('e2', 'Two', 'https://example.com', 'm', 1, ?1, ?1)",
            [now],
        );
        assert!(
            result.is_err(),
            "partial unique index must reject second enabled"
        );
    }

    #[test]
    fn validation_rejects_blank_name_and_model() {
        let connection = open_test_db();
        assert!(matches!(
            create_provider_config(&connection, sample_create("  ", "https://example.com", "m"),),
            Err(AppError::Validation(_))
        ));
        assert!(matches!(
            create_provider_config(
                &connection,
                sample_create("Name", "https://example.com", "\t"),
            ),
            Err(AppError::Validation(_))
        ));
    }

    #[test]
    fn url_validation_rules() {
        assert!(normalize_base_url("not-a-url").is_err());
        assert!(normalize_base_url("ftp://example.com").is_err());
        assert!(normalize_base_url("http://example.com").is_err());
        assert!(normalize_base_url("https://user:pass@example.com").is_err());
        assert!(normalize_base_url("https://api.example.com/v1").is_err());
        assert!(normalize_base_url("https://api.example.com/v1/").is_err());
        assert!(normalize_base_url("https://api.example.com/v1/chat/completions").is_err());

        assert_eq!(
            normalize_base_url("https://api.openai.com/").unwrap(),
            "https://api.openai.com"
        );
        assert_eq!(
            normalize_base_url("  https://api.openai.com/foo/  ").unwrap(),
            "https://api.openai.com/foo"
        );
        assert_eq!(
            normalize_base_url("http://127.0.0.1:8080/").unwrap(),
            "http://127.0.0.1:8080"
        );
        assert_eq!(
            normalize_base_url("http://localhost").unwrap(),
            "http://localhost"
        );
        assert_eq!(
            normalize_base_url("http://[::1]:3000").unwrap(),
            "http://[::1]:3000"
        );
        assert_eq!(
            normalize_base_url("HTTPS://API.Example.COM").unwrap(),
            "https://API.Example.COM"
        );
    }

    #[test]
    fn has_credential_lifecycle_with_memory_store() {
        use crate::services::credential_store::MemoryCredentialStore;

        let connection = open_test_db();
        let credentials = MemoryCredentialStore::new();
        let created = create_provider_config_dto(
            &connection,
            &credentials,
            sample_create("Prov", "https://example.com", "m"),
        )
        .expect("create");
        assert!(!created.has_credential);

        let secret = "sk-test-not-a-real-key";
        let with_key = set_api_key(&connection, &credentials, &created.id, secret).expect("set");
        assert!(with_key.has_credential);
        assert!(serde_json::to_string(&with_key)
            .unwrap()
            .contains("\"has_credential\":true"));
        let json = serde_json::to_string(&with_key).unwrap();
        assert!(!json.contains(secret));
        assert!(!json.contains("api_key"));

        let replaced =
            set_api_key(&connection, &credentials, &created.id, "sk-replacement").expect("replace");
        assert!(replaced.has_credential);

        let cleared = clear_api_key(&connection, &credentials, &created.id).expect("clear");
        assert!(!cleared.has_credential);
        clear_api_key(&connection, &credentials, &created.id).expect("clear again");

        let missing = set_api_key(&connection, &credentials, "no-such", "sk-x");
        assert!(matches!(missing, Err(AppError::NotFound(_))));
        assert!(!credentials.contains("no-such"));
    }

    #[test]
    fn credential_unavailable_does_not_pretend_missing_key() {
        use crate::services::credential_store::MemoryCredentialStore;

        let connection = open_test_db();
        let credentials = MemoryCredentialStore::new();
        let created = create_provider_config(
            &connection,
            sample_create("Prov", "https://example.com", "m"),
        )
        .expect("create");
        credentials.set(&created.id, "sk-present").unwrap();
        credentials.set_fail_get(true);

        let err = list_provider_config_dtos(&connection, &credentials).expect_err("fail");
        assert!(matches!(err, AppError::CredentialUnavailable));
        assert_eq!(
            crate::error::CommandError::from(err).code,
            "CREDENTIAL_UNAVAILABLE"
        );
    }

    #[test]
    fn dto_and_errors_never_include_secret() {
        use crate::services::credential_store::MemoryCredentialStore;

        let connection = open_test_db();
        let credentials = MemoryCredentialStore::new();
        let created = create_provider_config(
            &connection,
            sample_create("Prov", "https://example.com", "m"),
        )
        .expect("create");
        let secret = "sk-super-secret-value-do-not-leak";
        set_api_key(&connection, &credentials, &created.id, secret).expect("set");
        let dto = get_provider_config_dto(&connection, &credentials, &created.id).expect("get");
        let encoded = serde_json::to_string(&dto).unwrap();
        assert!(!encoded.contains(secret));
        assert!(!encoded.contains("api_key"));

        for err in [
            AppError::CredentialUnavailable,
            AppError::CredentialInvalid,
            AppError::CredentialFailed,
        ] {
            let message = err.to_string();
            assert!(!message.contains(secret));
            assert!(!crate::error::CommandError::from(err)
                .message
                .contains(secret));
        }
    }

    #[test]
    fn empty_api_key_rejected_without_touching_store() {
        use crate::services::credential_store::MemoryCredentialStore;

        let connection = open_test_db();
        let credentials = MemoryCredentialStore::new();
        let created = create_provider_config(
            &connection,
            sample_create("Prov", "https://example.com", "m"),
        )
        .expect("create");
        let err = set_api_key(&connection, &credentials, &created.id, "   ").unwrap_err();
        assert!(matches!(err, AppError::Validation(_)));
        assert!(!credentials.contains(&created.id));
    }

    #[test]
    fn ai_provider_configs_sqlite_schema_has_no_api_key_column() {
        let connection = open_test_db();
        let mut stmt = connection
            .prepare("PRAGMA table_info(ai_provider_configs)")
            .expect("pragma");
        let columns: Vec<String> = stmt
            .query_map([], |row| row.get::<_, String>(1))
            .expect("query")
            .map(|row| row.expect("col"))
            .collect();
        assert!(columns.contains(&"id".to_string()));
        assert!(columns.contains(&"base_url".to_string()));
        assert!(
            !columns
                .iter()
                .any(|c| c == "api_key" || c == "secret" || c == "token"),
            "unexpected secret columns: {columns:?}"
        );
    }
}
