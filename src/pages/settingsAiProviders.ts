import { AppError } from "../services/errors";
import type { AiProviderConfig } from "../types/aiProvider";

export const DELETE_PROVIDER_CONFIRM_MESSAGE =
  "Delete this AI provider configuration? Mnemo will also try to remove its API key from the system credential store. This cannot be undone.";

export const CLEAR_API_KEY_CONFIRM_MESSAGE =
  "Clear the saved API key for this provider? The configuration will remain, but AI requests will fail until you set a new key.";

export function formatAiProviderError(error: unknown): string {
  if (error instanceof AppError) {
    switch (error.code) {
      case "CREDENTIAL_UNAVAILABLE":
        return "System credential store is unavailable. Check Windows Credential Manager access, then retry.";
      case "CREDENTIAL_INVALID":
        return "The API key was rejected (empty, too long, or invalid for the system store).";
      case "CREDENTIAL_FAILED":
        return "Credential operation failed. Try again; if it persists, check system credential store status.";
      case "NOT_FOUND":
        return "That provider configuration no longer exists. Refresh the list.";
      case "VALIDATION":
        return error.message;
      case "DATABASE_UNAVAILABLE":
        return "Database is currently unavailable. Try again after restore finishes.";
      default:
        return `${error.code}: ${error.message}`;
    }
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Unknown error";
}

/** True when a later load generation has started (ignore stale responses). */
export function isStaleLoadGeneration(
  requestGeneration: number,
  currentGeneration: number,
): boolean {
  return requestGeneration !== currentGeneration;
}

export function credentialStatusLabel(config: AiProviderConfig): string {
  return config.has_credential ? "API key saved" : "No API key";
}

export function enabledStatusLabel(config: AiProviderConfig): string {
  return config.enabled ? "Enabled" : "Disabled";
}
