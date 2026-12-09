import type { DbHealthResponse, PingResponse } from "../types/commands";
import { invokeCommand } from "./tauri";

export function pingBackend(): Promise<PingResponse> {
  return invokeCommand<PingResponse>("ping");
}

export function checkDatabase(): Promise<DbHealthResponse> {
  return invokeCommand<DbHealthResponse>("db_health");
}
