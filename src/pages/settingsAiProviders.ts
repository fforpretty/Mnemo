import { AppError } from "../services/errors";
import type { AiProviderConfig } from "../types/aiProvider";
import { getLocale, t, type Locale } from "../i18n";

export function deleteProviderConfirmMessage(
  locale: Locale = getLocale(),
): string {
  return t("settings.ai.deleteProviderConfirm", locale);
}

export function clearApiKeyConfirmMessage(
  locale: Locale = getLocale(),
): string {
  return t("settings.ai.clearApiKeyConfirm", locale);
}

export function formatAiProviderError(
  error: unknown,
  locale: Locale = getLocale(),
): string {
  if (error instanceof AppError) {
    switch (error.code) {
      case "CREDENTIAL_UNAVAILABLE":
        return t("errors.aiProvider.credentialUnavailable", locale);
      case "CREDENTIAL_INVALID":
        return t("errors.aiProvider.credentialInvalid", locale);
      case "CREDENTIAL_FAILED":
        return t("errors.aiProvider.credentialFailed", locale);
      case "NOT_FOUND":
        return t("errors.aiProvider.notFound", locale);
      case "VALIDATION":
        // Do not echo backend message (may contain internal detail).
        return t("errors.aiProvider.validation.generic", locale);
      case "DATABASE_UNAVAILABLE":
        return t("errors.aiProvider.databaseUnavailable", locale);
      default:
        return t("errors.generic", locale);
    }
  }
  return t("errors.generic", locale);
}

/** True when a later load generation has started (ignore stale responses). */
export function isStaleLoadGeneration(
  requestGeneration: number,
  currentGeneration: number,
): boolean {
  return requestGeneration !== currentGeneration;
}

export function credentialStatusLabel(
  config: AiProviderConfig,
  locale: Locale = getLocale(),
): string {
  return config.has_credential
    ? t("settings.ai.credentialSaved", locale)
    : t("settings.ai.credentialMissing", locale);
}

export function enabledStatusLabel(
  config: AiProviderConfig,
  locale: Locale = getLocale(),
): string {
  return config.enabled
    ? t("settings.ai.enabled", locale)
    : t("settings.ai.disabled", locale);
}
