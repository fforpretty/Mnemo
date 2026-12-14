use std::sync::Arc;

use tauri::State;

use crate::commands::db_lock::lock_db;
use crate::db::Db;
use crate::error::CommandError;
use crate::models::{
    ImportApplyResult, ImportPreviewPlan, ImportSplitMode, StagedImportView,
};
use crate::services::import_service;
use crate::services::import_staging::ImportStagingStore;

#[tauri::command]
pub fn import_parse_path(
    staging: State<'_, Arc<ImportStagingStore>>,
    path: String,
) -> Result<StagedImportView, CommandError> {
    Ok(import_service::stage_from_path(staging.inner(), &path)?)
}

#[tauri::command]
pub fn import_parse_text(
    staging: State<'_, Arc<ImportStagingStore>>,
    text: String,
    source_label: Option<String>,
    format_hint: Option<String>,
) -> Result<StagedImportView, CommandError> {
    Ok(import_service::stage_from_text(
        staging.inner(),
        &text,
        source_label,
        format_hint,
    )?)
}

#[tauri::command]
pub fn import_preview_plan(
    staging: State<'_, Arc<ImportStagingStore>>,
    staged_import_id: String,
    mode: Option<ImportSplitMode>,
) -> Result<ImportPreviewPlan, CommandError> {
    Ok(import_service::preview_plan(
        staging.inner(),
        &staged_import_id,
        mode.unwrap_or_default(),
    )?)
}

#[tauri::command]
pub fn import_apply(
    db: State<'_, Db>,
    staging: State<'_, Arc<ImportStagingStore>>,
    staged_import_id: String,
    project_id: String,
    volume_id: String,
    mode: Option<ImportSplitMode>,
    title_overrides: Option<Vec<String>>,
) -> Result<ImportApplyResult, CommandError> {
    let connection = lock_db(&db)?;
    Ok(import_service::apply_import(
        &connection,
        staging.inner(),
        &staged_import_id,
        &project_id,
        &volume_id,
        mode.unwrap_or_default(),
        title_overrides.as_deref(),
    )?)
}

#[tauri::command]
pub fn import_discard(
    staging: State<'_, Arc<ImportStagingStore>>,
    staged_import_id: String,
) -> Result<(), CommandError> {
    Ok(import_service::discard(staging.inner(), &staged_import_id)?)
}
