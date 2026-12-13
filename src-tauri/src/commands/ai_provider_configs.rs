use tauri::State;

use crate::commands::db_lock::lock_db;
use crate::db::Db;
use crate::error::{AppError, CommandError};
use crate::models::{
    AiProviderConfigDto, CreateAiProviderConfigInput, UpdateAiProviderConfigInput,
};
use crate::services::ai_provider_config_service;
use crate::services::credential_store::{CredentialPort, CredentialStore};

#[tauri::command]
pub fn list_ai_provider_configs(
    db: State<'_, Db>,
    credentials: State<'_, CredentialStore>,
) -> Result<Vec<AiProviderConfigDto>, CommandError> {
    Ok(list_ai_provider_configs_inner(&db, credentials.inner())?)
}

#[tauri::command]
pub fn get_ai_provider_config(
    db: State<'_, Db>,
    credentials: State<'_, CredentialStore>,
    id: String,
) -> Result<AiProviderConfigDto, CommandError> {
    Ok(get_ai_provider_config_inner(&db, credentials.inner(), &id)?)
}

#[tauri::command]
pub fn create_ai_provider_config(
    db: State<'_, Db>,
    credentials: State<'_, CredentialStore>,
    display_name: String,
    base_url: String,
    model: String,
    supports_tools: Option<bool>,
) -> Result<AiProviderConfigDto, CommandError> {
    Ok(create_ai_provider_config_inner(
        &db,
        credentials.inner(),
        CreateAiProviderConfigInput {
            display_name,
            base_url,
            model,
            supports_tools: supports_tools.unwrap_or(false),
        },
    )?)
}

#[tauri::command]
pub fn update_ai_provider_config(
    db: State<'_, Db>,
    credentials: State<'_, CredentialStore>,
    id: String,
    display_name: String,
    base_url: String,
    model: String,
    supports_tools: Option<bool>,
) -> Result<AiProviderConfigDto, CommandError> {
    Ok(update_ai_provider_config_inner(
        &db,
        credentials.inner(),
        UpdateAiProviderConfigInput {
            id,
            display_name,
            base_url,
            model,
            supports_tools: supports_tools.unwrap_or(false),
        },
    )?)
}

#[tauri::command]
pub fn enable_ai_provider_config(
    db: State<'_, Db>,
    credentials: State<'_, CredentialStore>,
    id: String,
) -> Result<AiProviderConfigDto, CommandError> {
    Ok(enable_ai_provider_config_inner(
        &db,
        credentials.inner(),
        &id,
    )?)
}

#[tauri::command]
pub fn disable_ai_provider_config(
    db: State<'_, Db>,
    credentials: State<'_, CredentialStore>,
    id: String,
) -> Result<AiProviderConfigDto, CommandError> {
    Ok(disable_ai_provider_config_inner(
        &db,
        credentials.inner(),
        &id,
    )?)
}

#[tauri::command]
pub fn set_ai_provider_api_key(
    db: State<'_, Db>,
    credentials: State<'_, CredentialStore>,
    id: String,
    api_key: String,
) -> Result<AiProviderConfigDto, CommandError> {
    Ok(set_ai_provider_api_key_inner(
        &db,
        credentials.inner(),
        &id,
        &api_key,
    )?)
}

#[tauri::command]
pub fn clear_ai_provider_api_key(
    db: State<'_, Db>,
    credentials: State<'_, CredentialStore>,
    id: String,
) -> Result<AiProviderConfigDto, CommandError> {
    Ok(clear_ai_provider_api_key_inner(
        &db,
        credentials.inner(),
        &id,
    )?)
}

#[tauri::command]
pub fn delete_ai_provider_config(
    db: State<'_, Db>,
    credentials: State<'_, CredentialStore>,
    id: String,
) -> Result<(), CommandError> {
    Ok(delete_ai_provider_config_inner(
        &db,
        credentials.inner(),
        &id,
    )?)
}

pub(crate) fn list_ai_provider_configs_inner(
    db: &Db,
    credentials: &impl CredentialPort,
) -> Result<Vec<AiProviderConfigDto>, AppError> {
    let connection = lock_db(db)?;
    ai_provider_config_service::list_provider_config_dtos(&connection, credentials)
}

pub(crate) fn get_ai_provider_config_inner(
    db: &Db,
    credentials: &impl CredentialPort,
    id: &str,
) -> Result<AiProviderConfigDto, AppError> {
    let connection = lock_db(db)?;
    ai_provider_config_service::get_provider_config_dto(&connection, credentials, id)
}

pub(crate) fn create_ai_provider_config_inner(
    db: &Db,
    credentials: &impl CredentialPort,
    input: CreateAiProviderConfigInput,
) -> Result<AiProviderConfigDto, AppError> {
    let connection = lock_db(db)?;
    ai_provider_config_service::create_provider_config_dto(&connection, credentials, input)
}

pub(crate) fn update_ai_provider_config_inner(
    db: &Db,
    credentials: &impl CredentialPort,
    input: UpdateAiProviderConfigInput,
) -> Result<AiProviderConfigDto, AppError> {
    let connection = lock_db(db)?;
    ai_provider_config_service::update_provider_config_dto(&connection, credentials, input)
}

pub(crate) fn enable_ai_provider_config_inner(
    db: &Db,
    credentials: &impl CredentialPort,
    id: &str,
) -> Result<AiProviderConfigDto, AppError> {
    let connection = lock_db(db)?;
    ai_provider_config_service::enable_provider_config_dto(&connection, credentials, id)
}

pub(crate) fn disable_ai_provider_config_inner(
    db: &Db,
    credentials: &impl CredentialPort,
    id: &str,
) -> Result<AiProviderConfigDto, AppError> {
    let connection = lock_db(db)?;
    ai_provider_config_service::disable_provider_config_dto(&connection, credentials, id)
}

pub(crate) fn set_ai_provider_api_key_inner(
    db: &Db,
    credentials: &impl CredentialPort,
    id: &str,
    api_key: &str,
) -> Result<AiProviderConfigDto, AppError> {
    let gated = credentials
        .with_provider_mutation(|| {
            let connection = lock_db(db)?;
            ai_provider_config_service::set_api_key(&connection, credentials, id, api_key)
        })
        .map_err(crate::services::credential_store::map_credential_error)?;
    gated
}

pub(crate) fn clear_ai_provider_api_key_inner(
    db: &Db,
    credentials: &impl CredentialPort,
    id: &str,
) -> Result<AiProviderConfigDto, AppError> {
    let gated = credentials
        .with_provider_mutation(|| {
            let connection = lock_db(db)?;
            ai_provider_config_service::clear_api_key(&connection, credentials, id)
        })
        .map_err(crate::services::credential_store::map_credential_error)?;
    gated
}

/// Credential-first delete: confirm row → delete credential → delete row.
///
/// The provider-mutation gate serializes this with set/clear so a concurrent
/// `set_api_key` cannot re-insert a credential between OS delete and SQLite delete
/// (which would otherwise leave an orphan after the row is removed).
///
/// Not atomic across stores. If the SQLite delete fails after a successful credential
/// delete, the config row remains with `has_credential=false` (recoverable).
///
/// Lock order: provider mutation gate → Db mutex → OS credential lock.
pub(crate) fn delete_ai_provider_config_inner(
    db: &Db,
    credentials: &impl CredentialPort,
    id: &str,
) -> Result<(), AppError> {
    let gated = credentials
        .with_provider_mutation(|| {
            {
                let connection = lock_db(db)?;
                ai_provider_config_service::get_provider_config(&connection, id)?;
            }

            ai_provider_config_service::delete_credential_for_provider(credentials, id)?;

            let connection = lock_db(db)?;
            match ai_provider_config_service::delete_provider_config(&connection, id) {
                Ok(()) => Ok(()),
                // Concurrent delete after credential removal is fine.
                Err(AppError::NotFound(_)) => Ok(()),
                Err(error) => Err(error),
            }
        })
        .map_err(crate::services::credential_store::map_credential_error)?;
    gated
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_memory_migrated;
    use crate::error::CommandError;
    use crate::services::credential_store::MemoryCredentialStore;
    use std::path::PathBuf;
    use std::sync::Mutex;

    fn test_db() -> Db {
        Db {
            connection: Mutex::new(Some(open_memory_migrated().expect("memory"))),
            path: PathBuf::from("test-ai-provider.sqlite"),
        }
    }

    fn sample_input(name: &str) -> CreateAiProviderConfigInput {
        CreateAiProviderConfigInput {
            display_name: name.to_string(),
            base_url: "https://example.com".to_string(),
            model: "test-model".to_string(),
            supports_tools: false,
        }
    }

    #[test]
    fn command_create_set_clear_and_list_contract() {
        let db = test_db();
        let credentials = MemoryCredentialStore::new();
        let secret = "sk-command-test-secret";

        let created = create_ai_provider_config_inner(&db, &credentials, sample_input("One"))
            .expect("create");
        assert!(!created.has_credential);

        let with_key =
            set_ai_provider_api_key_inner(&db, &credentials, &created.id, secret).expect("set");
        assert!(with_key.has_credential);
        let json = serde_json::to_string(&with_key).unwrap();
        assert!(!json.contains(secret));
        assert!(!json.contains("api_key"));

        let listed = list_ai_provider_configs_inner(&db, &credentials).expect("list");
        assert_eq!(listed.len(), 1);
        assert!(listed[0].has_credential);

        let cleared =
            clear_ai_provider_api_key_inner(&db, &credentials, &created.id).expect("clear");
        assert!(!cleared.has_credential);
        clear_ai_provider_api_key_inner(&db, &credentials, &created.id).expect("clear again");
    }

    #[test]
    fn delete_credential_failure_keeps_row_and_credential() {
        let db = test_db();
        let credentials = MemoryCredentialStore::new();
        let created = create_ai_provider_config_inner(&db, &credentials, sample_input("Keep"))
            .expect("create");
        set_ai_provider_api_key_inner(&db, &credentials, &created.id, "sk-keep").expect("set");
        credentials.set_fail_delete(true);

        let err = delete_ai_provider_config_inner(&db, &credentials, &created.id)
            .expect_err("delete cred fail");
        assert!(matches!(err, AppError::CredentialUnavailable));
        assert!(credentials.contains(&created.id));

        let still = get_ai_provider_config_inner(&db, &credentials, &created.id).expect("get");
        // get still works once fail_delete is unrelated; fail_get is false
        assert!(still.has_credential);
        assert_eq!(
            CommandError::from(AppError::CredentialUnavailable).code,
            "CREDENTIAL_UNAVAILABLE"
        );
    }

    #[test]
    fn delete_credential_ok_db_delete_fail_leaves_row_without_key() {
        let db = test_db();
        let credentials = MemoryCredentialStore::new();
        let created = create_ai_provider_config_inner(&db, &credentials, sample_input("Partial"))
            .expect("create");
        set_ai_provider_api_key_inner(&db, &credentials, &created.id, "sk-partial").expect("set");

        {
            let connection = lock_db(&db).expect("lock");
            connection
                .pragma_update(None, "query_only", true)
                .expect("query_only on");
        }

        let err = delete_ai_provider_config_inner(&db, &credentials, &created.id)
            .expect_err("db delete fail");
        assert!(matches!(err, AppError::Database(_)));
        assert!(!credentials.contains(&created.id));

        {
            let connection = lock_db(&db).expect("lock");
            connection
                .pragma_update(None, "query_only", false)
                .expect("query_only off");
        }

        let remaining =
            get_ai_provider_config_inner(&db, &credentials, &created.id).expect("row remains");
        assert!(!remaining.has_credential);
    }

    #[test]
    fn delete_both_succeeds() {
        let db = test_db();
        let credentials = MemoryCredentialStore::new();
        let created = create_ai_provider_config_inner(&db, &credentials, sample_input("Gone"))
            .expect("create");
        set_ai_provider_api_key_inner(&db, &credentials, &created.id, "sk-gone").expect("set");

        delete_ai_provider_config_inner(&db, &credentials, &created.id).expect("delete");
        assert!(!credentials.contains(&created.id));
        let err = get_ai_provider_config_inner(&db, &credentials, &created.id).expect_err("gone");
        assert!(matches!(err, AppError::NotFound(_)));
        assert_eq!(CommandError::from(err).code, "NOT_FOUND");
    }

    #[test]
    fn credential_error_codes_are_stable() {
        assert_eq!(
            CommandError::from(AppError::CredentialUnavailable).code,
            "CREDENTIAL_UNAVAILABLE"
        );
        assert_eq!(
            CommandError::from(AppError::CredentialInvalid).code,
            "CREDENTIAL_INVALID"
        );
        assert_eq!(
            CommandError::from(AppError::CredentialFailed).code,
            "CREDENTIAL_FAILED"
        );
        assert_eq!(
            CommandError::from(AppError::Validation("x".into())).code,
            "VALIDATION"
        );
        assert_eq!(
            CommandError::from(AppError::NotFound("x".into())).code,
            "NOT_FOUND"
        );
        assert_eq!(
            CommandError::from(AppError::Database("x".into())).code,
            "DATABASE"
        );
    }

    #[test]
    fn no_get_api_key_symbol_in_this_module() {
        // Compile-time / source-level guard: this module must not expose a get-key API.
        // Runtime check: returned DTO JSON never contains api_key.
        let db = test_db();
        let credentials = MemoryCredentialStore::new();
        let created = create_ai_provider_config_inner(&db, &credentials, sample_input("Safe"))
            .expect("create");
        set_ai_provider_api_key_inner(&db, &credentials, &created.id, "sk-safe").expect("set");
        let dto = get_ai_provider_config_inner(&db, &credentials, &created.id).expect("get");
        let keys: serde_json::Value =
            serde_json::from_str(&serde_json::to_string(&dto).unwrap()).unwrap();
        assert!(keys.get("api_key").is_none());
        assert!(keys.get("secret").is_none());
        assert_eq!(keys.get("has_credential"), Some(&serde_json::json!(true)));
    }

    #[test]
    fn concurrent_set_during_delete_does_not_leave_orphan_credential() {
        use std::sync::{Arc, Barrier};
        use std::time::Duration;

        let db = Arc::new(test_db());
        let credentials = Arc::new(MemoryCredentialStore::new());
        let created =
            create_ai_provider_config_inner(&db, credentials.as_ref(), sample_input("Race"))
                .expect("create");
        let id = created.id.clone();
        set_ai_provider_api_key_inner(&db, credentials.as_ref(), &id, "sk-before-delete")
            .expect("set");

        // Pause delete after OS credential removal, while mutation gate is still held.
        let mid_delete = Arc::new(Barrier::new(2));
        let mid_delete_for_hook = Arc::clone(&mid_delete);
        credentials.set_after_delete(move || {
            mid_delete_for_hook.wait();
            // Keep holding the mutation gate briefly so the set thread blocks on it.
            std::thread::sleep(Duration::from_millis(80));
        });

        let db_delete = Arc::clone(&db);
        let creds_delete = Arc::clone(&credentials);
        let id_delete = id.clone();
        let delete_handle = std::thread::spawn(move || {
            delete_ai_provider_config_inner(db_delete.as_ref(), creds_delete.as_ref(), &id_delete)
        });

        // Wait until delete has removed the OS credential, then attempt set.
        mid_delete.wait();
        let set_result = set_ai_provider_api_key_inner(
            db.as_ref(),
            credentials.as_ref(),
            &id,
            "sk-orphan-attempt",
        );

        let delete_result = delete_handle.join().expect("delete thread");
        assert!(
            delete_result.is_ok(),
            "delete must succeed: {delete_result:?}"
        );
        assert!(
            matches!(set_result, Err(AppError::NotFound(_))),
            "set after delete must fail with NotFound, got {set_result:?}"
        );
        assert!(
            !credentials.contains(&id),
            "must not leave an orphan credential after interleaved set/delete"
        );
    }
}
