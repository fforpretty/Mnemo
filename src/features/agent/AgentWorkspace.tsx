import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Icon } from "../../components/Icon";
import { useT } from "../../i18n";
import { listAiProviderConfigs } from "../../services/aiProviders";
import { AppError } from "../../services/errors";
import {
  agentCancelTask,
  agentConfirmProposal,
  agentCreateSession,
  agentDeleteSession,
  agentEnsureSession,
  agentGetSession,
  agentListSessions,
  agentNotifyRestoreSucceeded,
  agentRejectProposal,
  agentStartTask,
} from "../../services/agentRuntime";
import {
  importDiscard,
  importParsePath,
  importParseText,
  type StagedImportView,
} from "../../services/importText";
import type {
  AgentJournalEntry,
  AgentProposalView,
  AgentSessionSummary,
  AgentTaskSnapshot,
} from "../../types/agent";
import { canSubmitAskAi } from "../ai/projectAskAi";
import { notifyAgentDataChanged } from "./agentDataChanged";
import { AgentGlobalTranscript } from "./AgentGlobalTranscript";
import { AgentProposalCard } from "./AgentProposalCard";
import { AgentSessionList } from "./AgentSessionList";

const AGENT_PASTE_ATTACH_MIN_CHARS = 500;
const ACTIVE_SESSION_KEY = "opalus.agent.activeSessionId";

export type AgentWorkspaceHandle = {
  focusInput: () => void;
};

type AgentWorkspaceProps = {
  /** App-owned: bumps after Restore success. */
  restoreGeneration?: number;
  onOpenChapter: (projectId: string, chapterId: string) => Promise<boolean>;
  onOpenKnowledgeEntry: (
    projectId: string,
    entryId: string,
  ) => Promise<boolean>;
};

export const AgentWorkspace = forwardRef<
  AgentWorkspaceHandle,
  AgentWorkspaceProps
>(function AgentWorkspace(
  { restoreGeneration = 0, onOpenChapter: _onOpenChapter, onOpenKnowledgeEntry: _onOpenKnowledgeEntry },
  ref,
) {
  const t = useT();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const askRequestIdRef = useRef(0);
  const activeSessionIdRef = useRef<string | null>(null);

  const [sessions, setSessions] = useState<AgentSessionSummary[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [sessionBusy, setSessionBusy] = useState(false);
  const [transcriptEntries, setTranscriptEntries] = useState<
    AgentJournalEntry[]
  >([]);
  const [query, setQuery] = useState("");
  const [askLoading, setAskLoading] = useState(false);
  const [askError, setAskError] = useState<unknown | null>(null);
  const [toolsSupported, setToolsSupported] = useState(false);
  const [pendingProposal, setPendingProposal] =
    useState<AgentProposalView | null>(null);
  const [proposalBusy, setProposalBusy] = useState(false);
  const [proposalError, setProposalError] = useState<string | null>(null);
  const [stagedImport, setStagedImport] = useState<StagedImportView | null>(
    null,
  );
  const [importAttachBusy, setImportAttachBusy] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);

  activeSessionIdRef.current = activeSessionId;

  useImperativeHandle(ref, () => ({
    focusInput: () => inputRef.current?.focus(),
  }));

  useEffect(() => {
    void (async () => {
      try {
        const configs = await listAiProviderConfigs();
        setToolsSupported(configs.some((c) => c.enabled && c.supports_tools));
      } catch {
        setToolsSupported(false);
      }
    })();
  }, []);

  async function refreshSessions(preferId?: string | null) {
    let list = await agentListSessions();
    if (list.length === 0) {
      const ensured = await agentEnsureSession();
      list = await agentListSessions();
      const id = preferId && list.some((s) => s.id === preferId) ? preferId : ensured.id;
      setSessions(list);
      await selectSession(id);
      return;
    }
    setSessions(list);
    const stored =
      preferId ??
      (typeof localStorage !== "undefined"
        ? localStorage.getItem(ACTIVE_SESSION_KEY)
        : null);
    const next =
      (stored && list.some((s) => s.id === stored) ? stored : null) ??
      list[0]?.id ??
      null;
    if (next) {
      await selectSession(next);
    }
  }

  async function selectSession(sessionId: string) {
    setSessionBusy(true);
    try {
      const session = await agentGetSession(sessionId);
      setActiveSessionId(sessionId);
      try {
        localStorage.setItem(ACTIVE_SESSION_KEY, sessionId);
      } catch {
        // ignore
      }
      setTranscriptEntries(session?.journal ?? []);
      setPendingProposal(null);
      setProposalError(null);
      setAskError(null);
      setQuery("");
    } finally {
      setSessionBusy(false);
    }
  }

  useEffect(() => {
    void refreshSessions().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount hydrate once
  }, []);

  useEffect(() => {
    if (restoreGeneration <= 0) {
      return;
    }
    void (async () => {
      try {
        await agentNotifyRestoreSucceeded();
        setStagedImport(null);
        setPendingProposal(null);
        setAskError(null);
        setQuery("");
        try {
          localStorage.removeItem(ACTIVE_SESSION_KEY);
        } catch {
          // ignore
        }
        await refreshSessions(null);
      } catch {
        // ignore
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restoreGeneration]);

  function applyAgentSnapshot(snap: AgentTaskSnapshot) {
    if (
      snap.session_id &&
      activeSessionIdRef.current &&
      snap.session_id !== activeSessionIdRef.current
    ) {
      // Background session finished; refresh list titles only.
      void agentListSessions()
        .then(setSessions)
        .catch(() => undefined);
      return;
    }
    setTranscriptEntries(snap.journal);
    setPendingProposal(snap.pending_proposal ?? null);
    if (snap.status === "succeeded") {
      setAskError(null);
      setAskLoading(false);
    } else if (snap.status === "awaiting_confirmation") {
      setAskError(null);
      setAskLoading(false);
    } else if (snap.status === "failed" || snap.status === "cancelled") {
      setAskError(
        new AppError(
          snap.error_code ?? "AGENT_FAILED",
          snap.error_message ?? "Agent task failed",
        ),
      );
      setAskLoading(false);
    } else if (snap.status === "running") {
      setAskLoading(true);
    }
    void agentListSessions()
      .then(setSessions)
      .catch(() => undefined);
  }

  function handleInputPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    if (askLoading || importAttachBusy) {
      return;
    }
    const pasted = event.clipboardData.getData("text/plain");
    if (pasted.length < AGENT_PASTE_ATTACH_MIN_CHARS) {
      return;
    }
    event.preventDefault();
    void (async () => {
      setImportAttachBusy(true);
      try {
        if (stagedImport) {
          void importDiscard(stagedImport.id).catch(() => undefined);
        }
        const view = await importParseText({
          text: pasted,
          sourceLabel: t("writing.import.pastedLabel"),
          formatHint: "txt",
        });
        setStagedImport(view);
      } catch {
        setAskError(
          new AppError("VALIDATION", t("writing.import.parseFailed")),
        );
      } finally {
        setImportAttachBusy(false);
      }
    })();
  }

  function submitAgentOrAsk() {
    const trimmed = query.trim();
    const sessionId = activeSessionIdRef.current;
    if (!sessionId || !canSubmitAskAi(trimmed, askLoading)) {
      return;
    }
    if (!toolsSupported) {
      setAskError(
        new AppError(
          "AGENT_TOOLS_UNSUPPORTED",
          t("agent.workspace.toolsUnsupportedUnbound"),
        ),
      );
      setQuery("");
      return;
    }

    const requestId = ++askRequestIdRef.current;
    const userMessage = stagedImport
      ? `${trimmed}\n\n[${t("agent.import.stagedHint", {
          label: stagedImport.source_label,
          id: stagedImport.id,
          chars: String(stagedImport.char_count),
        })}]`
      : trimmed;

    setAskLoading(true);
    setAskError(null);
    setQuery("");

    void (async () => {
      try {
        const snap = await agentStartTask({
          requestId,
          sessionId,
          userMessage,
        });
        if (askRequestIdRef.current !== requestId) {
          return;
        }
        applyAgentSnapshot(snap);
      } catch (err) {
        if (askRequestIdRef.current !== requestId) {
          return;
        }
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
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) {
      return;
    }
    event.preventDefault();
    submitAgentOrAsk();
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
      applyAgentSnapshot(snap);
      notifyAgentDataChanged({
        toolId: proposal.tool_id,
        projectId: proposal.project_id,
      });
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
      applyAgentSnapshot(snap);
    } catch (err) {
      setProposalError(
        err instanceof Error ? err.message : t("agent.proposal.failed"),
      );
    } finally {
      setProposalBusy(false);
    }
  }

  async function handleCreateSession() {
    setSessionBusy(true);
    try {
      const created = await agentCreateSession();
      const list = await agentListSessions();
      setSessions(list);
      await selectSession(created.id);
    } finally {
      setSessionBusy(false);
    }
  }

  async function handleDeleteSession(sessionId: string) {
    setSessionBusy(true);
    try {
      if (sessionId === activeSessionId) {
        void agentCancelTask({ sessionId }).catch(() => undefined);
      }
      await agentDeleteSession(sessionId);
      await refreshSessions(
        activeSessionId === sessionId ? null : activeSessionId,
      );
    } finally {
      setSessionBusy(false);
    }
  }

  async function handleClearTranscript() {
    if (!activeSessionId) {
      return;
    }
    setClearBusy(true);
    try {
      void agentCancelTask({ sessionId: activeSessionId }).catch(() => undefined);
      // Backend `agent_delete_session` already ensures one blank session when
      // the last chat is removed; creating another here would leave two.
      const hadOthers = sessions.some((session) => session.id !== activeSessionId);
      await agentDeleteSession(activeSessionId);
      if (hadOthers) {
        const created = await agentCreateSession();
        await refreshSessions(created.id);
      } else {
        await refreshSessions(null);
      }
      setClearConfirmOpen(false);
    } finally {
      setClearBusy(false);
    }
  }

  const submitEnabled =
    pendingProposal === null &&
    toolsSupported &&
    canSubmitAskAi(query, askLoading);

  return (
    <aside className="agent-workspace" aria-label={t("agent.workspace.aria")}>
      <header className="agent-workspace__header">
        <div className="agent-workspace__header-text">
          <h2 className="agent-workspace__title">{t("agent.workspace.title")}</h2>
        </div>
        <div className="agent-workspace__header-actions">
          <button
            type="button"
            className="agent-workspace__text-action"
            disabled={
              transcriptEntries.length === 0 || askLoading || clearBusy
            }
            onClick={() => setClearConfirmOpen(true)}
          >
            {t("agent.workspace.clearTranscript")}
          </button>
        </div>
      </header>

      <AgentSessionList
        sessions={sessions}
        activeSessionId={activeSessionId}
        busy={sessionBusy || askLoading}
        onSelect={(id) => void selectSession(id)}
        onCreate={() => void handleCreateSession()}
        onDelete={(id) => void handleDeleteSession(id)}
      />

      <div className="agent-workspace__main">
        <div className="agent-workspace__body" aria-live="polite">
          <AgentGlobalTranscript entries={transcriptEntries} />
          {askError != null ? (
            <p className="status status--error">
              {askError instanceof Error
                ? askError.message
                : t("errors.generic")}
            </p>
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
              disabled={askLoading || !activeSessionId}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleInputKeyDown}
              onPaste={handleInputPaste}
              placeholder={t("agent.workspace.placeholderUnbound")}
              aria-label={t("askAi.aria.question")}
            />
          </label>
          {stagedImport ? (
            <div className="agent-import-chip">
              <span>
                {t("agent.import.attached", {
                  label: stagedImport.source_label,
                  chars: String(stagedImport.char_count),
                })}
              </span>
              <button
                type="button"
                className="button--ghost button--sm"
                disabled={askLoading || importAttachBusy}
                onClick={() => {
                  const id = stagedImport.id;
                  setStagedImport(null);
                  void importDiscard(id).catch(() => undefined);
                }}
              >
                {t("agent.import.clear")}
              </button>
            </div>
          ) : null}
          <div className="agent-workspace__footer-actions">
            <div className="agent-workspace__footer-tools">
              <button
                type="button"
                className="agent-workspace__icon-btn"
                disabled={askLoading || importAttachBusy}
                title={t("agent.import.attachFile")}
                aria-label={t("agent.import.attachFile")}
                onClick={() => {
                  void (async () => {
                    setImportAttachBusy(true);
                    try {
                      const selected = await open({
                        multiple: false,
                        filters: [
                          {
                              name: t("writing.import.fileFilter"),
                              extensions: [
                                "txt",
                                "md",
                                "markdown",
                                "docx",
                                "pdf",
                              ],
                            },
                        ],
                      });
                      if (selected === null) {
                        return;
                      }
                      const path = Array.isArray(selected)
                        ? selected[0]
                        : selected;
                      if (!path) {
                        return;
                      }
                      if (stagedImport) {
                        void importDiscard(stagedImport.id).catch(
                          () => undefined,
                        );
                      }
                      const view = await importParsePath(path);
                      setStagedImport(view);
                    } catch {
                      setAskError(
                        new AppError(
                          "VALIDATION",
                          t("writing.import.parseFailed"),
                        ),
                      );
                    } finally {
                      setImportAttachBusy(false);
                    }
                  })();
                }}
              >
                <Icon name="paperclip" size={16} />
              </button>
            </div>
            {query.trim() || askLoading ? (
              <div className="agent-workspace__footer-send">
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
            ) : null}
          </div>
        </form>
      </div>
    </aside>
  );
});
