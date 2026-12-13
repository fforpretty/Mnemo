import type { AiSourceType } from "../../types/aiAsk";
import { getLocale, t, type Locale } from "../../i18n";
import {
  projectRequestScope,
  resolveCurrentAgentRequestScope,
  shouldApplyAgentResult,
} from "../agent/agentWorkspaceLogic";
import { formatAskAiNavigationError } from "./askAiError";

export { formatAskAiError } from "./askAiError";

/**
 * True when Writing/Knowledge has an open workspace project.
 * C1+: Global Agent panel is always mounted; use
 * `canInvokeProjectScopedAgentApis` for Search/Ask invoke gates.
 */
export function isProjectWorkspaceActionAvailable(
  activePage: string,
  workspaceProjectId: string | null,
): boolean {
  return (
    workspaceProjectId !== null &&
    (activePage === "writing" || activePage === "knowledge")
  );
}

export function canSubmitAskAi(question: string, loading: boolean): boolean {
  return !loading && question.trim().length > 0;
}

/** Apply a late Ask response only when requestId + project scope still match. */
export function shouldApplyAskAiResult(input: {
  requestId: number;
  currentRequestId: number;
  requestProjectId: string | null;
  currentProjectId: string | null;
}): boolean {
  if (input.requestProjectId === null) {
    return false;
  }
  return shouldApplyAgentResult({
    requestId: input.requestId,
    currentRequestId: input.currentRequestId,
    requestScope: projectRequestScope(input.requestProjectId),
    currentScope: resolveCurrentAgentRequestScope(input.currentProjectId),
  });
}

export function sourceTypeLabel(
  sourceType: AiSourceType,
  locale: Locale = getLocale(),
): string {
  switch (sourceType) {
    case "chapter":
      return t("askAi.sources.kind.chapter", locale);
    case "knowledge_entry":
      return t("askAi.sources.kind.knowledge", locale);
    default: {
      const _exhaustive: never = sourceType;
      return _exhaustive;
    }
  }
}

/** Exclusive Header tool dialogs — opening one closes the other. */
export type HeaderToolDialog = "search" | "askAi";

export function exclusiveHeaderDialogState(open: HeaderToolDialog): {
  searchOpen: boolean;
  askAiOpen: boolean;
} {
  return {
    searchOpen: open === "search",
    askAiOpen: open === "askAi",
  };
}

export type AskAiSourceNavigation =
  | { kind: "chapter"; sourceId: string }
  | { kind: "knowledge_entry"; sourceId: string }
  | { kind: "unknown"; sourceId: string; sourceType: string };

export function resolveAskAiSourceNavigation(source: {
  source_type: string;
  source_id: string;
}): AskAiSourceNavigation {
  if (source.source_type === "chapter") {
    return { kind: "chapter", sourceId: source.source_id };
  }
  if (source.source_type === "knowledge_entry") {
    return { kind: "knowledge_entry", sourceId: source.source_id };
  }
  return {
    kind: "unknown",
    sourceId: source.source_id,
    sourceType: source.source_type,
  };
}

export function canStartSourceNavigation(input: {
  askLoading: boolean;
  navigatingSourceId: string | null;
}): boolean {
  return !input.askLoading && input.navigatingSourceId === null;
}

export function sourceNavigationKey(source: {
  source_type: string;
  source_id: string;
}): string {
  return `${source.source_type}:${source.source_id}`;
}

/**
 * Opens a source via App-provided openers.
 * Opener contract (verified in App.tsx): `Promise<boolean>` —
 * `false` means blocked (busy / leave-guard cancel) or failed to start navigation.
 */
export type AskAiNavErrorKind =
  | "unknownSource"
  | "chapter"
  | "knowledge_entry";

export function formatAskAiNavErrorKind(
  kind: AskAiNavErrorKind,
  locale: Locale = getLocale(),
): string {
  if (kind === "unknownSource") {
    return t("errors.askAi.nav.unknownSource", locale);
  }
  return formatAskAiNavigationError(kind, locale);
}

export async function navigateAskAiSource(input: {
  source: { source_type: string; source_id: string };
  projectId: string;
  onOpenChapter: (projectId: string, chapterId: string) => Promise<boolean>;
  onOpenKnowledgeEntry: (projectId: string, entryId: string) => Promise<boolean>;
}): Promise<{ ok: true; errorKind: null } | { ok: false; errorKind: AskAiNavErrorKind }> {
  const resolved = resolveAskAiSourceNavigation(input.source);
  if (resolved.kind === "unknown") {
    return {
      ok: false,
      errorKind: "unknownSource",
    };
  }

  if (resolved.kind === "chapter") {
    const ok = await input.onOpenChapter(input.projectId, resolved.sourceId);
    return ok
      ? { ok: true, errorKind: null }
      : { ok: false, errorKind: "chapter" };
  }

  const ok = await input.onOpenKnowledgeEntry(
    input.projectId,
    resolved.sourceId,
  );
  return ok
    ? { ok: true, errorKind: null }
    : { ok: false, errorKind: "knowledge_entry" };
}
