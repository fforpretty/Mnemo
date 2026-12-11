import { invokeCommand } from "./tauri";

/** Manual database backup to a user-chosen destination path. */
export function backupDatabase(destinationPath: string): Promise<void> {
  return invokeCommand<void>("backup_database", { destinationPath });
}
