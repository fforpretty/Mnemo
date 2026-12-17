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
import { TextEditContextMenu } from "../../components/TextEditContextMenu";
import { useT } from "../../i18n";
import { getAgentAllowRelationshipWrites } from "../../preferences/agentRelationshipsStore";
import { listAiProviderConfigs } from "../../services/aiProviders";
import { AppError } from "../../services/errors";
import {
  agentCancelTask,
  agentConfirmProposal,
  agentCreateSession,
  agentDeleteSession,
  agentEnsureSession,
  agentGetSession,
  agentGetTaskSnapshot,
  agentKeepChanges,
  agentListSessions,
  agentListUndoable,
  agentNotifyRestoreSucceeded,
  agentRejectProposal,
  agentRewindSession,
  agentStartTask,
  agentUndoChange,
  agentUndoTaskChanges,
} from "../../services/agentRuntime";
import {
  importDiscard,
  importParsePath,
  importParseText,
  type StagedImportView,
} from "../../services/importText";
import type {
  AgentAppliedChange,
  AgentJournalEntry,
  AgentProposalView,
  AgentSessionSummary,
  AgentTaskSnapshot,
} from "../../types/agent";
import { canSubmitAskAi } from "../ai/projectAskAi";
import {
  clearAllChapterAttaches,
  clearChapterAttaches,
  getChapterAttaches,
  MAX_AGENT_CHAPTER_ATTACHES,
  removeChapterAttach,
  removeChapterAttachEverywhere,
  subscribeChapterAttaches,
  tryAttachChapter,
  type AgentChapterAttach,
} from "./agentChapterAttach";
import {
  clearAllTextAttaches,
  clearTextAttaches,
  formatTextAttachesForPrompt,
  getTextAttaches,
  MAX_AGENT_TEXT_ATTACHES,
  removeTextAttach,
  subscribeTextAttaches,
  tryAttachText,
  type AgentTextAttach,
} from "./agentTextAttach";
import { notifyAgentDataChanged } from "./agentDataChanged";
import { collectAgentUiNavIntents } from "./agentNavFromJournal";
import {
  displayUserJournalText,
  isMutatingToolId,
} from "./agentTranscriptDisplay";
import {
  detailFromAgentSnapshot,
  snapshotNeedsUiRefresh,
} from "./agentWriteNotify";
import { AgentGlobalTranscript } from "./AgentGlobalTranscript";
import { AgentSessionList } from "./AgentSessionList";

const AGENT_PASTE_ATTACH_MIN_CHARS = 500;
const ACTIVE_SESSION_KEY = "opalus.agent.activeSessionId";

export type AgentWorkspaceHandle = {
  focusInput: () => void;
  attachChapter: (chapter: AgentChapterAttach) => boolean;
  attachTextSelection: (input: {
    text: string;
    sourceLabel: string;
    projectId?: string;
    chapterId?: string;
  }) => boolean;
};

type AgentWorkspaceProps = {
  /** App-owned: bumps after Restore success. */
  restoreGeneration?: number;
  /** Currently open Writing chapter, if any. */
  currentWritingChapter?: AgentChapterAttach | null;
  onOpenWritingProject: (projectId: string) => Promise<boolean>;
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
  {
    restoreGeneration = 0,
    currentWritingChapter = null,
    onOpenWritingProject,
    onOpenChapter,
    onOpenKnowledgeEntry,
  },
  ref,
) {
  const t = useT();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const askRequestIdRef = useRef(0);
  const activeSessionIdRef = useRef<string | null>(null);
  const handledNavCallIdsRef = useRef<Set<string>>(new Set());
  const onOpenWritingProjectRef = useRef(onOpenWritingProject);
  const onOpenChapterRef = useRef(onOpenChapter);
  const onOpenKnowledgeEntryRef = useRef(onOpenKnowledgeEntry);
  onOpenWritingProjectRef.current = onOpenWritingProject;
  onOpenChapterRef.current = onOpenChapter;
  onOpenKnowledgeEntryRef.current = onOpenKnowledgeEntry;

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
  const [reviewChanges, setReviewChanges] = useState<AgentAppliedChange[]>([]);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [stagedImport, setStagedImport] = useState<StagedImportView | null>(
    null,
  );
  const [importAttachBusy, setImportAttachBusy] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const [chapterAttaches, setChapterAttaches] = useState<AgentChapterAttach[]>(
    [],
  );
  const [chapterAttachError, setChapterAttachError] = useState<string | null>(
    null,
  );
  const [textAttaches, setTextAttaches] = useState<AgentTextAttach[]>([]);
  const [textAttachError, setTextAttachError] = useState<string | null>(null);
  const [rewindNotice, setRewindNotice] = useState<string | null>(null);

  activeSessionIdRef.current = activeSessionId;

  function applyAttachResult(
    result: ReturnType<typeof tryAttachChapter>,
  ): boolean {
    setChapterAttaches(result.attaches);
    if (result.ok) {
      setChapterAttachError(null);
      return true;
    }
    if (result.reason === "max") {
      setChapterAttachError(
        t("agent.chapterAttach.max", {
          max: String(MAX_AGENT_CHAPTER_ATTACHES),
        }),
      );
    } else if (result.reason === "duplicate") {
      setChapterAttachError(t("agent.chapterAttach.duplicate"));
    }
    return false;
  }

  function applyTextAttachResult(
    result: ReturnType<typeof tryAttachText>,
  ): boolean {
    setTextAttaches(result.attaches);
    if (result.ok) {
      setTextAttachError(null);
      return true;
    }
    if (result.reason === "max") {
      setTextAttachError(
        t("agent.selection.max", { max: String(MAX_AGENT_TEXT_ATTACHES) }),
      );
    } else if (result.reason === "duplicate") {
      setTextAttachError(t("agent.selection.duplicate"));
    } else if (result.reason === "empty") {
      setTextAttachError(t("agent.selection.empty"));
    }
    return false;
  }

  function attachChapterToActive(chapter: AgentChapterAttach): boolean {
    const sessionId = activeSessionIdRef.current;
    if (!sessionId) {
      return false;
    }
    return applyAttachResult(tryAttachChapter(sessionId, chapter));
  }

  function attachTextToActive(input: {
    text: string;
    sourceLabel: string;
    projectId?: string;
    chapterId?: string;
  }): boolean {
    const sessionId = activeSessionIdRef.current;
    if (!sessionId) {
      return false;
    }
    return applyTextAttachResult(tryAttachText(sessionId, input));
  }

  useImperativeHandle(ref, () => ({
    focusInput: () => inputRef.current?.focus(),
    attachChapter: (chapter) => {
      if (activeSessionIdRef.current) {
        const ok = attachChapterToActive(chapter);
        if (ok) {
          window.requestAnimationFrame(() => inputRef.current?.focus());
        }
        return ok;
      }
      // Session may still be hydrating; ensure then attach.
      void (async () => {
        try {
          await refreshSessions();
        } catch {
          return;
        }
        const ok = attachChapterToActive(chapter);
        if (ok) {
          window.requestAnimationFrame(() => inputRef.current?.focus());
        }
      })();
      return true;
    },
    attachTextSelection: (input) => {
      if (activeSessionIdRef.current) {
        const ok = attachTextToActive(input);
        if (ok) {
          window.requestAnimationFrame(() => inputRef.current?.focus());
        }
        return ok;
      }
      void (async () => {
        try {
          await refreshSessions();
        } catch {
          return;
        }
        const ok = attachTextToActive(input);
        if (ok) {
          window.requestAnimationFrame(() => inputRef.current?.focus());
        }
      })();
      return true;
    },
  }));

  useEffect(() => {
    const sync = () => {
      const sessionId = activeSessionIdRef.current;
      setChapterAttaches(sessionId ? getChapterAttaches(sessionId) : []);
      setTextAttaches(sessionId ? getTextAttaches(sessionId) : []);
    };
    sync();
    const unsubChapters = subscribeChapterAttaches(sync);
    const unsubText = subscribeTextAttaches(sync);
    return () => {
      unsubChapters();
      unsubText();
    };
  }, [activeSessionId]);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) {
      return;
    }
    el.scrollTop = el.scrollHeight;
  }, [transcriptEntries, pendingProposal, askLoading, proposalBusy]);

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
      setProposalError(null);
      setReviewError(null);
      setAskError(null);
      setQuery("");
      // DANGER proposals live in memory only; re-attach if still paused.
      try {
        const snap = await agentGetTaskSnapshot({ sessionId });
        if (
          snap &&
          snap.session_id === sessionId &&
          snap.pending_proposal &&
          snap.status === "awaiting_confirmation"
        ) {
          setPendingProposal(snap.pending_proposal);
          setAskLoading(false);
        } else {
          setPendingProposal(null);
        }
        if (snap?.applied_changes && snap.applied_changes.length > 0) {
          setReviewChanges(
            snap.applied_changes.filter((c) => c.status === "applied"),
          );
        } else {
          const undoable = await agentListUndoable({ sessionId });
          setReviewChanges(undoable.filter((c) => c.status === "applied"));
        }
      } catch {
        setPendingProposal(null);
        setReviewChanges([]);
      }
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
        clearAllChapterAttaches();
        clearAllTextAttaches();
        setChapterAttaches([]);
        setChapterAttachError(null);
        setTextAttaches([]);
        setTextAttachError(null);
        setStagedImport(null);
        setPendingProposal(null);
        setReviewChanges([]);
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

  function applyUiNavigationFromJournal(journal: AgentJournalEntry[]) {
    const intents = collectAgentUiNavIntents(journal);
    for (const intent of intents) {
      if (handledNavCallIdsRef.current.has(intent.callId)) {
        continue;
      }
      handledNavCallIdsRef.current.add(intent.callId);
      if (intent.kind === "writing_project") {
        void onOpenWritingProjectRef.current(intent.projectId);
      } else if (intent.kind === "chapter") {
        void onOpenChapterRef.current(intent.projectId, intent.chapterId);
      } else {
        void onOpenKnowledgeEntryRef.current(intent.projectId, intent.entryId);
      }
    }
  }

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
    applyUiNavigationFromJournal(snap.journal);
    setPendingProposal(snap.pending_proposal ?? null);
    const applied = (snap.applied_changes ?? []).filter(
      (c) => c.status === "applied",
    );
    if (applied.length > 0) {
      // Keep undoable WRITEs in state across DANGER pauses; the transcript only
      // shows Keep/Undo after the task is idle (no pending proposal / loading).
      setReviewChanges(applied);
    }
    // Refresh Writing/Knowledge whenever a mutating tool succeeded — do not
    // gate on undo-ledger rows (some WRITEs may omit them).
    if (
      (snap.status === "succeeded" ||
        snap.status === "failed" ||
        snap.status === "cancelled" ||
        snap.status === "awaiting_confirmation") &&
      snapshotNeedsUiRefresh(snap)
    ) {
      const detail = detailFromAgentSnapshot(snap);
      notifyAgentDataChanged(detail);
      // Outline listeners occasionally miss the first pass while the task
      // thread still touches SQLite; a short follow-up forces a second reload.
      window.setTimeout(() => {
        notifyAgentDataChanged(detail);
      }, 150);
    }
    if (snap.status === "succeeded") {
      setAskError(null);
      setAskLoading(false);
    } else if (snap.status === "awaiting_confirmation") {
      setAskError(null);
      setAskLoading(false);
    } else if (snap.status === "failed" || snap.status === "cancelled") {
      // Terminal outcomes are already rendered in the transcript notice.
      setAskError(null);
      setAskLoading(false);
    } else if (snap.status === "running") {
      setAskLoading(true);
    }
    void agentListSessions()
      .then(setSessions)
      .catch(() => undefined);
  }

  function handleInputPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    if (importAttachBusy) {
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

  async function rewindSessionTo(journalIndex: number): Promise<{
    restoredText: string;
    undoneCount: number;
    conflictCount: number;
  } | null> {
    const sessionId = activeSessionIdRef.current;
    if (!sessionId) {
      return null;
    }
    // Invalidate in-flight polls / late snapshots for the previous task.
    const previousRequestId = askRequestIdRef.current;
    askRequestIdRef.current += 1;
    if (askLoading) {
      try {
        await agentCancelTask({
          sessionId,
          requestId: previousRequestId,
        });
      } catch {
        // Best-effort; rewind still proceeds.
      }
    }
    setAskLoading(false);
    setPendingProposal(null);
    setProposalError(null);
    setReviewChanges([]);
    setReviewError(null);
    setRewindNotice(null);
    try {
      const result = await agentRewindSession({
        sessionId,
        journalIndex,
      });
      setTranscriptEntries(result.session.journal);
      setAskError(null);
      const projectId =
        result.undone_changes.find((change) => change.project_id)?.project_id ??
        null;
      // Always refresh Writing/Knowledge — rewind may delete/restore chapters.
      notifyAgentDataChanged({ projectId });
      window.setTimeout(() => {
        notifyAgentDataChanged({ projectId });
      }, 150);
      void agentListSessions()
        .then(setSessions)
        .catch(() => undefined);
      return {
        restoredText: displayUserJournalText(result.restored_text),
        undoneCount: result.undone_change_count,
        conflictCount: result.undone_changes.filter(
          (change) => change.status === "conflict",
        ).length,
      };
    } catch (err) {
      setAskError(err);
      return null;
    }
  }

  function rewindNoticeFor(result: {
    undoneCount: number;
    conflictCount: number;
  }): string {
    if (result.undoneCount > 0 && result.conflictCount > 0) {
      return t("agent.transcript.rewindUndoneWithConflicts", {
        count: String(result.undoneCount),
        conflicts: String(result.conflictCount),
      });
    }
    if (result.undoneCount > 0) {
      return t("agent.transcript.rewindUndone", {
        count: String(result.undoneCount),
      });
    }
    if (result.conflictCount > 0) {
      return t("agent.transcript.rewindConflictsOnly", {
        conflicts: String(result.conflictCount),
      });
    }
    return t("agent.transcript.rewindChatOnly");
  }

  function handleRestoreToHere(journalIndex: number) {
    void (async () => {
      const result = await rewindSessionTo(journalIndex);
      if (!result) {
        return;
      }
      setQuery(result.restoredText);
      setRewindNotice(rewindNoticeFor(result));
      window.requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    })();
  }

  function handleEditResubmit(journalIndex: number, text: string) {
    void (async () => {
      const result = await rewindSessionTo(journalIndex);
      if (!result) {
        return;
      }
      setRewindNotice(rewindNoticeFor(result));
      submitAgentOrAsk(text, { ignoreLoading: true });
    })();
  }

  function submitAgentOrAsk(
    overrideMessage?: string,
    options?: { ignoreLoading?: boolean },
  ) {
    const trimmed = (overrideMessage ?? query).trim();
    const sessionId = activeSessionIdRef.current;
    const loading = options?.ignoreLoading ? false : askLoading;
    if (!sessionId || !canSubmitAskAi(trimmed, loading)) {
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
    const selectionBlock = formatTextAttachesForPrompt(
      getTextAttaches(sessionId),
    );
    let userMessage = `${selectionBlock}${trimmed}`;
    if (stagedImport) {
      userMessage = `${userMessage}\n\n[${t("agent.import.stagedHint", {
        label: stagedImport.source_label,
        id: stagedImport.id,
        chars: String(stagedImport.char_count),
      })}]`;
    }

    setAskLoading(true);
    setAskError(null);
    setRewindNotice(null);
    setQuery("");
    setPendingProposal(null);
    setReviewChanges([]);
    setReviewError(null);
    // Clear attach chips on send (ids/hints are already baked into userMessage).
    // Staged import stays in memory for apply_staged_import until consumed/TTL.
    if (selectionBlock || textAttaches.length > 0) {
      clearTextAttaches(sessionId);
      setTextAttaches([]);
      setTextAttachError(null);
    }
    const focusedChapters = getChapterAttaches(sessionId);
    if (focusedChapters.length > 0 || chapterAttaches.length > 0) {
      clearChapterAttaches(sessionId);
      setChapterAttaches([]);
      setChapterAttachError(null);
    }
    if (stagedImport) {
      setStagedImport(null);
    }
    // Optimistic user bubble so the rail reacts immediately (IPC can take many seconds).
    setTranscriptEntries((prev) => [
      ...prev,
      { kind: "user_message", text: userMessage },
    ]);

    void (async () => {
      let polling = true;
      let lastNotifiedMutationCount = 0;
      const pollId = window.setInterval(() => {
        if (!polling || askRequestIdRef.current !== requestId) {
          return;
        }
        void agentGetTaskSnapshot({ sessionId })
          .then((snap) => {
            if (
              !polling ||
              !snap ||
              askRequestIdRef.current !== requestId ||
              snap.session_id !== sessionId ||
              snap.request_id !== requestId
            ) {
              return;
            }
            setTranscriptEntries(snap.journal);
            if (snap.pending_proposal) {
              setPendingProposal(snap.pending_proposal);
            }
            // Refresh Writing/Knowledge as soon as WRITEs land — do not wait
            // for the final answer (outline was staying stale until remount).
            if (snapshotNeedsUiRefresh(snap)) {
              const mutationCount =
                (snap.applied_changes ?? []).filter((c) => c.status === "applied")
                  .length +
                snap.journal.filter(
                  (e) =>
                    e.kind === "tool_result" &&
                    e.ok &&
                    isMutatingToolId(e.tool_id),
                ).length;
              if (mutationCount > lastNotifiedMutationCount) {
                lastNotifiedMutationCount = mutationCount;
                notifyAgentDataChanged(detailFromAgentSnapshot(snap));
              }
            }
          })
          .catch(() => undefined);
      }, 450);

      try {
        const snap = await agentStartTask({
          requestId,
          sessionId,
          userMessage,
          focusedChapterIds: focusedChapters.map((item) => item.chapterId),
          allowRelationshipWrites: getAgentAllowRelationshipWrites(),
        });
        polling = false;
        window.clearInterval(pollId);
        if (askRequestIdRef.current !== requestId) {
          return;
        }
        applyAgentSnapshot(snap);
      } catch (err) {
        polling = false;
        window.clearInterval(pollId);
        if (askRequestIdRef.current !== requestId) {
          return;
        }
        setAskError(err);
        setAskLoading(false);
      } finally {
        polling = false;
        window.clearInterval(pollId);
      }
    })();
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submitAgentOrAsk();
  }

  function handleCancelTask() {
    const sessionId = activeSessionIdRef.current;
    if (!sessionId || !askLoading) {
      return;
    }
    void agentCancelTask({
      sessionId,
      requestId: askRequestIdRef.current,
    }).catch(() => undefined);
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) {
      return;
    }
    event.preventDefault();
    submitAgentOrAsk();
  }

  async function handleConfirmProposal(
    strong: boolean,
    approveRemaining: boolean,
  ) {
    const proposal = pendingProposal;
    const sessionId = activeSessionIdRef.current;
    if (!proposal) {
      return;
    }
    setProposalBusy(true);
    setProposalError(null);
    setPendingProposal(null);
    setAskLoading(true);
    let lastNotifiedMutationCount = 0;
    const pollId =
      sessionId != null
        ? window.setInterval(() => {
            void agentGetTaskSnapshot({ sessionId })
              .then((snap) => {
                if (!snap || snap.session_id !== sessionId) {
                  return;
                }
                setTranscriptEntries(snap.journal);
                if (snap.pending_proposal) {
                  setPendingProposal(snap.pending_proposal);
                }
                if (snapshotNeedsUiRefresh(snap)) {
                  const mutationCount =
                    (snap.applied_changes ?? []).filter(
                      (c) => c.status === "applied",
                    ).length +
                    snap.journal.filter(
                      (e) =>
                        e.kind === "tool_result" &&
                        e.ok &&
                        isMutatingToolId(e.tool_id),
                    ).length;
                  if (mutationCount > lastNotifiedMutationCount) {
                    lastNotifiedMutationCount = mutationCount;
                    notifyAgentDataChanged(detailFromAgentSnapshot(snap));
                  }
                }
              })
              .catch(() => undefined);
          }, 450)
        : null;
    try {
      const snap = await agentConfirmProposal({
        proposalId: proposal.proposal_id,
        strong,
        approveRemaining,
      });
      applyAgentSnapshot(snap);
      if (proposal.tool_id === "delete_chapter") {
        const preview = proposal.preview as { chapter_id?: string } | null;
        if (preview?.chapter_id) {
          removeChapterAttachEverywhere(preview.chapter_id);
          setChapterAttaches(
            activeSessionIdRef.current
              ? getChapterAttaches(activeSessionIdRef.current)
              : [],
          );
        }
      }
      // DANGER path may not create undo ledger entries; still force UI refresh.
      const fromSnap = detailFromAgentSnapshot(snap);
      notifyAgentDataChanged({
        ...fromSnap,
        toolId: proposal.tool_id,
        projectId: proposal.project_id ?? fromSnap.projectId,
      });
    } catch (err) {
      setProposalError(
        err instanceof Error ? err.message : t("agent.proposal.failed"),
      );
      setAskLoading(false);
    } finally {
      if (pollId != null) {
        window.clearInterval(pollId);
      }
      setProposalBusy(false);
    }
  }

  async function handleUndoAllReview() {
    const taskId = reviewChanges[0]?.task_id;
    if (!taskId) {
      return;
    }
    setReviewBusy(true);
    setReviewError(null);
    try {
      const results = await agentUndoTaskChanges({ taskId });
      setReviewChanges(
        results.filter((c) => c.status === "applied"),
      );
      const conflicts = results.filter((c) => c.status === "conflict");
      if (conflicts.length > 0) {
        setReviewError(t("agent.review.failed"));
      }
      notifyAgentDataChanged();
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : t("agent.review.failed"),
      );
    } finally {
      setReviewBusy(false);
    }
  }

  async function handleUndoOneReview(changeId: string) {
    setReviewBusy(true);
    setReviewError(null);
    try {
      const result = await agentUndoChange({ changeId });
      setReviewChanges((prev) =>
        prev.filter((c) => c.id !== changeId && c.status === "applied"),
      );
      if (result.status === "conflict") {
        setReviewError(t("agent.review.failed"));
      }
      notifyAgentDataChanged();
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : t("agent.review.failed"),
      );
    } finally {
      setReviewBusy(false);
    }
  }

  async function handleKeepReview() {
    const ids = reviewChanges.map((c) => c.id);
    if (ids.length === 0) {
      setReviewChanges([]);
      setReviewError(null);
      return;
    }
    setReviewBusy(true);
    setReviewError(null);
    try {
      await agentKeepChanges({ changeIds: ids });
      setReviewChanges([]);
      setReviewError(null);
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : t("agent.review.failed"),
      );
    } finally {
      setReviewBusy(false);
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
            disabled={transcriptEntries.length === 0 || clearBusy}
            onClick={() => setClearConfirmOpen(true)}
          >
            {t("agent.workspace.clearTranscript")}
          </button>
        </div>
      </header>

      <AgentSessionList
        sessions={sessions}
        activeSessionId={activeSessionId}
        busy={sessionBusy}
        onSelect={(id) => void selectSession(id)}
        onCreate={() => void handleCreateSession()}
        onDelete={(id) => void handleDeleteSession(id)}
      />

      <div className="agent-workspace__main">
        <div
          ref={bodyRef}
          className="agent-workspace__body"
          aria-live="polite"
        >
          <AgentGlobalTranscript
            entries={transcriptEntries}
            working={
              (askLoading || proposalBusy) && pendingProposal === null
            }
            actionsEnabled={
              activeSessionId != null && !askLoading && !proposalBusy
            }
            onRestoreToHere={handleRestoreToHere}
            onEditResubmit={handleEditResubmit}
            pendingProposal={pendingProposal}
            proposalBusy={proposalBusy}
            proposalError={proposalError}
            onConfirmProposal={(strong, approveRemaining) =>
              void handleConfirmProposal(strong, approveRemaining)
            }
            onRejectProposal={() => void handleRejectProposal()}
            reviewChanges={reviewChanges}
            reviewBusy={reviewBusy}
            reviewError={reviewError}
            showReview={
              !askLoading &&
              !proposalBusy &&
              pendingProposal === null &&
              reviewChanges.length > 0
            }
            onUndoAllReview={() => void handleUndoAllReview()}
            onUndoOneReview={(id) => void handleUndoOneReview(id)}
            onKeepReview={() => void handleKeepReview()}
          />
          {rewindNotice != null ? (
            <p className="agent-transcript__notice" role="status">
              {rewindNotice}
            </p>
          ) : null}
          {askError != null ? (
            <p
              className="agent-transcript__notice agent-transcript__notice--error"
              role="alert"
            >
              {askError instanceof AppError &&
              askError.code === "AGENT_TOOLS_UNSUPPORTED"
                ? t("agent.workspace.toolsUnsupportedUnbound")
                : askError instanceof Error
                  ? askError.message
                  : t("errors.generic")}
            </p>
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
          {chapterAttaches.length > 0 ||
          textAttaches.length > 0 ||
          stagedImport != null ? (
            <div className="agent-chapter-attach">
              <p className="agent-chapter-attach__label">
                {t("agent.attach.title")}
              </p>
              <ul className="agent-chapter-attach__chips">
                {chapterAttaches.map((item) => (
                  <li
                    key={`chapter-${item.chapterId}`}
                    className="agent-chapter-attach__chip"
                    aria-label={t("agent.chapterAttach.ariaChip", {
                      title: item.title,
                    })}
                  >
                    <button
                      type="button"
                      className="agent-chapter-attach__chip-title"
                      title={t("agent.chapterAttach.open")}
                      onClick={() => {
                        void onOpenChapter(item.projectId, item.chapterId);
                      }}
                    >
                      {item.title}
                    </button>
                    <button
                      type="button"
                      className="agent-chapter-attach__chip-remove"
                      title={t("agent.chapterAttach.remove")}
                      aria-label={t("agent.chapterAttach.remove")}
                      onClick={() => {
                        if (!activeSessionId) {
                          return;
                        }
                        setChapterAttaches(
                          removeChapterAttach(activeSessionId, item.chapterId),
                        );
                        setChapterAttachError(null);
                      }}
                    >
                      ×
                    </button>
                  </li>
                ))}
                {textAttaches.map((item) => (
                  <li
                    key={`text-${item.id}`}
                    className="agent-chapter-attach__chip"
                    aria-label={t("agent.selection.ariaChip", {
                      label: item.sourceLabel,
                    })}
                    title={item.text}
                  >
                    <span className="agent-chapter-attach__chip-title agent-chapter-attach__chip-title--wide">
                      {t("agent.selection.chipPreview", {
                        label: item.sourceLabel,
                        chars: String(item.text.length),
                      })}
                    </span>
                    <button
                      type="button"
                      className="agent-chapter-attach__chip-remove"
                      title={t("agent.selection.remove")}
                      aria-label={t("agent.selection.remove")}
                      onClick={() => {
                        if (!activeSessionId) {
                          return;
                        }
                        setTextAttaches(
                          removeTextAttach(activeSessionId, item.id),
                        );
                        setTextAttachError(null);
                      }}
                    >
                      ×
                    </button>
                  </li>
                ))}
                {stagedImport ? (
                  <li
                    key={`import-${stagedImport.id}`}
                    className="agent-chapter-attach__chip"
                    aria-label={t("agent.import.ariaChip", {
                      label: stagedImport.source_label,
                    })}
                  >
                    <span className="agent-chapter-attach__chip-title agent-chapter-attach__chip-title--wide">
                      {t("agent.import.chipPreview", {
                        label: stagedImport.source_label,
                        chars: String(stagedImport.char_count),
                      })}
                    </span>
                    <button
                      type="button"
                      className="agent-chapter-attach__chip-remove"
                      title={t("agent.import.clear")}
                      aria-label={t("agent.import.clear")}
                      disabled={importAttachBusy}
                      onClick={() => {
                        const id = stagedImport.id;
                        setStagedImport(null);
                        void importDiscard(id).catch(() => undefined);
                      }}
                    >
                      ×
                    </button>
                  </li>
                ) : null}
              </ul>
            </div>
          ) : null}
          {chapterAttachError ? (
            <p className="status status--error">{chapterAttachError}</p>
          ) : null}
          {textAttachError ? (
            <p className="status status--error">{textAttachError}</p>
          ) : null}
          <TextEditContextMenu forceReadOnly={!activeSessionId}>
            {({ onContextMenu }) => (
              <label
                className="agent-workspace__input-label"
                onContextMenu={onContextMenu}
              >
                <span className="visually-hidden">
                  {t("askAi.aria.question")}
                </span>
                <textarea
                  ref={inputRef}
                  rows={3}
                  value={query}
                  disabled={!activeSessionId}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={handleInputKeyDown}
                  onPaste={handleInputPaste}
                  placeholder={t("agent.workspace.placeholderUnbound")}
                  aria-label={t("askAi.aria.question")}
                />
              </label>
            )}
          </TextEditContextMenu>
          <div className="agent-workspace__footer-actions">
            <div className="agent-workspace__footer-tools">
              {currentWritingChapter ? (
                <button
                  type="button"
                  className="agent-workspace__icon-btn"
                  disabled={!activeSessionId}
                  title={t("agent.chapterAttach.addCurrent")}
                  aria-label={t("agent.chapterAttach.addCurrent")}
                  onClick={() => {
                    attachChapterToActive(currentWritingChapter);
                  }}
                >
                  <Icon name="plus" size={16} />
                </button>
              ) : null}
              <button
                type="button"
                className="agent-workspace__icon-btn"
                disabled={importAttachBusy}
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
            {askLoading ? (
              <div className="agent-workspace__footer-send">
                <button
                  type="button"
                  className="button--primary"
                  onClick={handleCancelTask}
                  aria-label={t("agent.workspace.cancelAria")}
                >
                  {t("agent.workspace.cancel")}
                </button>
              </div>
            ) : query.trim() ? (
              <div className="agent-workspace__footer-send">
                <button
                  type="submit"
                  className="button--primary"
                  disabled={!submitEnabled}
                >
                  {t("agent.workspace.submit")}
                </button>
              </div>
            ) : null}
          </div>
        </form>
      </div>
    </aside>
  );
});
