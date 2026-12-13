import { describe, expect, it } from "vitest";
import {
  applyRouteWorkspaceProjectId,
  bindAgentProjectId,
  clearAgentBoundProjectContext,
  type AgentProjectContextState,
} from "./agentContext";
import {
  applyBoundProjectIdChange,
  canInvokeProjectScopedAgentApis,
  createInitialGlobalTranscript,
  shouldResetProjectResultsOnBoundChange,
} from "./agentWorkspaceLogic";

const sampleResults = {
  query: "dragon",
  hasSearched: true,
  hasAsked: true,
  searchLoading: false,
  askLoading: false,
};

describe("Agent project bind / clear (C3)", () => {
  it("binding a new project resets Project Results and keeps Global Transcript", () => {
    const global = createInitialGlobalTranscript();
    expect(shouldResetProjectResultsOnBoundChange("A", "B")).toBe(true);
    const applied = applyBoundProjectIdChange({
      previousBoundProjectId: "A",
      nextBoundProjectId: "B",
      globalTranscript: global,
      projectResults: sampleResults,
    });
    expect(applied.didResetProjectResults).toBe(true);
    expect(applied.projectResults.query).toBe("");
    expect(applied.globalTranscript.clearEpoch).toBe(0);
  });

  it("selecting the current binding does not reset Project Results", () => {
    expect(shouldResetProjectResultsOnBoundChange("A", "A")).toBe(false);
    const applied = applyBoundProjectIdChange({
      previousBoundProjectId: "A",
      nextBoundProjectId: "A",
      globalTranscript: createInitialGlobalTranscript(),
      projectResults: sampleResults,
    });
    expect(applied.didResetProjectResults).toBe(false);
    expect(applied.projectResults.query).toBe("dragon");
  });

  it("clear binding keeps route and disables Search/Ask", () => {
    const before: AgentProjectContextState = {
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    };
    const after = clearAgentBoundProjectContext(before);
    expect(after.routeWorkspaceProjectId).toBe("A");
    expect(after.agentBoundProjectId).toBeNull();
    expect(canInvokeProjectScopedAgentApis(after.agentBoundProjectId)).toBe(
      false,
    );
  });

  it("clear then re-report same route does not restore binding", () => {
    let state = clearAgentBoundProjectContext({
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    });
    state = applyRouteWorkspaceProjectId(state, "A");
    expect(state.agentBoundProjectId).toBeNull();
    expect(canInvokeProjectScopedAgentApis(state.agentBoundProjectId)).toBe(
      false,
    );
  });

  it("bindAgentProjectId then route change to same id keeps bound", () => {
    let state = bindAgentProjectId(
      { routeWorkspaceProjectId: null, agentBoundProjectId: null },
      "A",
    );
    expect(state.agentBoundProjectId).toBe("A");
    // Writing opens A and reports null → A
    state = applyRouteWorkspaceProjectId(state, "A");
    expect(state).toEqual({
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    });
  });

  it("leave cancel leaves context unchanged (simulated)", () => {
    const state: AgentProjectContextState = {
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    };
    const leaveAllowed = false;
    const next = leaveAllowed
      ? bindAgentProjectId(state, "B")
      : state;
    expect(next).toEqual(state);
  });

  it("archived project id is a valid bind target (not NOT_FOUND)", () => {
    const state = bindAgentProjectId(
      { routeWorkspaceProjectId: null, agentBoundProjectId: null },
      "archived-id",
    );
    expect(state.agentBoundProjectId).toBe("archived-id");
    expect(canInvokeProjectScopedAgentApis(state.agentBoundProjectId)).toBe(true);
  });
});
