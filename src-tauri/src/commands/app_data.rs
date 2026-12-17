use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::error::{AppError, CommandError};

#[derive(Debug, Clone, Serialize)]
pub struct AppDataInfo {
    pub app_data_dir: String,
    pub database_path: String,
}

#[tauri::command]
pub fn get_app_data_info(app: AppHandle) -> Result<AppDataInfo, CommandError> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| AppError::Internal(error.to_string()))?;
    let database_path = app_data_dir.join("opalus.sqlite");
    Ok(AppDataInfo {
        app_data_dir: app_data_dir.to_string_lossy().to_string(),
        database_path: database_path.to_string_lossy().to_string(),
    })
}

#[tauri::command]
pub fn open_app_data_dir(app: AppHandle) -> Result<(), CommandError> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| AppError::Internal(error.to_string()))?;
    if !app_data_dir.exists() {
        std::fs::create_dir_all(&app_data_dir).map_err(|error| {
            AppError::Internal(format!("Failed to create app data dir: {error}"))
        })?;
    }
    open_directory(&app_data_dir)?;
    Ok(())
}

fn open_directory(path: &std::path::Path) -> Result<(), AppError> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(path)
            .spawn()
            .map_err(|error| AppError::Internal(format!("Failed to open folder: {error}")))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err(AppError::Internal(
            "Opening the data folder is only supported on Windows in this build.".to_string(),
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::AppDataInfo;

    #[test]
    fn app_data_info_shape_is_non_empty_when_constructed() {
        let info = AppDataInfo {
            app_data_dir: "C:\\Users\\me\\AppData\\Roaming\\com.opalus.app".to_string(),
            database_path: "C:\\Users\\me\\AppData\\Roaming\\com.opalus.app\\opalus.sqlite"
                .to_string(),
        };
        assert!(!info.app_data_dir.is_empty());
        assert!(info.database_path.ends_with("opalus.sqlite"));
    }
}
