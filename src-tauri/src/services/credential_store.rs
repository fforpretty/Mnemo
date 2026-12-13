//! OS credential store wrapper for AI Provider API keys (ADR-024).
//!
//! Secrets never leave this module toward Tauri commands or logs.
//! Ordinary unit tests must not touch the real Windows Credential Manager;
//! see the ignored `manual_windows_credential_round_trip` test for a
//! documented manual verification procedure.

use std::fmt;
use std::sync::{Mutex, MutexGuard};

use keyring::Entry;

/// Stable service name for OPALUS AI Provider credentials.
pub const SERVICE_NAME: &str = "com.opalus.app.ai-provider";

/// Credential store failures safe to surface (no secrets, no platform detail).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CredentialError {
    /// No credential exists for the given id (`keyring::Error::NoEntry` on get).
    NotFound,
    /// System credential store cannot be used.
    Unavailable,
    /// Empty id/secret, or platform rejected attribute length/validity.
    InvalidInput,
    /// More than one matching credential exists.
    Ambiguous,
    /// Unexpected failure, including a poisoned process mutex.
    Internal,
}

impl fmt::Display for CredentialError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NotFound => write!(f, "credential not found"),
            Self::Unavailable => write!(f, "system credential store is unavailable"),
            Self::InvalidInput => write!(f, "invalid credential input"),
            Self::Ambiguous => write!(f, "ambiguous credential entry"),
            Self::Internal => write!(f, "internal credential store error"),
        }
    }
}

impl std::error::Error for CredentialError {}

/// Minimal port used by Provider services/commands (production + tests).
pub trait CredentialPort: Send + Sync {
    fn get(&self, credential_id: &str) -> Result<Option<String>, CredentialError>;
    fn set(&self, credential_id: &str, secret: &str) -> Result<(), CredentialError>;
    fn delete(&self, credential_id: &str) -> Result<(), CredentialError>;

    /// Whether a secret is stored. Does not return the secret to callers.
    fn has_credential(&self, credential_id: &str) -> Result<bool, CredentialError> {
        Ok(self.get(credential_id)?.is_some())
    }

    /// Serialize provider credential lifecycles (set / clear / delete-provider).
    ///
    /// Lock order: acquire this gate first, then the Db mutex, then the per-call
    /// OS credential lock inside get/set/delete. Never reverse that order.
    fn with_provider_mutation<R, F>(&self, f: F) -> Result<R, CredentialError>
    where
        F: FnOnce() -> R;
}

/// Process-local wrapper over the OS credential store.
///
/// All OS credential operations on a single instance are serialized via an
/// internal mutex. Registered once as Tauri State for the whole app.
pub struct CredentialStore {
    lock: Mutex<()>,
    /// Gates set/clear/delete-provider so they cannot interleave mid-lifecycle.
    provider_mutation_gate: Mutex<()>,
}

impl CredentialStore {
    pub fn new() -> Self {
        Self {
            lock: Mutex::new(()),
            provider_mutation_gate: Mutex::new(()),
        }
    }

    /// Read a credential. `Ok(None)` means nothing was saved (not an error).
    pub fn get(&self, credential_id: &str) -> Result<Option<String>, CredentialError> {
        validate_credential_id(credential_id)?;
        let _guard = lock_store(&self.lock)?;
        let entry = Entry::new(SERVICE_NAME, credential_id).map_err(map_keyring_error)?;
        match entry.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(error) => Err(map_keyring_error(error)),
        }
    }

    /// Create or overwrite a credential (no prior delete required).
    pub fn set(&self, credential_id: &str, secret: &str) -> Result<(), CredentialError> {
        validate_credential_id(credential_id)?;
        validate_secret(secret)?;
        let _guard = lock_store(&self.lock)?;
        let entry = Entry::new(SERVICE_NAME, credential_id).map_err(map_keyring_error)?;
        entry.set_password(secret).map_err(map_keyring_error)
    }

    /// Delete a credential. Missing entries are treated as success (idempotent).
    pub fn delete(&self, credential_id: &str) -> Result<(), CredentialError> {
        validate_credential_id(credential_id)?;
        let _guard = lock_store(&self.lock)?;
        let entry = Entry::new(SERVICE_NAME, credential_id).map_err(map_keyring_error)?;
        match entry.delete_credential() {
            Ok(()) => Ok(()),
            Err(keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(map_keyring_error(error)),
        }
    }
}

impl Default for CredentialStore {
    fn default() -> Self {
        Self::new()
    }
}

impl CredentialPort for CredentialStore {
    fn get(&self, credential_id: &str) -> Result<Option<String>, CredentialError> {
        CredentialStore::get(self, credential_id)
    }

    fn set(&self, credential_id: &str, secret: &str) -> Result<(), CredentialError> {
        CredentialStore::set(self, credential_id, secret)
    }

    fn delete(&self, credential_id: &str) -> Result<(), CredentialError> {
        CredentialStore::delete(self, credential_id)
    }

    fn with_provider_mutation<R, F>(&self, f: F) -> Result<R, CredentialError>
    where
        F: FnOnce() -> R,
    {
        let _gate = lock_store(&self.provider_mutation_gate)?;
        Ok(f())
    }
}

fn validate_credential_id(credential_id: &str) -> Result<(), CredentialError> {
    if credential_id.is_empty() {
        return Err(CredentialError::InvalidInput);
    }
    Ok(())
}

fn validate_secret(secret: &str) -> Result<(), CredentialError> {
    if secret.is_empty() {
        return Err(CredentialError::InvalidInput);
    }
    Ok(())
}

fn lock_store(lock: &Mutex<()>) -> Result<MutexGuard<'_, ()>, CredentialError> {
    lock.lock().map_err(|_| CredentialError::Internal)
}

/// Map keyring errors without copying Display/Debug text (may contain platform detail).
fn map_keyring_error(error: keyring::Error) -> CredentialError {
    match error {
        keyring::Error::NoEntry => CredentialError::NotFound,
        keyring::Error::NoStorageAccess(_) | keyring::Error::PlatformFailure(_) => {
            CredentialError::Unavailable
        }
        keyring::Error::TooLong(_, _) | keyring::Error::Invalid(_, _) => {
            CredentialError::InvalidInput
        }
        keyring::Error::Ambiguous(_) => CredentialError::Ambiguous,
        keyring::Error::BadEncoding(_) => CredentialError::Internal,
        _ => CredentialError::Internal,
    }
}

/// Map credential errors to AppError without leaking platform or secret text.
pub fn map_credential_error(error: CredentialError) -> crate::error::AppError {
    use crate::error::AppError;
    match error {
        CredentialError::Unavailable => AppError::CredentialUnavailable,
        CredentialError::InvalidInput => AppError::CredentialInvalid,
        CredentialError::NotFound | CredentialError::Ambiguous | CredentialError::Internal => {
            AppError::CredentialFailed
        }
    }
}

/// In-memory credential store for unit tests (never touches the OS).
#[cfg(test)]
pub struct MemoryCredentialStore {
    entries: Mutex<std::collections::HashMap<String, String>>,
    fail_get: Mutex<bool>,
    fail_delete: Mutex<bool>,
    provider_mutation_gate: Mutex<()>,
    after_delete: Mutex<Option<Box<dyn Fn() + Send>>>,
}

#[cfg(test)]
impl MemoryCredentialStore {
    pub fn new() -> Self {
        Self {
            entries: Mutex::new(std::collections::HashMap::new()),
            fail_get: Mutex::new(false),
            fail_delete: Mutex::new(false),
            provider_mutation_gate: Mutex::new(()),
            after_delete: Mutex::new(None),
        }
    }

    pub fn set_fail_get(&self, value: bool) {
        *self.fail_get.lock().expect("fail_get lock") = value;
    }

    pub fn set_fail_delete(&self, value: bool) {
        *self.fail_delete.lock().expect("fail_delete lock") = value;
    }

    pub fn set_after_delete<F>(&self, callback: F)
    where
        F: Fn() + Send + 'static,
    {
        *self.after_delete.lock().expect("after_delete lock") = Some(Box::new(callback));
    }

    pub fn contains(&self, credential_id: &str) -> bool {
        self.entries
            .lock()
            .expect("entries lock")
            .contains_key(credential_id)
    }
}

#[cfg(test)]
impl Default for MemoryCredentialStore {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
impl CredentialPort for MemoryCredentialStore {
    fn get(&self, credential_id: &str) -> Result<Option<String>, CredentialError> {
        validate_credential_id(credential_id)?;
        if *self
            .fail_get
            .lock()
            .map_err(|_| CredentialError::Internal)?
        {
            return Err(CredentialError::Unavailable);
        }
        Ok(self
            .entries
            .lock()
            .map_err(|_| CredentialError::Internal)?
            .get(credential_id)
            .cloned())
    }

    fn set(&self, credential_id: &str, secret: &str) -> Result<(), CredentialError> {
        validate_credential_id(credential_id)?;
        validate_secret(secret)?;
        self.entries
            .lock()
            .map_err(|_| CredentialError::Internal)?
            .insert(credential_id.to_string(), secret.to_string());
        Ok(())
    }

    fn delete(&self, credential_id: &str) -> Result<(), CredentialError> {
        validate_credential_id(credential_id)?;
        if *self
            .fail_delete
            .lock()
            .map_err(|_| CredentialError::Internal)?
        {
            return Err(CredentialError::Unavailable);
        }
        self.entries
            .lock()
            .map_err(|_| CredentialError::Internal)?
            .remove(credential_id);
        if let Some(callback) = self
            .after_delete
            .lock()
            .map_err(|_| CredentialError::Internal)?
            .as_ref()
        {
            callback();
        }
        Ok(())
    }

    fn with_provider_mutation<R, F>(&self, f: F) -> Result<R, CredentialError>
    where
        F: FnOnce() -> R,
    {
        let _gate = lock_store(&self.provider_mutation_gate)?;
        Ok(f())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};

    #[test]
    fn rejects_empty_credential_id() {
        let store = CredentialStore::new();
        assert_eq!(store.get("").unwrap_err(), CredentialError::InvalidInput);
        assert_eq!(
            store.set("", "not-empty").unwrap_err(),
            CredentialError::InvalidInput
        );
        assert_eq!(store.delete("").unwrap_err(), CredentialError::InvalidInput);
    }

    #[test]
    fn rejects_empty_secret() {
        let store = CredentialStore::new();
        assert_eq!(
            store.set("provider-id", "").unwrap_err(),
            CredentialError::InvalidInput
        );
    }

    #[test]
    fn display_never_includes_secret_text() {
        let secret = "sk-super-secret-value-do-not-leak";
        for variant in [
            CredentialError::NotFound,
            CredentialError::Unavailable,
            CredentialError::InvalidInput,
            CredentialError::Ambiguous,
            CredentialError::Internal,
        ] {
            let text = variant.to_string();
            assert!(
                !text.contains(secret),
                "Display leaked secret for {variant:?}: {text}"
            );
            assert!(
                !text.contains("sk-"),
                "Display looks like it could contain a key fragment: {text}"
            );
        }

        let store = CredentialStore::new();
        let err = store.set("provider-id", "").unwrap_err();
        assert_eq!(err.to_string(), "invalid credential input");
    }

    #[test]
    fn map_keyring_error_distinguishes_missing_and_unavailable() {
        assert_eq!(
            map_keyring_error(keyring::Error::NoEntry),
            CredentialError::NotFound
        );
        assert_eq!(
            map_keyring_error(keyring::Error::NoStorageAccess(Box::new(
                std::io::Error::other("locked")
            ))),
            CredentialError::Unavailable
        );
        assert_eq!(
            map_keyring_error(keyring::Error::PlatformFailure(Box::new(
                std::io::Error::other("platform")
            ))),
            CredentialError::Unavailable
        );
    }

    #[test]
    fn map_keyring_error_maps_input_and_internal_variants() {
        assert_eq!(
            map_keyring_error(keyring::Error::TooLong("password".into(), 2560)),
            CredentialError::InvalidInput
        );
        assert_eq!(
            map_keyring_error(keyring::Error::Invalid("user".into(), "empty".into())),
            CredentialError::InvalidInput
        );
        assert_eq!(
            map_keyring_error(keyring::Error::BadEncoding(vec![0xff, 0xfe])),
            CredentialError::Internal
        );
    }

    #[test]
    fn map_keyring_error_display_is_safe() {
        let mapped = map_keyring_error(keyring::Error::Invalid(
            "password".into(),
            "contains-secret-fragment-xyz".into(),
        ));
        let text = mapped.to_string();
        assert!(!text.contains("contains-secret-fragment-xyz"));
        assert!(!text.contains("password"));
        assert_eq!(text, "invalid credential input");
    }

    #[test]
    fn map_credential_error_uses_stable_safe_messages() {
        use crate::error::{AppError, CommandError};

        let unavailable = map_credential_error(CredentialError::Unavailable);
        assert!(matches!(unavailable, AppError::CredentialUnavailable));
        let cmd = CommandError::from(unavailable);
        assert_eq!(cmd.code, "CREDENTIAL_UNAVAILABLE");
        assert!(!cmd.message.contains("sk-"));

        let invalid = map_credential_error(CredentialError::InvalidInput);
        assert_eq!(CommandError::from(invalid).code, "CREDENTIAL_INVALID");

        let failed = map_credential_error(CredentialError::Internal);
        assert_eq!(CommandError::from(failed).code, "CREDENTIAL_FAILED");
    }

    #[test]
    fn mutex_poison_maps_to_internal() {
        let lock = Arc::new(Mutex::new(()));
        let lock_clone = Arc::clone(&lock);
        let _ = std::thread::spawn(move || {
            let _guard = lock_clone.lock().unwrap();
            panic!("poison the mutex on purpose");
        })
        .join();

        let err = lock_store(&lock).unwrap_err();
        assert_eq!(err, CredentialError::Internal);
        assert_eq!(err.to_string(), "internal credential store error");
    }

    #[test]
    fn memory_store_round_trip_and_has_credential() {
        let store = MemoryCredentialStore::new();
        assert!(!store.has_credential("id-1").unwrap());
        store.set("id-1", "secret-a").unwrap();
        assert!(store.has_credential("id-1").unwrap());
        assert_eq!(store.get("id-1").unwrap().as_deref(), Some("secret-a"));
        store.set("id-1", "secret-b").unwrap();
        assert_eq!(store.get("id-1").unwrap().as_deref(), Some("secret-b"));
        store.delete("id-1").unwrap();
        assert!(!store.has_credential("id-1").unwrap());
        store.delete("id-1").unwrap();
    }

    /// Manual Windows Credential Manager round-trip.
    ///
    /// Steps (run only when intentionally validating OS integration):
    /// 1. Use a random test `credential_id` (never a real provider UUID in prod data).
    /// 2. Write a fictional test key (never a real API key).
    /// 3. Read and compare.
    /// 4. Delete.
    /// 5. Read again and expect `Ok(None)`.
    ///
    /// Always cleans up the test credential, even on assertion failure paths that
    /// reach `delete`. Do not run under ordinary CI (`cargo test` skips `#[ignore]`).
    #[test]
    #[ignore = "manual Windows Credential Manager round-trip; writes a temporary test credential"]
    fn manual_windows_credential_round_trip() {
        let id = format!("opalus-test-{}", uuid::Uuid::new_v4());
        let fictional_key = "opalus-fictional-test-key-not-a-real-api-key";
        let store = CredentialStore::new();

        store.set(&id, fictional_key).expect("set test credential");
        let read = store.get(&id).expect("get test credential");
        assert_eq!(read.as_deref(), Some(fictional_key));

        store.delete(&id).expect("delete test credential");
        let after = store.get(&id).expect("get after delete");
        assert_eq!(after, None);

        store.delete(&id).expect("idempotent delete");
    }
}
