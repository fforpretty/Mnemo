mod commands;
mod db;
mod error;

use std::sync::Mutex;

use tauri::Manager;

use crate::db::Db;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            let db_path = app_data_dir.join("mnemo.sqlite");
            let connection = db::open_and_migrate(&db_path)
                .map_err(|error| Box::<dyn std::error::Error>::from(error.to_string()))?;
            app.manage(Db {
                connection: Mutex::new(connection),
                path: db_path,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::ping,
            commands::db_health
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
