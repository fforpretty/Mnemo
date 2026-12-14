//! Process-wide staged import buffers (TTL). Restart clears them.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use uuid::Uuid;

use crate::error::AppError;
use crate::models::{ImportSourceKind, IMPORT_STAGING_TTL_SECS};

#[derive(Debug, Clone)]
pub struct StagedImport {
    pub id: String,
    pub source_kind: ImportSourceKind,
    pub source_label: String,
    pub format: String,
    pub content: String,
    pub created_at: Instant,
    pub created_at_ms: u64,
}

pub struct ImportStagingStore {
    inner: Mutex<HashMap<String, StagedImport>>,
}

impl Default for ImportStagingStore {
    fn default() -> Self {
        Self::new()
    }
}

impl ImportStagingStore {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(HashMap::new()),
        }
    }

    pub fn insert(
        &self,
        source_kind: ImportSourceKind,
        source_label: String,
        format: String,
        content: String,
    ) -> Result<StagedImport, AppError> {
        self.purge_expired();
        let id = Uuid::new_v4().to_string();
        let created_at_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        let staged = StagedImport {
            id: id.clone(),
            source_kind,
            source_label,
            format,
            content,
            created_at: Instant::now(),
            created_at_ms,
        };
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::Internal("import staging lock poisoned".into()))?;
        guard.insert(id, staged.clone());
        Ok(staged)
    }

    pub fn get(&self, id: &str) -> Result<StagedImport, AppError> {
        self.purge_expired();
        let guard = self
            .inner
            .lock()
            .map_err(|_| AppError::Internal("import staging lock poisoned".into()))?;
        guard
            .get(id)
            .cloned()
            .ok_or_else(|| AppError::NotFound(format!("staged import not found: {id}")))
    }

    pub fn remove(&self, id: &str) -> Result<(), AppError> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| AppError::Internal("import staging lock poisoned".into()))?;
        guard.remove(id);
        Ok(())
    }

    fn purge_expired(&self) {
        let ttl = Duration::from_secs(IMPORT_STAGING_TTL_SECS);
        if let Ok(mut guard) = self.inner.lock() {
            guard.retain(|_, v| v.created_at.elapsed() <= ttl);
        }
    }
}

static GLOBAL: OnceLock<Arc<ImportStagingStore>> = OnceLock::new();

pub fn init_global(store: Arc<ImportStagingStore>) {
    let _ = GLOBAL.set(store);
}

pub fn global() -> Arc<ImportStagingStore> {
    GLOBAL
        .get()
        .cloned()
        .unwrap_or_else(|| Arc::new(ImportStagingStore::new()))
}
