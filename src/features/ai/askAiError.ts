import { AppError } from "../../services/errors";

const GENERIC_FAILURE =
  "Something went wrong while asking AI. Please try again.";

/**
 * Maps invoke / AppError codes from the AI ask path to short, safe UI copy.
 *
 * Backend AI codes (error.rs): AI_TIMEOUT, AI_HTTP, AI_PROTOCOL,
 * AI_RESPONSE_TOO_LARGE, CREDENTIAL_*, VALIDATION, NOT_FOUND, IO, …
 * Messages for unit AI variants are fixed and already redacted.
 */
export function formatAskAiError(error: unknown): string {
  if (error instanceof AppError) {
    switch (error.code) {
      case "AI_TIMEOUT":
        return "The AI service timed out. Please try again later.";
      case "AI_HTTP":
        return "The AI service could not process the request. Check the service status or provider settings.";
      case "AI_PROTOCOL":
        return "The AI service returned a response that could not be understood.";
      case "AI_RESPONSE_TOO_LARGE":
        return "The AI service response exceeded the allowed size.";
      case "CREDENTIAL_UNAVAILABLE":
        return "The system credential store is unavailable. Check Windows Credential Manager access, then retry.";
      case "CREDENTIAL_INVALID":
        return "The saved API key is invalid. Set a new key in Settings → AI Provider.";
      case "CREDENTIAL_FAILED":
        return "Could not read the API key from the system credential store. Try again from Settings.";
      case "NOT_FOUND":
        return "That project could not be found. It may have been removed.";
      case "DATABASE_UNAVAILABLE":
        return "The database is temporarily unavailable. Try again after restore finishes.";
      case "IO":
        return "Could not reach the AI service. Check the network or local provider address.";
      case "VALIDATION":
        return formatAskAiValidationMessage(error.message);
      case "INTERNAL":
        return GENERIC_FAILURE;
      default:
        // Known codes only: never echo arbitrary payloads from unknown shapes.
        return GENERIC_FAILURE;
    }
  }

  // Non-AppError: do not surface raw Error.message (may be unsafe).
  return GENERIC_FAILURE;
}

/**
 * VALIDATION messages from AIService / Adapter are fixed English strings.
 * Map known ones; fall back without echoing unexpected text.
 */
export function formatAskAiValidationMessage(message: string): string {
  const normalized = message.trim().toLowerCase();

  if (normalized.includes("no ai provider is enabled")) {
    return "No AI provider is enabled. Enable one in Settings → AI Provider.";
  }
  if (normalized.includes("api key is not configured")) {
    return "No API key is saved for the enabled provider. Set a key in Settings → AI Provider.";
  }
  if (normalized.includes("question is required")) {
    return "Enter a question before asking.";
  }
  if (normalized.includes("question must be at most")) {
    return "That question is too long. Shorten it and try again.";
  }
  if (
    normalized.includes("project_id is required") ||
    normalized.includes("project_id must be a valid uuid")
  ) {
    return "The current project is invalid. Re-open the project and try again.";
  }
  if (normalized.includes("api_key is required")) {
    return "No API key is available for this request. Set a key in Settings → AI Provider.";
  }

  return "The request could not be validated. Check your question and AI provider settings.";
}

export function formatAskAiNavigationError(kind: "chapter" | "knowledge_entry"): string {
  if (kind === "chapter") {
    return "Could not open this chapter. If you have unsaved edits, save or discard them and try again.";
  }
  return "Could not open this knowledge entry. If you have unsaved edits, save or discard them and try again.";
}
