/**
 * Pure rules for App-owned route workspace vs Agent bound project (C2-B1).
 * Pages report route facts only; they never write agentBoundProjectId directly.
 */

export type AgentProjectContextState = {
  routeWorkspaceProjectId: string | null;
  agentBoundProjectId: string | null;
};

/**
 * Apply a route workspace report from Writing/Knowledge (or cleanup).
 *
 * - Null: clear route only; retain Agent binding (leave list / unmount / Home).
 * - Non-null and different from current route: update route and sync binding.
 * - Non-null same as current route: keep binding (do not restore a cleared bind).
 */
export function applyRouteWorkspaceProjectId(
  state: AgentProjectContextState,
  nextRouteId: string | null,
): AgentProjectContextState {
  if (nextRouteId === null) {
    return {
      routeWorkspaceProjectId: null,
      agentBoundProjectId: state.agentBoundProjectId,
    };
  }
  if (nextRouteId === state.routeWorkspaceProjectId) {
    return {
      routeWorkspaceProjectId: nextRouteId,
      agentBoundProjectId: state.agentBoundProjectId,
    };
  }
  return {
    routeWorkspaceProjectId: nextRouteId,
    agentBoundProjectId: nextRouteId,
  };
}

/**
 * Clear Agent binding only; route fact is unchanged.
 * App-owned — pages must not call this.
 */
export function clearAgentBoundProjectContext(
  state: AgentProjectContextState,
): AgentProjectContextState {
  return {
    routeWorkspaceProjectId: state.routeWorkspaceProjectId,
    agentBoundProjectId: null,
  };
}

/**
 * Set Agent binding without changing route (C3 picker / App bind entry).
 * Route is updated later when Writing reports the opened workspace.
 */
export function bindAgentProjectId(
  state: AgentProjectContextState,
  projectId: string,
): AgentProjectContextState {
  return {
    routeWorkspaceProjectId: state.routeWorkspaceProjectId,
    agentBoundProjectId: projectId,
  };
}

/**
 * Restore success: database may have been replaced — clear route and binding.
 * Ordinary route-null reports must not use this path.
 */
export function clearAfterRestoreSuccess(
  _state: AgentProjectContextState,
): AgentProjectContextState {
  return {
    routeWorkspaceProjectId: null,
    agentBoundProjectId: null,
  };
}

/**
 * Clear binding when `projectId` matches current bound; clear route only if it
 * points at the same id. No-op when bound is null or differs (stale-safe).
 */
function clearBoundMatchingProjectId(
  state: AgentProjectContextState,
  projectId: string,
): AgentProjectContextState {
  if (state.agentBoundProjectId !== projectId) {
    return state;
  }
  return {
    routeWorkspaceProjectId:
      state.routeWorkspaceProjectId === projectId
        ? null
        : state.routeWorkspaceProjectId,
    agentBoundProjectId: null,
  };
}

/**
 * Project delete success: clear Agent binding only when the deleted id matches.
 * Archive must not use this path. App-owned — pages must not write binding.
 */
export function clearAfterProjectDeleted(
  state: AgentProjectContextState,
  deletedProjectId: string,
): AgentProjectContextState {
  return clearBoundMatchingProjectId(state, deletedProjectId);
}

/**
 * Explicit NOT_FOUND for a project: clear binding only when it still matches.
 * Other error codes must not call this. Idempotent / stale-safe via id match.
 */
export function clearAfterProjectNotFound(
  state: AgentProjectContextState,
  failedProjectId: string,
): AgentProjectContextState {
  return clearBoundMatchingProjectId(state, failedProjectId);
}
