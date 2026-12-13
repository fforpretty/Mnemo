import { AppError } from "../../services/errors";
import { getLocale, t, type Locale } from "../../i18n";

/**
 * Maps invoke / AppError codes from the AI ask path to short, safe UI copy.
 *
 * Backend AI codes (error.rs): AI_TIMEOUT, AI_HTTP, AI_PROTOCOL,
 * AI_RESPONSE_TOO_LARGE, CREDENTIAL_*, VALIDATION, NOT_FOUND, IO, …
 * Messages for unit AI variants are fixed and already redacted.
 */
export function formatAskAiError(
  error: unknown,
  locale: Locale = getLocale(),
): string {
  if (error instanceof AppError) {
    switch (error.code) {
      case "AI_TIMEOUT":
        return t("errors.askAi.timeout", locale);
      case "AI_HTTP":
        return t("errors.askAi.http", locale);
      case "AI_PROTOCOL":
        return t("errors.askAi.protocol", locale);
      case "AI_RESPONSE_TOO_LARGE":
        return t("errors.askAi.responseTooLarge", locale);
      case "CREDENTIAL_UNAVAILABLE":
        return t("errors.askAi.credentialUnavailable", locale);
      case "CREDENTIAL_INVALID":
        return t("errors.askAi.credentialInvalid", locale);
      case "CREDENTIAL_FAILED":
        return t("errors.askAi.credentialFailed", locale);
      case "NOT_FOUND":
        return t("errors.askAi.notFound", locale);
      case "DATABASE_UNAVAILABLE":
        return t("errors.askAi.databaseUnavailable", locale);
      case "IO":
        return t("errors.askAi.io", locale);
      case "VALIDATION":
        return formatAskAiValidationMessage(error.message, locale);
      case "INTERNAL":
        return t("errors.askAi.generic", locale);
      default:
        return t("errors.askAi.generic", locale);
    }
  }

  return t("errors.askAi.generic", locale);
}

/**
 * VALIDATION messages from AIService / Adapter are fixed English strings.
 * Map known ones by English substring; never echo unexpected text.
 */
export function formatAskAiValidationMessage(
  message: string,
  locale: Locale = getLocale(),
): string {
  const normalized = message.trim().toLowerCase();

  if (normalized.includes("no ai provider is enabled")) {
    return t("errors.askAi.validation.noProvider", locale);
  }
  if (normalized.includes("api key is not configured")) {
    return t("errors.askAi.validation.noApiKey", locale);
  }
  if (normalized.includes("question is required")) {
    return t("errors.askAi.validation.questionRequired", locale);
  }
  if (normalized.includes("question must be at most")) {
    return t("errors.askAi.validation.questionTooLong", locale);
  }
  if (
    normalized.includes("project_id is required") ||
    normalized.includes("project_id must be a valid uuid")
  ) {
    return t("errors.askAi.validation.invalidProject", locale);
  }
  if (normalized.includes("api_key is required")) {
    return t("errors.askAi.validation.apiKeyRequired", locale);
  }
  if (
    normalized.includes("check model id") ||
    normalized.includes("rejected the request")
  ) {
    return t("errors.askAi.validation.modelOrUrl", locale);
  }
  if (normalized.includes("rate limit")) {
    return t("errors.askAi.validation.rateLimit", locale);
  }

  return t("errors.askAi.validation.generic", locale);
}

export function formatAskAiNavigationError(
  kind: "chapter" | "knowledge_entry",
  locale: Locale = getLocale(),
): string {
  if (kind === "chapter") {
    return t("errors.askAi.nav.chapter", locale);
  }
  return t("errors.askAi.nav.knowledgeEntry", locale);
}
