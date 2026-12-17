import { invokeCommand } from "./tauri";

export type AppDataInfo = {
  app_data_dir: string;
  database_path: string;
};

export function getAppDataInfo(): Promise<AppDataInfo> {
  return invokeCommand<AppDataInfo>("get_app_data_info");
}

export function openAppDataDir(): Promise<void> {
  return invokeCommand<void>("open_app_data_dir");
}
