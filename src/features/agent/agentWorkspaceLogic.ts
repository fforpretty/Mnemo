/** Pure helpers for Agent Workspace search / ask / bound-project lifecycle. */

export const AGENT_SEARCH_DEBOUNCE_MS = 300;

/**
 * Project-scoped Search / Ask require a non-null bound project id.
 * Unbound Global Agent must not call `search_project` or `ask_ai_about_project`.
 */
export function canInvokeProjectScopedAgentApis(
  projectId: string | null,
): projectId is string {
  return typeof projectId === "string" && projectId.length > 0;
}

/**
 * Captured identity for an in-flight Agent async operation (C2-B3 / 7-E).
 * Unbound Agent tool tasks use `global`; Search / Ask stay project-scoped.
 */
export type AgentRequestScope =
  | { kind: "global" }
  | { kind: "project"; projectId: string };

export function projectRequestScope(projectId: string): AgentRequestScope {
  return { kind: "project", projectId };
}

/** Derive the live scope from agentBoundProjectId. */
export function resolveCurrentAgentRequestScope(
  boundProjectId: string | null,
): AgentRequestScope {
  if (!canInvokeProjectScopedAgentApis(boundProjectId)) {
    return { kind: "global" };
  }
  return projectRequestScope(boundProjectId);
}

export function agentRequestScopesEqual(
  a: AgentRequestScope,
  b: AgentRequestScope,
): boolean {
  if (a.kind !== b.kind) {
    return false;
  }
  if (a.kind === "global" && b.kind === "global") {
    return true;
  }
  return (
    a.kind === "project" &&
    b.kind === "project" &&
    a.projectId === b.projectId
  );
}

/**
 * Unified stale-result gate: requestId + scope kind + projectId (when project).
 * `currentScope === null` is an explicit hard abandon (tests / emergency).
 * Unbound live scope is `{ kind: "global" }` so GlobalMetadata Agent tasks can apply.
 */
export function shouldApplyAgentResult(input: {
  requestId: number;
  currentRequestId: number;
  requestScope: AgentRequestScope;
  currentScope: AgentRequestScope | null;
}): boolean {
  if (input.requestId !== input.currentRequestId) {
    return false;
  }
  if (input.currentScope === null) {
    return false;
  }
  return agentRequestScopesEqual(input.requestScope, input.currentScope);
}

/** @deprecated Prefer shouldApplyAgentResult with AgentRequestScope. */
export function shouldApplySearchResult(input: {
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

/**
 * Minimal Global Transcript boundary (C2-B2).
 * Not LLM chat / multi-turn persistence — only state that must survive
 * agentBoundProjectId changes. Cleared on Restore success (C2-B4-B1).
 */
export type AgentGlobalTranscriptState = {
  retainedMarker: string;
  /** Increments on explicit global clear (e.g. Restore success). */
  clearEpoch: number;
};

export function createInitialGlobalTranscript(): AgentGlobalTranscriptState {
  return { retainedMarker: "opalus.agent.global", clearEpoch: 0 };
}

/** Reset temporary Global Transcript; Project Results are handled separately. */
export function clearGlobalTranscript(
  state: AgentGlobalTranscriptState,
): AgentGlobalTranscriptState {
  return {
    retainedMarker: "opalus.agent.global",
    clearEpoch: state.clearEpoch + 1,
  };
}

/**
 * Restore success bucket transition: clear Global Transcript temp state and
 * empty Project Results. Request-generation bumps live in AgentWorkspace.
 */
export function applyRestoreSuccessToAgentBuckets(input: {
  globalTranscript: AgentGlobalTranscriptState;
  projectResults: AgentProjectResultsSnapshot;
}): {
  globalTranscript: AgentGlobalTranscriptState;
  projectResults: AgentProjectResultsSnapshot;
} {
  return {
    globalTranscript: clearGlobalTranscript(input.globalTranscript),
    projectResults: createEmptyProjectResultsSnapshot(),
  };
}

/**
 * Whether AgentWorkspace should react to a restoreGeneration prop change.
 * Initial mount (prev === next) must not clear; only real increments do.
 */
export function shouldApplyRestoreGenerationChange(
  previousGeneration: number,
  nextGeneration: number,
): boolean {
  return nextGeneration !== previousGeneration;
}

/** Project Results fields that clear when the Agent binding changes. */
export type AgentProjectResultsSnapshot = {
  query: string;
  hasSearched: boolean;
  hasAsked: boolean;
  searchLoading: boolean;
  askLoading: boolean;
};

export function createEmptyProjectResultsSnapshot(): AgentProjectResultsSnapshot {
  return {
    query: "",
    hasSearched: false,
    hasAsked: false,
    searchLoading: false,
    askLoading: false,
  };
}

/**
 * Project Results reset when and only when agentBoundProjectId changes.
 * Route-only changes (bound unchanged) must not reset.
 */
export function shouldResetProjectResultsOnBoundChange(
  previousBoundProjectId: string | null,
  nextBoundProjectId: string | null,
): boolean {
  return previousBoundProjectId !== nextBoundProjectId;
}

/**
 * Apply a bound-project identity change to Agent ephemeral buckets.
 * Global Transcript is never cleared here.
 */
export function applyBoundProjectIdChange(input: {
  previousBoundProjectId: string | null;
  nextBoundProjectId: string | null;
  globalTranscript: AgentGlobalTranscriptState;
  projectResults: AgentProjectResultsSnapshot;
}): {
  didResetProjectResults: boolean;
  globalTranscript: AgentGlobalTranscriptState;
  projectResults: AgentProjectResultsSnapshot;
} {
  if (
    !shouldResetProjectResultsOnBoundChange(
      input.previousBoundProjectId,
      input.nextBoundProjectId,
    )
  ) {
    return {
      didResetProjectResults: false,
      globalTranscript: input.globalTranscript,
      projectResults: input.projectResults,
    };
  }
  return {
    didResetProjectResults: true,
    globalTranscript: input.globalTranscript,
    projectResults: createEmptyProjectResultsSnapshot(),
  };
}

/** @deprecated Use createEmptyProjectResultsSnapshot / applyBoundProjectIdChange */
export function clearEphemeralOnProjectChange(): AgentProjectResultsSnapshot {
  return createEmptyProjectResultsSnapshot();
}
