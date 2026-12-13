import { describe, expect, it } from "vitest";
import {
  applyRouteWorkspaceProjectId,
  clearAfterRestoreSuccess,
} from "./agentContext";
import {
  agentRequestScopesEqual,
  applyBoundProjectIdChange,
  applyRestoreSuccessToAgentBuckets,
  canInvokeProjectScopedAgentApis,
  clearEphemeralOnProjectChange,
  clearGlobalTranscript,
  createEmptyProjectResultsSnapshot,
  createInitialGlobalTranscript,
  projectRequestScope,
  resolveCurrentAgentRequestScope,
  shouldApplyAgentResult,
  shouldApplyRestoreGenerationChange,
  shouldApplySearchResult,
  shouldResetProjectResultsOnBoundChange,
} from "./agentWorkspaceLogic";
import { shouldApplyAskAiResult } from "../ai/projectAskAi";

const sampleResults = {
  query: "dragon",
  hasSearched: true,
  hasAsked: true,
  searchLoading: false,
  askLoading: false,
};

describe("agentWorkspaceLogic", () => {
  it("blocks project Search/Ask APIs when projectId is null or empty", () => {
    expect(canInvokeProjectScopedAgentApis(null)).toBe(false);
    expect(canInvokeProjectScopedAgentApis("")).toBe(false);
    expect(canInvokeProjectScopedAgentApis("project-1")).toBe(true);
  });

  it("rejects stale search results after project or request change", () => {
    expect(
      shouldApplySearchResult({
        requestId: 1,
        currentRequestId: 1,
        requestProjectId: "a",
        currentProjectId: "a",
      }),
    ).toBe(true);
    expect(
      shouldApplySearchResult({
        requestId: 1,
        currentRequestId: 2,
        requestProjectId: "a",
        currentProjectId: "a",
      }),
    ).toBe(false);
    expect(
      shouldApplySearchResult({
        requestId: 1,
        currentRequestId: 1,
        requestProjectId: "a",
        currentProjectId: "b",
      }),
    ).toBe(false);
  });

  it("never applies search/ask results when current or request project is null", () => {
    expect(
      shouldApplySearchResult({
        requestId: 1,
        currentRequestId: 1,
        requestProjectId: "old",
        currentProjectId: null,
      }),
    ).toBe(false);
    expect(
      shouldApplyAskAiResult({
        requestId: 1,
        currentRequestId: 1,
        requestProjectId: "old",
        currentProjectId: null,
      }),
    ).toBe(false);
  });

  it("keeps ask stale-result guard aligned with search", () => {
    expect(
      shouldApplyAskAiResult({
        requestId: 3,
        currentRequestId: 3,
        requestProjectId: "p",
        currentProjectId: "p",
      }),
    ).toBe(true);
  });

  it("clearEphemeralOnProjectChange returns empty project snapshot", () => {
    expect(clearEphemeralOnProjectChange()).toEqual(
      createEmptyProjectResultsSnapshot(),
    );
  });
});

describe("Project Results vs Global Transcript (C2-B2)", () => {
  it("does not reset Project Results when bound stays A while route A→null", () => {
    let ctx = applyRouteWorkspaceProjectId(
      { routeWorkspaceProjectId: null, agentBoundProjectId: null },
      "A",
    );
    const global = createInitialGlobalTranscript();
    const results = { ...sampleResults };

    ctx = applyRouteWorkspaceProjectId(ctx, null);
    expect(ctx.agentBoundProjectId).toBe("A");

    const applied = applyBoundProjectIdChange({
      previousBoundProjectId: "A",
      nextBoundProjectId: ctx.agentBoundProjectId,
      globalTranscript: global,
      projectResults: results,
    });
    expect(applied.didResetProjectResults).toBe(false);
    expect(applied.projectResults).toEqual(results);
    expect(applied.globalTranscript).toEqual(global);
  });

  it("does not reset Project Results when bound stays A while route null→A", () => {
    let ctx = applyRouteWorkspaceProjectId(
      { routeWorkspaceProjectId: null, agentBoundProjectId: "A" },
      null,
    );
    expect(ctx.agentBoundProjectId).toBe("A");
    ctx = applyRouteWorkspaceProjectId(ctx, "A");
    expect(ctx).toEqual({
      routeWorkspaceProjectId: "A",
      agentBoundProjectId: "A",
    });

    const global = createInitialGlobalTranscript();
    const results = { ...sampleResults };
    const applied = applyBoundProjectIdChange({
      previousBoundProjectId: "A",
      nextBoundProjectId: "A",
      globalTranscript: global,
      projectResults: results,
    });
    expect(applied.didResetProjectResults).toBe(false);
    expect(applied.projectResults.query).toBe("dragon");
  });

  it("clears Project Results when bound A→B and keeps Global Transcript", () => {
    const global = createInitialGlobalTranscript();
    const applied = applyBoundProjectIdChange({
      previousBoundProjectId: "A",
      nextBoundProjectId: "B",
      globalTranscript: global,
      projectResults: sampleResults,
    });
    expect(applied.didResetProjectResults).toBe(true);
    expect(applied.projectResults).toEqual(createEmptyProjectResultsSnapshot());
    expect(applied.globalTranscript).toBe(global);
    expect(applied.globalTranscript.retainedMarker).toBe("opalus.agent.global");
  });

  it("clears Project Results when bound A→null and keeps Global Transcript", () => {
    const global = createInitialGlobalTranscript();
    const applied = applyBoundProjectIdChange({
      previousBoundProjectId: "A",
      nextBoundProjectId: null,
      globalTranscript: global,
      projectResults: sampleResults,
    });
    expect(applied.didResetProjectResults).toBe(true);
    expect(applied.projectResults.query).toBe("");
    expect(applied.globalTranscript.retainedMarker).toBe(global.retainedMarker);
  });

  it("Writing A → Knowledge A route flicker does not clear Project Results", () => {
    let ctx = applyRouteWorkspaceProjectId(
      { routeWorkspaceProjectId: null, agentBoundProjectId: null },
      "A",
    );
    const global = createInitialGlobalTranscript();
    let results = { ...sampleResults };

    ctx = applyRouteWorkspaceProjectId(ctx, null);
    let applied = applyBoundProjectIdChange({
      previousBoundProjectId: "A",
      nextBoundProjectId: ctx.agentBoundProjectId,
      globalTranscript: global,
      projectResults: results,
    });
    expect(applied.didResetProjectResults).toBe(false);

    ctx = applyRouteWorkspaceProjectId(ctx, "A");
    applied = applyBoundProjectIdChange({
      previousBoundProjectId: "A",
      nextBoundProjectId: ctx.agentBoundProjectId,
      globalTranscript: applied.globalTranscript,
      projectResults: applied.projectResults,
    });
    expect(applied.didResetProjectResults).toBe(false);
    expect(applied.projectResults.query).toBe("dragon");
    expect(applied.globalTranscript).toEqual(global);
  });

  it("does not carry project input into another bound project", () => {
    expect(shouldResetProjectResultsOnBoundChange("A", "B")).toBe(true);
    const applied = applyBoundProjectIdChange({
      previousBoundProjectId: "A",
      nextBoundProjectId: "B",
      globalTranscript: createInitialGlobalTranscript(),
      projectResults: {
        query: "secret from A",
        hasSearched: true,
        hasAsked: true,
        searchLoading: true,
        askLoading: true,
      },
    });
    expect(applied.projectResults.query).toBe("");
    expect(applied.projectResults.hasSearched).toBe(false);
    expect(applied.projectResults.hasAsked).toBe(false);
    expect(applied.projectResults.searchLoading).toBe(false);
    expect(applied.projectResults.askLoading).toBe(false);
  });
});

describe("AgentRequestScope / shouldApplyAgentResult (C2-B3)", () => {
  const scopeA = projectRequestScope("A");
  const scopeB = projectRequestScope("B");

  it("allows apply when requestId and project scope match", () => {
    expect(
      shouldApplyAgentResult({
        requestId: 1,
        currentRequestId: 1,
        requestScope: scopeA,
        currentScope: scopeA,
      }),
    ).toBe(true);
  });

  it("rejects when requestId differs", () => {
    expect(
      shouldApplyAgentResult({
        requestId: 1,
        currentRequestId: 2,
        requestScope: scopeA,
        currentScope: scopeA,
      }),
    ).toBe(false);
  });

  it("rejects when projectId differs", () => {
    expect(
      shouldApplyAgentResult({
        requestId: 1,
        currentRequestId: 1,
        requestScope: scopeA,
        currentScope: scopeB,
      }),
    ).toBe(false);
  });

  it("rejects when kind differs", () => {
    expect(
      shouldApplyAgentResult({
        requestId: 1,
        currentRequestId: 1,
        requestScope: { kind: "global" },
        currentScope: scopeA,
      }),
    ).toBe(false);
    expect(
      shouldApplyAgentResult({
        requestId: 1,
        currentRequestId: 1,
        requestScope: scopeA,
        currentScope: { kind: "global" },
      }),
    ).toBe(false);
  });

  it("rejects when currentScope is null (hard abandon); unbound resolves to global", () => {
    expect(
      shouldApplyAgentResult({
        requestId: 1,
        currentRequestId: 1,
        requestScope: scopeA,
        currentScope: null,
      }),
    ).toBe(false);
    expect(resolveCurrentAgentRequestScope(null)).toEqual({ kind: "global" });
  });

  it("rejects A success after switch to B (bumped gen + new scope)", () => {
    const requestIdA = 4;
    const searchGenAfterSwitch = 5;
    expect(
      shouldApplyAgentResult({
        requestId: requestIdA,
        currentRequestId: searchGenAfterSwitch,
        requestScope: scopeA,
        currentScope: scopeB,
      }),
    ).toBe(false);
  });

  it("rejects A failure after switch to B", () => {
    expect(
      shouldApplyAgentResult({
        requestId: 7,
        currentRequestId: 8,
        requestScope: scopeA,
        currentScope: scopeB,
      }),
    ).toBe(false);
  });

  it("rejects A result after binding cleared", () => {
    expect(
      shouldApplyAgentResult({
        requestId: 2,
        currentRequestId: 3,
        requestScope: scopeA,
        currentScope: null,
      }),
    ).toBe(false);
  });

  it("A stale finally must not clear B loading (apply rejects → skip setLoading)", () => {
    let bSearchLoading = true;
    const aStaleOk = shouldApplyAgentResult({
      requestId: 1,
      currentRequestId: 2,
      requestScope: scopeA,
      currentScope: scopeB,
    });
    expect(aStaleOk).toBe(false);
    if (aStaleOk) {
      bSearchLoading = false;
    }
    expect(bSearchLoading).toBe(true);
  });

  it("debounce must not start Search with A scope after switch to B", () => {
    const capturedAtSchedule = projectRequestScope("A");
    const liveAfterSwitch = resolveCurrentAgentRequestScope("B");
    expect(liveAfterSwitch).not.toBeNull();
    expect(
      agentRequestScopesEqual(capturedAtSchedule, liveAfterSwitch!),
    ).toBe(false);
  });

  it("Search and Ask request generations are independent", () => {
    const searchGen = 10;
    const askGen = 3;
    expect(
      shouldApplyAgentResult({
        requestId: searchGen,
        currentRequestId: searchGen,
        requestScope: scopeA,
        currentScope: scopeA,
      }),
    ).toBe(true);
    expect(
      shouldApplyAgentResult({
        requestId: askGen,
        currentRequestId: askGen + 1,
        requestScope: scopeA,
        currentScope: scopeA,
      }),
    ).toBe(false);
    // Ask bump does not invalidate a matching Search token.
    expect(
      shouldApplyAgentResult({
        requestId: searchGen,
        currentRequestId: searchGen,
        requestScope: scopeA,
        currentScope: scopeA,
      }),
    ).toBe(true);
  });

  it("project name load for A must not apply after switch to B", () => {
    const metaRequestIdA = 1;
    const metaGenAfterSwitch = 2;
    expect(
      shouldApplyAgentResult({
        requestId: metaRequestIdA,
        currentRequestId: metaGenAfterSwitch,
        requestScope: scopeA,
        currentScope: scopeB,
      }),
    ).toBe(false);
  });
});

describe("Restore success invalidation (C2-B4-B1)", () => {
  const scopeA = projectRequestScope("A");

  it("restoreGeneration change clears Global Transcript temp state", () => {
    expect(shouldApplyRestoreGenerationChange(0, 0)).toBe(false);
    expect(shouldApplyRestoreGenerationChange(0, 1)).toBe(true);

    const before = createInitialGlobalTranscript();
    const after = clearGlobalTranscript(before);
    expect(after.clearEpoch).toBe(before.clearEpoch + 1);
    expect(after.retainedMarker).toBe("opalus.agent.global");
  });

  it("bound A → null clears Project Results (reuses B2)", () => {
    const applied = applyBoundProjectIdChange({
      previousBoundProjectId: "A",
      nextBoundProjectId: null,
      globalTranscript: createInitialGlobalTranscript(),
      projectResults: sampleResults,
    });
    expect(applied.didResetProjectResults).toBe(true);
    expect(applied.projectResults).toEqual(createEmptyProjectResultsSnapshot());
  });

  it("Restore clears Global Transcript and Project Results buckets", () => {
    const global = createInitialGlobalTranscript();
    const applied = applyRestoreSuccessToAgentBuckets({
      globalTranscript: global,
      projectResults: sampleResults,
    });
    expect(applied.globalTranscript.clearEpoch).toBe(global.clearEpoch + 1);
    expect(applied.projectResults).toEqual(createEmptyProjectResultsSnapshot());
  });

  it("Restore invalidates Search in-flight (gen bump + unbound scope)", () => {
    const searchGenAtStart = 4;
    const searchGenAfterRestore = 5;
    expect(
      shouldApplyAgentResult({
        requestId: searchGenAtStart,
        currentRequestId: searchGenAfterRestore,
        requestScope: scopeA,
        currentScope: null,
      }),
    ).toBe(false);
  });

  it("Restore invalidates Ask in-flight", () => {
    const askGenAtStart = 2;
    const askGenAfterRestore = 3;
    expect(
      shouldApplyAgentResult({
        requestId: askGenAtStart,
        currentRequestId: askGenAfterRestore,
        requestScope: scopeA,
        currentScope: null,
      }),
    ).toBe(false);
  });

  it("Restore invalidates metadata in-flight", () => {
    const metaGenAtStart = 1;
    const metaGenAfterRestore = 2;
    expect(
      shouldApplyAgentResult({
        requestId: metaGenAtStart,
        currentRequestId: metaGenAfterRestore,
        requestScope: scopeA,
        currentScope: null,
      }),
    ).toBe(false);
  });

  it("old request success / error / finally cannot mutate post-Restore state", () => {
    let searchLoading = false;
    let askLoading = false;
    let projectName: string | null = "Old";
    const searchGenAfterRestore = 9;
    const askGenAfterRestore = 4;
    const metaGenAfterRestore = 3;

    const searchOk = shouldApplyAgentResult({
      requestId: 8,
      currentRequestId: searchGenAfterRestore,
      requestScope: scopeA,
      currentScope: null,
    });
    const askErr = shouldApplyAgentResult({
      requestId: 3,
      currentRequestId: askGenAfterRestore,
      requestScope: scopeA,
      currentScope: null,
    });
    const metaFinally = shouldApplyAgentResult({
      requestId: 2,
      currentRequestId: metaGenAfterRestore,
      requestScope: scopeA,
      currentScope: null,
    });
    expect(searchOk).toBe(false);
    expect(askErr).toBe(false);
    expect(metaFinally).toBe(false);

    if (searchOk) {
      searchLoading = true;
    }
    if (askErr) {
      askLoading = false;
    }
    if (metaFinally) {
      projectName = null;
    }
    expect(searchLoading).toBe(false);
    expect(askLoading).toBe(false);
    expect(projectName).toBe("Old");
  });

  it("bound already null + Restore still clears Global Transcript", () => {
    const ctx = clearAfterRestoreSuccess({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: null,
    });
    expect(ctx).toEqual({
      routeWorkspaceProjectId: null,
      agentBoundProjectId: null,
    });

    // Bound unchanged → Project Results path is a no-op.
    const boundApplied = applyBoundProjectIdChange({
      previousBoundProjectId: null,
      nextBoundProjectId: null,
      globalTranscript: createInitialGlobalTranscript(),
      projectResults: createEmptyProjectResultsSnapshot(),
    });
    expect(boundApplied.didResetProjectResults).toBe(false);

    // Restore generation path still clears Global Transcript.
    expect(shouldApplyRestoreGenerationChange(2, 3)).toBe(true);
    const cleared = clearGlobalTranscript(boundApplied.globalTranscript);
    expect(cleared.clearEpoch).toBe(1);
  });

  it("Restore failure does not bump generation or clear buckets", () => {
    // Failure / cancel never increments restoreGeneration (App only bumps on success).
    expect(shouldApplyRestoreGenerationChange(1, 1)).toBe(false);

    const global = createInitialGlobalTranscript();
    const results = { ...sampleResults };
    // No applyRestoreSuccessToAgentBuckets on failure — state unchanged.
    expect(global.clearEpoch).toBe(0);
    expect(results.query).toBe("dragon");

    // Ordinary route-null after a cancelled restore must retain binding.
    const afterCancelRouteNull = applyRouteWorkspaceProjectId(
      { routeWorkspaceProjectId: "A", agentBoundProjectId: "A" },
      null,
    );
    expect(afterCancelRouteNull.agentBoundProjectId).toBe("A");
  });
});
