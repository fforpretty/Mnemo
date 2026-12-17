mod ai;
mod commands;
mod db;
mod diagnostics;
mod error;
mod logging;
mod models;
mod repositories;
mod services;
mod time_util;

#[cfg(test)]
mod fixtures;
#[cfg(test)]
mod vacuum_into_ro_probe_tests;

use std::sync::{Arc, Mutex};

use tauri::Manager;

use crate::db::Db;
use crate::diagnostics::{DiagEvent, TARGET_STARTUP};
use crate::services::credential_store::CredentialStore;
use crate::services::import_staging::{self, ImportStagingStore};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            // Soft file-logger install: failures leave no global logger and do not
            // abort setup. DB / path errors below still fail startup normally.
            let _ = logging::try_init_file_logger(app.handle());

            diagnostics::emit_info(TARGET_STARTUP, DiagEvent::AppStart);

            let app_data_dir = app.path().app_data_dir()?;
            let db_path = app_data_dir.join("opalus.sqlite");
            // AppError Display may include paths for the setup failure surface; logs use codes only.
            let connection = db::open_and_migrate(&db_path)
                .map_err(|error| Box::<dyn std::error::Error>::from(error.to_string()))?;
            app.manage(Db {
                connection: Mutex::new(Some(connection)),
                path: db_path,
            });
            app.manage(CredentialStore::new());
            let import_staging = Arc::new(ImportStagingStore::new());
            import_staging::init_global(import_staging.clone());
            app.manage(import_staging);
            app.manage(crate::ai::agent::AgentRuntimeState::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::health::ping,
            commands::health::db_health,
            commands::app_data::get_app_data_info,
            commands::app_data::open_app_data_dir,
            commands::import::import_parse_path,
            commands::import::import_parse_text,
            commands::import::import_preview_plan,
            commands::import::import_apply,
            commands::import::import_discard,
            commands::export::export_project_pdf,
            commands::export::export_chapter_pdf,
            commands::backup::backup_database,
            commands::restore::restore_database,
            commands::ai::ask_ai_about_project,
            commands::agent::agent_list_sessions,
            commands::agent::agent_create_session,
            commands::agent::agent_delete_session,
            commands::agent::agent_get_session,
            commands::agent::agent_ensure_session,
            commands::agent::agent_start_task,
            commands::agent::agent_confirm_proposal,
            commands::agent::agent_reject_proposal,
            commands::agent::agent_cancel_task,
            commands::agent::agent_get_task_snapshot,
            commands::agent::agent_list_undoable,
            commands::agent::agent_undo_change,
            commands::agent::agent_undo_task_changes,
            commands::agent::agent_keep_changes,
            commands::agent::agent_rewind_session,
            commands::agent::agent_append_ask_turn,
            commands::agent::agent_notify_restore_succeeded,
            commands::ai_provider_configs::list_ai_provider_configs,
            commands::ai_provider_configs::get_ai_provider_config,
            commands::ai_provider_configs::create_ai_provider_config,
            commands::ai_provider_configs::update_ai_provider_config,
            commands::ai_provider_configs::enable_ai_provider_config,
            commands::ai_provider_configs::disable_ai_provider_config,
            commands::ai_provider_configs::set_ai_provider_api_key,
            commands::ai_provider_configs::clear_ai_provider_api_key,
            commands::ai_provider_configs::delete_ai_provider_config,
            commands::projects::list_projects,
            commands::recent_edits::list_recently_edited,
            commands::projects::get_project,
            commands::projects::create_project,
            commands::projects::update_project,
            commands::projects::archive_project,
            commands::projects::delete_project,
            commands::volumes::list_volumes,
            commands::volumes::create_volume,
            commands::volumes::update_volume,
            commands::volumes::preview_delete_volume,
            commands::volumes::delete_volume,
            commands::volumes::move_volume,
            commands::volumes::reorder_volume,
            commands::knowledge_types::list_knowledge_types,
            commands::knowledge_types::create_custom_knowledge_type,
            commands::knowledge_types::update_custom_knowledge_type,
            commands::knowledge_types::preview_delete_custom_knowledge_type,
            commands::knowledge_types::delete_custom_knowledge_type,
            commands::knowledge_entries::list_knowledge_entries,
            commands::knowledge_entries::get_knowledge_entry,
            commands::knowledge_entries::create_knowledge_entry,
            commands::knowledge_entries::update_knowledge_entry,
            commands::knowledge_entries::preview_delete_knowledge_entry,
            commands::knowledge_entries::delete_knowledge_entry,
            commands::search::search_project,
            commands::relationships::list_project_relationship_graph,
            commands::relationships::list_entry_relationships,
            commands::relationships::create_entry_relationship,
            commands::relationships::update_relationship,
            commands::relationships::list_chapter_relationships,
            commands::relationships::list_entry_chapter_relationships,
            commands::relationships::create_chapter_entry_relationship,
            commands::relationships::update_chapter_entry_relationship,
            commands::relationships::delete_relationship,
            commands::relationship_suggestions::list_entry_relationship_suggestions,
            commands::relationship_suggestions::recompute_entry_relationship_suggestions,
            commands::relationship_suggestions::list_chapter_relationship_suggestions,
            commands::relationship_suggestions::recompute_chapter_relationship_suggestions,
            commands::relationship_suggestions::accept_relationship_suggestion,
            commands::relationship_suggestions::dismiss_relationship_suggestion,
            commands::tags::list_tags,
            commands::tags::create_tag,
            commands::tags::rename_tag,
            commands::tags::preview_delete_tag,
            commands::tags::delete_tag,
            commands::tags::list_entry_tags,
            commands::tags::attach_tag_to_entry,
            commands::tags::detach_tag_from_entry,
            commands::chapters::list_chapters,
            commands::chapters::get_chapter,
            commands::chapters::create_chapter,
            commands::chapters::update_chapter,
            commands::chapters::save_chapter_content,
            commands::chapters::preview_delete_chapter,
            commands::chapters::delete_chapter,
            commands::chapters::move_chapter,
            commands::chapters::reorder_chapter,
            commands::chapters::relocate_chapter
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
