import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { useT } from "../../i18n";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Icon } from "../../components/Icon";
import {
  agentAppendAskTurn,
  agentCancelTask,
  agentClearPersistedSession,
  agentConfirmProposal,
  agentLoadPersistedSession,
  agentNotifyBindCleared,
  agentNotifyRestoreSucceeded,
  agentRejectProposal,
  agentStartTask,
} from "../../services/agentRuntime";
import type {
  AgentJournalEntry,
  AgentProposalView,
  AgentTaskSnapshot,
} from "../../types/agent";
import { AgentProposalCard } from "./AgentProposalCard";
import { askAiAboutProject } from "../../services/aiService";
import { listAiProviderConfigs } from "../../services/aiProviders";
import { getProject } from "../../services/projects";
import {
  searchProject,
  type SearchHit,
} from "../../services/search";
import type { AiSource, AiSourceType } from "../../types/aiAsk";
import { AppError } from "../../services/errors";
import { formatSearchError } from "../search/searchError";
import {
  canStartSourceNavigation,
  canSubmitAskAi,
  formatAskAiError,
  navigateAskAiSource,
  sourceNavigationKey,
  type AskAiNavErrorKind,
} from "../ai/projectAskAi";
import { AgentAskTranscript } from "./AgentAskTranscript";
import { AgentGlobalTranscript } from "./AgentGlobalTranscript";
import { AgentProjectPicker } from "./AgentProjectPicker";
import { AgentSearchHits } from "./AgentSearchHits";
import {
  AGENT_SEARCH_DEBOUNCE_MS,
  agentRequestScopesEqual,
  canInvokeProjectScopedAgentApis,
  projectRequestScope,
  resolveCurrentAgentRequestScope,
  shouldApplyAgentResult,
  shouldApplyRestoreGenerationChange,
  shouldResetProjectResultsOnBoundChange,
  type AgentRequestScope,
} from "./agentWorkspaceLogic";
import { notifyAppAfterProjectNotFound } from "./projectNotFoundNotify";

export type AgentWorkspaceHandle = {
  focusInput: () => void;
};

type AgentWorkspaceProps = {
  /**
   * Agent bound project context (`agentBoundProjectId`), not the Main route
   * workspace id. May remain set after leaving Writing/Knowledge.
   */
  projectId: string | null;
  /**
   * App-owned Restore success counter. AgentWorkspace listens without remounting;
   * not persisted. Increment only after Restore succeeds.
   */
  restoreGeneration?: number;
  /** App clears binding only for explicit NOT_FOUND of the current bound id. */
  onProjectNotFound?: (failedProjectId: string) => void;
  /** C3: App binds project and opens Writing workspace (leave-guard inside App). */
  onBindProject?: (projectId: string) => boolean | Promise<boolean>;
  /** C3: App clears Agent binding only. */
  onClearBinding?: () => void;
  onOpenChapter: (projectId: string, chapterId: string) => Promise<boolean>;
  onOpenKnowledgeEntry: (
    projectId: string,
    entryId: string,
  ) => Promise<boolean>;
  onSelectSearchHit: (hit: SearchHit) => void;
};

export const AgentWorkspace = forwardRef<
  AgentWorkspaceHandle,
  AgentWorkspaceProps
>(function AgentWorkspace(
  {
    projectId,
    restoreGeneration = 0,
    onProjectNotFound,
    onBindProject,
    onClearBinding,
    onOpenChapter,
    onOpenKnowledgeEntry,
    onSelectSearchHit,
  },
  ref,
) {
  const t = useT();
  const projectBound = canInvokeProjectScopedAgentApis(projectId);
  const [pickerOpen, setPickerOpen] = useState(false);

  /**
   * Global Transcript: survives agentBoundProjectId changes.
   * Cleared on Restore / explicit clear chat.
   */
  const [transcriptEntries, setTranscriptEntries] = useState<
    AgentJournalEntry[]
  >([]);
  const [projectNameById, setProjectNameById] = useState<
    Record<string, string>
  >({});

  // —— Project Results (cleared only when binding identity changes) ——
  const [projectName, setProjectName] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchHit[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<unknown | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState<AiSource[]>([]);
  const [askLoading, setAskLoading] = useState(false);
  const [askError, setAskError] = useState<unknown | null>(null);
  const [hasAsked, setHasAsked] = useState(false);
  const [navigatingSourceId, setNavigatingSourceId] = useState<string | null>(
    null,
  );
  const [navigationErrorKind, setNavigationErrorKind] =
    useState<AskAiNavErrorKind | null>(null);
  const [toolsSupported, setToolsSupported] = useState(false);
  const [journalSummary, setJournalSummary] = useState<string | null>(null);
  const [pendingProposal, setPendingProposal] =
    useState<AgentProposalView | null>(null);
  const [proposalBusy, setProposalBusy] = useState(false);
  const [proposalError, setProposalError] = useState<string | null>(null);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);

  const searchRequestIdRef = useRef(0);
  const askRequestIdRef = useRef(0);
  const metaRequestIdRef = useRef(0);
  const projectIdRef = useRef(projectId);
  const previousBoundRef = useRef<string | null | undefined>(undefined);
  const previousRestoreGenerationRef = useRef(restoreGeneration);
  const onProjectNotFoundRef = useRef(onProjectNotFound);
  onProjectNotFoundRef.current = onProjectNotFound;
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  projectIdRef.current = projectId;

  useImperativeHandle(ref, () => ({
    focusInput() {
      inputRef.current?.focus();
    },
  }));

  function currentScope(): ReturnType<typeof resolveCurrentAgentRequestScope> {
    return resolveCurrentAgentRequestScope(projectIdRef.current);
  }

  function clearDebounce() {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }

  function invalidateSearch() {
    searchRequestIdRef.current += 1;
    clearDebounce();
  }

  /** Clear Project Results only — never Global Transcript. Invalidates in-flight gens. */
  function resetProjectResults() {
    invalidateSearch();
    askRequestIdRef.current += 1;
    metaRequestIdRef.current += 1;
    setProjectName(null);
    setQuery("");
    setResults([]);
    setSearchError(null);
    setSearchLoading(false);
    setHasSearched(false);
    setAnswer("");
    setSources([]);
    setAskError(null);
    setAskLoading(false);
    setHasAsked(false);
    setNavigatingSourceId(null);
    setNavigationErrorKind(null);
    setJournalSummary(null);
    setPendingProposal(null);
    setProposalBusy(false);
    setProposalError(null);
    // transcriptEntries intentionally retained across bind changes.
  }

  function clearTranscriptLocal() {
    setTranscriptEntries([]);
    setJournalSummary(null);
    setAnswer("");
    setSources([]);
    setAskError(null);
    setHasAsked(false);
    setPendingProposal(null);
  }

  useEffect(() => {
    void (async () => {
      try {
        const configs = await listAiProviderConfigs();
        const enabled = configs.find((c) => c.enabled);
        setToolsSupported(Boolean(enabled?.supports_tools));
      } catch {
        setToolsSupported(false);
      }
    })();
  }, [restoreGeneration]);

  useEffect(() => {
    void (async () => {
      try {
        const session = await agentLoadPersistedSession();
        if (session?.journal?.length) {
          setTranscriptEntries(session.journal);
        }
      } catch {
        // Hydration is best-effort; empty transcript is fine.
      }
    })();
  }, []);

  useEffect(() => {
    const previousBound = previousBoundRef.current;
    previousBoundRef.current = projectId;

    if (
      previousBound !== undefined &&
      shouldResetProjectResultsOnBoundChange(previousBound, projectId)
    ) {
      void agentCancelTask();
      void agentNotifyBindCleared();
      resetProjectResults();
    }

    if (!canInvokeProjectScopedAgentApis(projectId)) {
      return;
    }

    const requestScope = projectRequestScope(projectId);
    const requestId = ++metaRequestIdRef.current;

    void (async () => {
      try {
        const project = await getProject(projectId);
        if (
          !shouldApplyAgentResult({
            requestId,
            currentRequestId: metaRequestIdRef.current,
            requestScope,
            currentScope: currentScope(),
          })
        ) {
          return;
        }
        setProjectName(project.name);
        setProjectNameById((prev) => ({
          ...prev,
          [projectId]: project.name,
        }));
      } catch (error) {
        if (
          !shouldApplyAgentResult({
            requestId,
            currentRequestId: metaRequestIdRef.current,
            requestScope,
            currentScope: currentScope(),
          })
        ) {
          return;
        }
        // Only NOT_FOUND notifies App; other errors keep binding.
        notifyAppAfterProjectNotFound({
          error,
          projectId,
          onProjectNotFound: onProjectNotFoundRef.current,
        });
        setProjectName(null);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bound projectId gate only
  }, [projectId]);

  /**
   * Restore success notification (C2-B4-B1).
   * Runs even when bound was already null — Global Transcript + in-flight gens
   * must clear without relying solely on projectId A→null.
   * Does not remount AgentWorkspace (no key change).
   */
  useEffect(() => {
    const previousGeneration = previousRestoreGenerationRef.current;
    previousRestoreGenerationRef.current = restoreGeneration;
    if (
      !shouldApplyRestoreGenerationChange(previousGeneration, restoreGeneration)
    ) {
      return;
    }

    clearTranscriptLocal();
    void agentNotifyRestoreSucceeded();
    // Bound A→null also resets Project Results via the projectId effect; when
    // bound was already null that path is a no-op, so clear UI + gens here too.
    resetProjectResults();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restoreGeneration gate only
  }, [restoreGeneration]);

  useEffect(() => {
    return () => {
      searchRequestIdRef.current += 1;
      askRequestIdRef.current += 1;
      metaRequestIdRef.current += 1;
      clearDebounce();
    };
  }, []);

  function runSearch(rawQuery: string, requestScope: AgentRequestScope) {
    clearDebounce();
    const trimmed = rawQuery.trim();
    if (!trimmed || requestScope.kind !== "project") {
      invalidateSearch();
      setResults([]);
      setSearchError(null);
      setSearchLoading(false);
      setHasSearched(false);
      return;
    }

    const live = currentScope();
    if (!live || !agentRequestScopesEqual(requestScope, live)) {
      invalidateSearch();
      setResults([]);
      setSearchError(null);
      setSearchLoading(false);
      setHasSearched(false);
      return;
    }

    const requestId = ++searchRequestIdRef.current;
    const searchProjectId = requestScope.projectId;
    setSearchLoading(true);
    setSearchError(null);
    setHasSearched(true);

    void (async () => {
      try {
        const hits = await searchProject({
          projectId: searchProjectId,
          query: trimmed,
        });
        if (
          !shouldApplyAgentResult({
            requestId,
            currentRequestId: searchRequestIdRef.current,
            requestScope,
            currentScope: currentScope(),
          })
        ) {
          return;
        }
        setResults(hits);
        setSearchLoading(false);
      } catch (err) {
        if (
          !shouldApplyAgentResult({
            requestId,
            currentRequestId: searchRequestIdRef.current,
            requestScope,
            currentScope: currentScope(),
          })
        ) {
          return;
        }
        setResults([]);
        setSearchError(err);
        setSearchLoading(false);
      }
    })();
  }

  function scheduleSearch(rawQuery: string) {
    clearDebounce();
    const boundAtSchedule = projectIdRef.current;
    if (!canInvokeProjectScopedAgentApis(boundAtSchedule)) {
      return;
    }
    const capturedScope = projectRequestScope(boundAtSchedule);
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      const live = currentScope();
      // Bound changed before debounce fired — do not start Search with A's scope.
      if (!live || !agentRequestScopesEqual(capturedScope, live)) {
        return;
      }
      runSearch(rawQuery, capturedScope);
    }, AGENT_SEARCH_DEBOUNCE_MS);
  }

  function handleQueryChange(value: string) {
    setQuery(value);
    if (!canInvokeProjectScopedAgentApis(projectIdRef.current)) {
      invalidateSearch();
      setResults([]);
      setSearchError(null);
      setSearchLoading(false);
      setHasSearched(false);
      return;
    }
    if (!value.trim()) {
      invalidateSearch();
      setResults([]);
      setSearchError(null);
      setSearchLoading(false);
      setHasSearched(false);
      return;
    }
    scheduleSearch(value);
  }

  function mapAgentSources(
    sources: { kind: string; id: string; title: string }[],
  ): AiSource[] {
    const out: AiSource[] = [];
    for (const source of sources) {
      if (source.kind !== "chapter" && source.kind !== "knowledge_entry") {
        continue;
      }
      out.push({
        source_type: source.kind as AiSourceType,
        source_id: source.id,
        title: source.title,
      });
    }
    return out;
  }

  function applyAgentSnapshot(snap: AgentTaskSnapshot) {
    setTranscriptEntries(snap.journal);
    const toolCount = snap.journal.filter(
      (e) => e.kind === "tool_result" || e.kind === "tool_error",
    ).length;
    setJournalSummary(
      toolCount > 0
        ? t("agent.workspace.journalTools", { count: String(toolCount) })
        : null,
    );
    setPendingProposal(snap.pending_proposal ?? null);
    if (snap.status === "succeeded") {
      setAnswer(snap.answer ?? "");
      setSources(mapAgentSources(snap.sources));
      setAskError(null);
    } else if (snap.status === "awaiting_confirmation") {
      setAskError(null);
    } else if (snap.status === "failed" || snap.status === "cancelled") {
      setAnswer(snap.answer ?? "");
      setSources(mapAgentSources(snap.sources));
      setAskError(
        new AppError(
          snap.error_code ?? "AGENT_FAILED",
          snap.error_message ?? "Agent task failed",
        ),
      );
    }
    setAskLoading(false);
  }

  async function handleClearTranscript() {
    setClearBusy(true);
    try {
      await agentClearPersistedSession();
      clearTranscriptLocal();
      setClearConfirmOpen(false);
    } catch {
      // Keep dialog open; user can retry or cancel.
    } finally {
      setClearBusy(false);
    }
  }

  function proposalStillCurrent(requestId: number): boolean {
    return shouldApplyAgentResult({
      requestId,
      currentRequestId: askRequestIdRef.current,
      requestScope: resolveCurrentAgentRequestScope(projectIdRef.current),
      currentScope: currentScope(),
    });
  }

  async function handleConfirmProposal(strong: boolean) {
    const proposal = pendingProposal;
    if (!proposal) {
      return;
    }
    setProposalBusy(true);
    setProposalError(null);
    try {
      const snap = await agentConfirmProposal({
        proposalId: proposal.proposal_id,
        strong,
      });
      if (!proposalStillCurrent(snap.request_id)) {
        return;
      }
      applyAgentSnapshot(snap);
    } catch (err) {
      setProposalError(
        err instanceof Error ? err.message : t("agent.proposal.failed"),
      );
    } finally {
      setProposalBusy(false);
    }
  }

  async function handleRejectProposal() {
    const proposal = pendingProposal;
    if (!proposal) {
      return;
    }
    setProposalBusy(true);
    setProposalError(null);
    try {
      const snap = await agentRejectProposal({
        proposalId: proposal.proposal_id,
      });
      if (!proposalStillCurrent(snap.request_id)) {
        return;
      }
      applyAgentSnapshot(snap);
    } catch (err) {
      setProposalError(
        err instanceof Error ? err.message : t("agent.proposal.failed"),
      );
    } finally {
      setProposalBusy(false);
    }
  }

  function submitAgentOrAsk() {
    const trimmed = query.trim();
    const boundId = projectIdRef.current;
    if (
      !canSubmitAskAi(trimmed, askLoading) ||
      !canStartSourceNavigation({
        askLoading: false,
        navigatingSourceId,
      })
    ) {
      return;
    }

    // Unbound + no tools: do not call Ask; show clear guidance.
    if (!canInvokeProjectScopedAgentApis(boundId) && !toolsSupported) {
      setHasAsked(true);
      setAskError(
        new AppError(
          "AGENT_TOOLS_UNSUPPORTED",
          t("agent.workspace.toolsUnsupportedUnbound"),
        ),
      );
      setAnswer("");
      setSources([]);
      setJournalSummary(null);
      return;
    }

    const requestId = ++askRequestIdRef.current;
    const requestScope = resolveCurrentAgentRequestScope(boundId);

    setAskLoading(true);
    setAskError(null);
    setNavigationErrorKind(null);
    setAnswer("");
    setSources([]);
    setJournalSummary(null);
    setHasAsked(true);

    void (async () => {
      try {
        if (toolsSupported) {
          const snap = await agentStartTask({
            requestId,
            boundProjectId: boundId,
            userMessage: trimmed,
          });
          if (
            !shouldApplyAgentResult({
              requestId,
              currentRequestId: askRequestIdRef.current,
              requestScope,
              currentScope: currentScope(),
            })
          ) {
            return;
          }
          applyAgentSnapshot(snap);
          return;
        }

        // Tools unsupported + bound → Phase 5 Ask.
        const result = await askAiAboutProject({
          projectId: boundId as string,
          question: trimmed,
        });
        if (
          !shouldApplyAgentResult({
            requestId,
            currentRequestId: askRequestIdRef.current,
            requestScope,
            currentScope: currentScope(),
          })
        ) {
          return;
        }
        setAnswer(result.answer);
        setSources(result.sources);
        try {
          const session = await agentAppendAskTurn({
            userText: trimmed,
            answerText: result.answer,
            boundProjectId: boundId,
          });
          setTranscriptEntries(session.journal);
        } catch {
          setTranscriptEntries((prev) => [
            ...prev,
            {
              kind: "user_message",
              text: trimmed,
              bound_project_id: boundId,
            },
            {
              kind: "final_answer",
              text: result.answer,
              bound_project_id: boundId,
            },
          ]);
        }
        setAskLoading(false);
      } catch (err) {
        if (
          !shouldApplyAgentResult({
            requestId,
            currentRequestId: askRequestIdRef.current,
            requestScope,
            currentScope: currentScope(),
          })
        ) {
          return;
        }
        setAnswer("");
        setSources([]);
        setAskError(err);
        setAskLoading(false);
      }
    })();
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submitAgentOrAsk();
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      submitAgentOrAsk();
    }
  }

  async function handleOpenSource(source: AiSource) {
    const boundId = projectIdRef.current;
    if (!canInvokeProjectScopedAgentApis(boundId)) {
      return;
    }
    const key = sourceNavigationKey(source);
    if (
      !canStartSourceNavigation({
        askLoading,
        navigatingSourceId,
      })
    ) {
      return;
    }
    setNavigationErrorKind(null);
    setNavigatingSourceId(key);
    try {
      const result = await navigateAskAiSource({
        source,
        projectId: boundId,
        onOpenChapter,
        onOpenKnowledgeEntry,
      });
      if (!result.ok) {
        setNavigationErrorKind(result.errorKind);
      }
    } finally {
      setNavigatingSourceId(null);
    }
  }

  const canSubmitUnboundTools = !projectBound && toolsSupported;
  const submitEnabled =
    pendingProposal === null &&
    (projectBound || canSubmitUnboundTools) &&
    canSubmitAskAi(query, askLoading) &&
    canStartSourceNavigation({
      askLoading: false,
      navigatingSourceId,
    });
  const sourcesInteractive =
    projectBound &&
    canStartSourceNavigation({
      askLoading,
      navigatingSourceId,
    });

  const projectLabel = !projectBound
    ? t("agent.workspace.noProject")
    : (projectName ?? t("agent.workspace.projectLoading"));

  return (
    <aside
      className="agent-workspace"
      aria-label={t("agent.workspace.aria")}
    >
      <header className="agent-workspace__header">
        <div className="agent-workspace__header-text">
          <h2 className="agent-workspace__title">{t("agent.workspace.title")}</h2>
          <button
            type="button"
            className={
              pickerOpen
                ? "agent-workspace__scope agent-workspace__scope--open"
                : "agent-workspace__scope"
            }
            aria-expanded={pickerOpen}
            aria-haspopup="dialog"
            onClick={() => setPickerOpen((open) => !open)}
          >
            <span className="agent-workspace__scope-label">{projectLabel}</span>
            <Icon
              name={pickerOpen ? "arrowUp" : "chevronDown"}
              size={12}
              aria-hidden
            />
          </button>
        </div>
        <div className="agent-workspace__header-actions">
          {projectBound ? (
            <button
              type="button"
              className="agent-workspace__text-action"
              disabled={askLoading || clearBusy}
              onClick={() => {
                setPickerOpen(false);
                onClearBinding?.();
              }}
            >
              {t("agent.workspace.returnToGlobal")}
            </button>
          ) : null}
          <button
            type="button"
            className="agent-workspace__text-action"
            disabled={transcriptEntries.length === 0 || askLoading || clearBusy}
            onClick={() => setClearConfirmOpen(true)}
          >
            {t("agent.workspace.clearTranscript")}
          </button>
        </div>
      </header>

      {pickerOpen ? (
        <AgentProjectPicker
          boundProjectId={projectId}
          onSelectProject={async (id) => {
            if (!onBindProject) {
              return false;
            }
            return onBindProject(id);
          }}
          onClearBinding={() => {
            onClearBinding?.();
          }}
          onClose={() => setPickerOpen(false)}
        />
      ) : null}

      <div className="agent-workspace__body" aria-live="polite">
        {projectBound && !query.trim() && transcriptEntries.length === 0 ? (
          <p className="status">{t("agent.workspace.hint")}</p>
        ) : null}
        <AgentGlobalTranscript
          entries={transcriptEntries}
          projectNames={projectNameById}
        />
        {journalSummary ? (
          <p className="status status--ok">{journalSummary}</p>
        ) : null}
        {pendingProposal ? (
          <AgentProposalCard
            proposal={pendingProposal}
            busy={proposalBusy}
            error={proposalError}
            onConfirm={(strong) => void handleConfirmProposal(strong)}
            onReject={() => void handleRejectProposal()}
          />
        ) : null}
        {projectBound ? (
          <AgentSearchHits
            query={query}
            loading={searchLoading}
            error={searchError}
            hasSearched={hasSearched}
            results={results}
            formatError={formatSearchError}
            onSelect={onSelectSearchHit}
          />
        ) : null}
        {askLoading || askError != null || (hasAsked && sources.length > 0) ? (
          <AgentAskTranscript
            loading={askLoading}
            error={askError}
            hasAsked={hasAsked && !askLoading && askError == null}
            answer={
              // Prefer Global Transcript for the answer body; keep sources here.
              sources.length > 0 ? answer : ""
            }
            sources={sources}
            navigatingSourceId={navigatingSourceId}
            navigationErrorKind={navigationErrorKind}
            sourcesInteractive={sourcesInteractive}
            formatError={formatAskAiError}
            onOpenSource={(source) => void handleOpenSource(source)}
          />
        ) : null}
      </div>

      {clearConfirmOpen ? (
        <ConfirmDialog
          title={t("agent.workspace.clearTranscriptTitle")}
          message={t("agent.workspace.clearTranscriptMessage")}
          confirmLabel={t("agent.workspace.clearTranscript")}
          busy={clearBusy}
          danger
          onCancel={() => setClearConfirmOpen(false)}
          onConfirm={() => void handleClearTranscript()}
        />
      ) : null}

      <form className="agent-workspace__footer" onSubmit={handleSubmit}>
        <label className="agent-workspace__input-label">
          <span className="visually-hidden">{t("askAi.aria.question")}</span>
          <textarea
            ref={inputRef}
            rows={3}
            value={query}
            disabled={askLoading || navigatingSourceId !== null}
            onChange={(event) => handleQueryChange(event.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder={
              projectBound
                ? t("agent.workspace.placeholder")
                : t("agent.workspace.placeholderUnbound")
            }
            aria-label={t("askAi.aria.question")}
          />
        </label>
        <div className="agent-workspace__footer-actions">
          <button
            type="submit"
            className="button--primary"
            disabled={!submitEnabled}
          >
            {askLoading
              ? t("agent.workspace.submitting")
              : t("agent.workspace.submit")}
          </button>
        </div>
      </form>
    </aside>
  );
});
