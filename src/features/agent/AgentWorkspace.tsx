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
import { askAiAboutProject } from "../../services/aiService";
import { getProject } from "../../services/projects";
import {
  searchProject,
  type SearchHit,
} from "../../services/search";
import type { AiSource } from "../../types/aiAsk";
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
import { AgentProjectPicker } from "./AgentProjectPicker";
import { AgentSearchHits } from "./AgentSearchHits";
import {
  AGENT_SEARCH_DEBOUNCE_MS,
  agentRequestScopesEqual,
  canInvokeProjectScopedAgentApis,
  clearGlobalTranscript,
  createInitialGlobalTranscript,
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
   * Global Transcript (C2-B2): survives agentBoundProjectId changes.
   * Cleared on Restore success via restoreGeneration (C2-B4-B1).
   */
  const [globalTranscript, setGlobalTranscript] = useState(
    createInitialGlobalTranscript,
  );
  void globalTranscript;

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
  }

  useEffect(() => {
    const previousBound = previousBoundRef.current;
    previousBoundRef.current = projectId;

    if (
      previousBound !== undefined &&
      shouldResetProjectResultsOnBoundChange(previousBound, projectId)
    ) {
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

    setGlobalTranscript((prev) => clearGlobalTranscript(prev));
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

  function submitAsk() {
    const trimmed = query.trim();
    const boundId = projectIdRef.current;
    if (!canInvokeProjectScopedAgentApis(boundId)) {
      return;
    }
    if (
      !canSubmitAskAi(trimmed, askLoading) ||
      !canStartSourceNavigation({
        askLoading: false,
        navigatingSourceId,
      })
    ) {
      return;
    }

    const requestScope = projectRequestScope(boundId);
    const requestId = ++askRequestIdRef.current;
    setAskLoading(true);
    setAskError(null);
    setNavigationErrorKind(null);
    setAnswer("");
    setSources([]);
    setHasAsked(true);

    void (async () => {
      try {
        const result = await askAiAboutProject({
          projectId: boundId,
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
    submitAsk();
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      submitAsk();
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

  const submitEnabled =
    projectBound &&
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
            className="agent-workspace__project-trigger"
            aria-expanded={pickerOpen}
            aria-haspopup="dialog"
            onClick={() => setPickerOpen((open) => !open)}
          >
            {projectLabel}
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
        {!projectBound ? (
          <p className="status">{t("agent.workspace.hintUnbound")}</p>
        ) : !query.trim() && !hasAsked ? (
          <p className="status">{t("agent.workspace.hint")}</p>
        ) : null}
        {projectBound ? (
          <>
            <AgentSearchHits
              query={query}
              loading={searchLoading}
              error={searchError}
              hasSearched={hasSearched}
              results={results}
              formatError={formatSearchError}
              onSelect={onSelectSearchHit}
            />
            <AgentAskTranscript
              loading={askLoading}
              error={askError}
              hasAsked={hasAsked}
              answer={answer}
              sources={sources}
              navigatingSourceId={navigatingSourceId}
              navigationErrorKind={navigationErrorKind}
              sourcesInteractive={sourcesInteractive}
              formatError={formatAskAiError}
              onOpenSource={(source) => void handleOpenSource(source)}
            />
          </>
        ) : null}
      </div>

      <form className="agent-workspace__footer" onSubmit={handleSubmit}>
        <label className="agent-workspace__input-label">
          <span className="visually-hidden">{t("askAi.aria.question")}</span>
          <textarea
            ref={inputRef}
            rows={3}
            value={query}
            disabled={
              !projectBound || askLoading || navigatingSourceId !== null
            }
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
            {askLoading ? t("askAi.asking") : t("askAi.ask")}
          </button>
        </div>
      </form>
    </aside>
  );
});
