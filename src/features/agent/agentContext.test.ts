import { describe, expect, it } from "vitest";
import {
  applyRouteWorkspaceProjectId,
  bindAgentProjectId,
  clearAfterProjectDeleted,
  clearAfterProjectNotFound,
  clearAfterRestoreSuccess,
  clearAgentBoundProjectContext,
  type AgentProjectContextState,
} from "./agentContext";
import {
  applyBoundProjectIdChange,
  createInitialGlobalTranscript,
  shouldApplyRestoreGenerationChange,
} from "./agentWorkspaceLogic";
import { deletedProjectIdToNotify } from "./projectDeletedNotify";

const empty: AgentProjectContextState = {
  routeWorkspaceProjectId: null,
  agentBoundProjectId: null,
};

describe("applyRouteWorkspaceProjectId (C2-B1)", () => {
  it("entering project A sets route=A and bound=A", () => {
    expect(applyRouteWorkspaceProjectId(empty, "A")).toEqual({
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    });
  });

  it("leaving workspace clears route but keeps bound A", () => {
    const inA: AgentProjectContextState = {
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    };
    expect(applyRouteWorkspaceProjectId(inA, null)).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: "A",
    });
  });

  it("Writing A → Knowledge A with intermediate route=null keeps bound A", () => {
    let state = applyRouteWorkspaceProjectId(empty, "A");
    state = applyRouteWorkspaceProjectId(state, null); // Writing unmount
    expect(state).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: "A",
    });
    state = applyRouteWorkspaceProjectId(state, "A"); // Knowledge open
    expect(state).toEqual({
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    });
  });

  it("A → B updates route and bound to B", () => {
    const inA: AgentProjectContextState = {
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    };
    expect(applyRouteWorkspaceProjectId(inA, "B")).toEqual({
      routeWorkspaceProjectId: "B",
      agentBoundProjectId: "B",
    });
  });

  it("A → Home/Settings (route null) keeps bound A", () => {
    const inA: AgentProjectContextState = {
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    };
    expect(applyRouteWorkspaceProjectId(inA, null)).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: "A",
    });
  });

  it("initial unbound + route null leaves bound null", () => {
    expect(applyRouteWorkspaceProjectId(empty, null)).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: null,
    });
  });

  it("null → A syncs route and bound to A", () => {
    expect(applyRouteWorkspaceProjectId(empty, "A")).toEqual({
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    });
  });

  it("A → B syncs route and bound to B", () => {
    const inA: AgentProjectContextState = {
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    };
    expect(applyRouteWorkspaceProjectId(inA, "B")).toEqual({
      routeWorkspaceProjectId: "B",
      agentBoundProjectId: "B",
    });
  });

  it("A → null keeps bound A", () => {
    const inA: AgentProjectContextState = {
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    };
    expect(applyRouteWorkspaceProjectId(inA, null)).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: "A",
    });
  });

  it("identical route re-report does not change bound", () => {
    const inA: AgentProjectContextState = {
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    };
    expect(applyRouteWorkspaceProjectId(inA, "A")).toEqual({
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    });
  });

  it("after clear binding, re-reporting route A does not restore bound", () => {
    let state: AgentProjectContextState = {
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    };
    state = clearAgentBoundProjectContext(state);
    expect(state).toEqual({
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: null,
    });
    state = applyRouteWorkspaceProjectId(state, "A");
    expect(state).toEqual({
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: null,
    });
  });

  it("after clear binding, navigating A → B syncs bound to B", () => {
    let state: AgentProjectContextState = {
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: null,
    };
    state = applyRouteWorkspaceProjectId(state, "B");
    expect(state).toEqual({
      routeWorkspaceProjectId: "B",
      agentBoundProjectId: "B",
    });
  });

  it("clearAgentBoundProjectContext clears bound only", () => {
    expect(
      clearAgentBoundProjectContext({
        routeWorkspaceProjectId: "A",
        agentBoundProjectId: "A",
      }),
    ).toEqual({
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: null,
    });
  });

  it("bindAgentProjectId sets bound without changing route", () => {
    expect(
      bindAgentProjectId(
        { routeWorkspaceProjectId: "A", agentBoundProjectId: null },
        "B",
      ),
    ).toEqual({
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "B",
    });
  });
});

describe("clearAfterRestoreSuccess (C2-B4-B1)", () => {
  it("Restore success clears route and bound to null", () => {
    const inA: AgentProjectContextState = {
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    };
    expect(clearAfterRestoreSuccess(inA)).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: null,
    });
  });

  it("Restore success is valid when bound was already null", () => {
    const routeOnly: AgentProjectContextState = {
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: null,
    };
    expect(clearAfterRestoreSuccess(routeOnly)).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: null,
    });
    expect(clearAfterRestoreSuccess(empty)).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: null,
    });
  });

  it("ordinary route null does not clear bound (unlike Restore)", () => {
    const inA: AgentProjectContextState = {
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    };
    expect(applyRouteWorkspaceProjectId(inA, null)).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: "A",
    });
    expect(clearAfterRestoreSuccess(inA).agentBoundProjectId).toBeNull();
  });

  it("Restore clear is not overwritten by later ordinary route-null report", () => {
    let state = clearAfterRestoreSuccess({
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    });
    expect(state).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: null,
    });
    // Page unmount / leave list after Restore must not reintroduce binding.
    state = applyRouteWorkspaceProjectId(state, null);
    expect(state).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: null,
    });
  });
});

describe("clearAfterProjectDeleted (C2-B4-B2)", () => {
  it("bound=A, delete A → bound=null", () => {
    expect(
      clearAfterProjectDeleted(
        { routeWorkspaceProjectId: null, agentBoundProjectId: "A" },
        "A",
      ),
    ).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: null,
    });
  });

  it("bound=A, delete B → bound=A unchanged", () => {
    const state: AgentProjectContextState = {
      routeWorkspaceProjectId: null,
      agentBoundProjectId: "A",
    };
    expect(clearAfterProjectDeleted(state, "B")).toBe(state);
    expect(clearAfterProjectDeleted(state, "B")).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: "A",
    });
  });

  it("route=A, bound=A, delete A → route=null, bound=null", () => {
    expect(
      clearAfterProjectDeleted(
        { routeWorkspaceProjectId: "A", agentBoundProjectId: "A" },
        "A",
      ),
    ).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: null,
    });
  });

  it("route=null, bound=A, delete A → route=null, bound=null", () => {
    expect(
      clearAfterProjectDeleted(
        { routeWorkspaceProjectId: null, agentBoundProjectId: "A" },
        "A",
      ),
    ).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: null,
    });
  });

  it("route=B, bound=A, delete A → route=B, bound=null", () => {
    expect(
      clearAfterProjectDeleted(
        { routeWorkspaceProjectId: "B", agentBoundProjectId: "A" },
        "A",
      ),
    ).toEqual({
      routeWorkspaceProjectId: "B",
      agentBoundProjectId: null,
    });
  });

  it("bound=null, delete any project → state unchanged", () => {
    const state: AgentProjectContextState = {
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: null,
    };
    expect(clearAfterProjectDeleted(state, "A")).toBe(state);
    expect(clearAfterProjectDeleted(empty, "X")).toBe(empty);
  });

  it("delete clear is not undone by later ordinary route-null report", () => {
    let state = clearAfterProjectDeleted(
      { routeWorkspaceProjectId: "A", agentBoundProjectId: "A" },
      "A",
    );
    state = applyRouteWorkspaceProjectId(state, null);
    expect(state).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: null,
    });
  });

  it("project delete does not clear Global Transcript (B2 bound A→null keeps it)", () => {
    const global = createInitialGlobalTranscript();
    const afterDelete = clearAfterProjectDeleted(
      { routeWorkspaceProjectId: null, agentBoundProjectId: "A" },
      "A",
    );
    expect(afterDelete.agentBoundProjectId).toBeNull();

    const buckets = applyBoundProjectIdChange({
      previousBoundProjectId: "A",
      nextBoundProjectId: afterDelete.agentBoundProjectId,
      globalTranscript: global,
      projectResults: {
        query: "x",
        hasSearched: true,
        hasAsked: false,
        searchLoading: false,
        askLoading: false,
      },
    });
    expect(buckets.didResetProjectResults).toBe(true);
    expect(buckets.globalTranscript).toBe(global);
    expect(buckets.globalTranscript.clearEpoch).toBe(0);
  });
});

describe("clearAfterProjectNotFound (C2-B4-B3)", () => {
  it("bound=A NOT_FOUND A → bound=null", () => {
    expect(
      clearAfterProjectNotFound(
        { routeWorkspaceProjectId: null, agentBoundProjectId: "A" },
        "A",
      ),
    ).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: null,
    });
  });

  it("bound=A NOT_FOUND B → bound unchanged", () => {
    const state: AgentProjectContextState = {
      routeWorkspaceProjectId: null,
      agentBoundProjectId: "A",
    };
    expect(clearAfterProjectNotFound(state, "B")).toBe(state);
  });

  it("bound=null NOT_FOUND any → unchanged", () => {
    expect(clearAfterProjectNotFound(empty, "A")).toBe(empty);
  });

  it("stale NOT_FOUND for A after switch to B does not clear B", () => {
    let state: AgentProjectContextState = {
      routeWorkspaceProjectId: "B",
      agentBoundProjectId: "B",
    };
    state = clearAfterProjectNotFound(state, "A");
    expect(state).toEqual({
      routeWorkspaceProjectId: "B",
      agentBoundProjectId: "B",
    });
  });

  it("route=A bound=A NOT_FOUND A → route=null bound=null", () => {
    expect(
      clearAfterProjectNotFound(
        { routeWorkspaceProjectId: "A", agentBoundProjectId: "A" },
        "A",
      ),
    ).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: null,
    });
  });

  it("route=B bound=A NOT_FOUND A → route=B bound=null", () => {
    expect(
      clearAfterProjectNotFound(
        { routeWorkspaceProjectId: "B", agentBoundProjectId: "A" },
        "A",
      ),
    ).toEqual({
      routeWorkspaceProjectId: "B",
      agentBoundProjectId: null,
    });
  });

  it("duplicate NOT_FOUND notify is idempotent", () => {
    let state = clearAfterProjectNotFound(
      { routeWorkspaceProjectId: "A", agentBoundProjectId: "A" },
      "A",
    );
    const again = clearAfterProjectNotFound(state, "A");
    expect(again).toBe(state);
    expect(again).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: null,
    });
  });
});

describe("archive retains Agent binding (C2-B4-B4)", () => {
  it("archiving bound project A does not clear agentBoundProjectId", () => {
    expect(deletedProjectIdToNotify("archive", "A")).toBeNull();
    const state: AgentProjectContextState = {
      routeWorkspaceProjectId: null,
      agentBoundProjectId: "A",
    };
    // Archive never calls clearAfterProjectDeleted / clearAfterProjectNotFound.
    expect(state.agentBoundProjectId).toBe("A");
  });

  it("archiving open project clears route via list leave but keeps bound", () => {
    let state = applyRouteWorkspaceProjectId(empty, "A");
    // After archive of open project: setView(list) → route null report.
    state = applyRouteWorkspaceProjectId(state, null);
    expect(state).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: "A",
    });
  });

  it("archiving other project B leaves bound A and route untouched", () => {
    const state: AgentProjectContextState = {
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    };
    expect(deletedProjectIdToNotify("archive", "B")).toBeNull();
    expect(clearAfterProjectDeleted(state, "B")).toEqual(state);
    expect(state.agentBoundProjectId).toBe("A");
  });

  it("archive does not reset Project Results or Global Transcript", () => {
    const global = createInitialGlobalTranscript();
    const results = {
      query: "keep-me",
      hasSearched: true,
      hasAsked: true,
      searchLoading: false,
      askLoading: false,
    };
    // Bound stays A after archive leave → no Project Results reset.
    const applied = applyBoundProjectIdChange({
      previousBoundProjectId: "A",
      nextBoundProjectId: "A",
      globalTranscript: global,
      projectResults: results,
    });
    expect(applied.didResetProjectResults).toBe(false);
    expect(applied.projectResults.query).toBe("keep-me");
    expect(applied.globalTranscript.clearEpoch).toBe(0);
    // Archive must not bump Restore generation.
    expect(shouldApplyRestoreGenerationChange(0, 0)).toBe(false);
  });
});
