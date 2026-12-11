import type { RestoreReport } from "../types/commands";
import { invokeCommand } from "./tauri";

/** Restore the live database from a user-selected candidate SQLite file. */
export function restoreDatabase(candidatePath: string): Promise<RestoreReport> {
  return invokeCommand<RestoreReport>("restore_database", { candidatePath });
}
