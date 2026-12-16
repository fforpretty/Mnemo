import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import type { AgentChapterAttach } from "../agent/agentChapterAttach";
import { removeChapterAttachEverywhere } from "../agent/agentChapterAttach";
import { subscribeAgentDataChanged } from "../agent/agentDataChanged";
import { getLocale, t, useT } from "../../i18n";
import { listChapters } from "../../services/chapters";
import { formatProjectStatus, type Project } from "../../types/project";
import type { ChapterSummary } from "../../types/chapter";
import {
  ChapterEditor,
  type ChapterEditorHandle,
} from "./ChapterEditor";
import { ChapterRelatedKnowledgePanel } from "./ChapterRelatedKnowledgePanel";
import { ensureWritingDraft } from "./ensureWritingDraft";
import {
  isEditorFrozen,
  requestLeaveWorkspace,
  subscribeEditorFrozen,
} from "./editorSession";
import { VolumeChapterTree } from "./VolumeChapterTree";
import {
  ShellAgentToggle,
  ShellNavToggle,
} from "../../layouts/ShellPanelToggles";
import { WritingSplitLayout } from "./WritingSplitLayout";
import { chapterStatusLabel } from "./writingLabels";

const PROPERTIES_OPEN_KEY = "opalus.writing.properties-open.v1";
const OUTLINE_OPEN_KEY = "opalus.writing.outline-open.v1";

type ProjectWorkspaceProps = {
  project: Project;
  onBack: () => void;
  onOpenKnowledgeEntry: (entryId: string) => void;
  initialChapterId?: string | null;
  onInitialChapterApplied?: () => void;
  onWritingChapterChange?: (chapter: AgentChapterAttach | null) => void;
  onAddSelectionToChat?: (input: {
    text: string;
    sourceLabel: string;
    projectId: string;
    chapterId: string;
  }) => void;
};

function readFlag(key: string, defaultValue: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) {
      return defaultValue;
    }
    return raw === "1" || raw === "true";
  } catch {
    return defaultValue;
  }
}

function persistFlag(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? "1" : "0");
  } catch {
    // Ignore quota / private-mode failures.
  }
}

export function ProjectWorkspace({
  project,
  onBack,
  onOpenKnowledgeEntry,
  initialChapterId = null,
  onInitialChapterApplied,
  onWritingChapterChange,
  onAddSelectionToChat,
}: ProjectWorkspaceProps) {
  const translate = useT();
  const [selectedChapter, setSelectedChapter] = useState<ChapterSummary | null>(
    null,
  );
  const [leaving, setLeaving] = useState(false);
  const [editorFrozen, setEditorFrozen] = useState(isEditorFrozen());
  const [deepLinkError, setDeepLinkError] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [draftBusy, setDraftBusy] = useState(false);
  const [outlineTick, setOutlineTick] = useState(0);
  const [propertiesOpen, setPropertiesOpen] = useState(() =>
    readFlag(PROPERTIES_OPEN_KEY, false),
  );
  const [outlineOpen, setOutlineOpen] = useState(() =>
    readFlag(OUTLINE_OPEN_KEY, true),
  );
  const editorRef = useRef<ChapterEditorHandle>(null);
  const initialChapterIdRef = useRef<string | null>(initialChapterId);
  const onInitialChapterAppliedRef = useRef(onInitialChapterApplied);
  const onWritingChapterChangeRef = useRef(onWritingChapterChange);
  onWritingChapterChangeRef.current = onWritingChapterChange;
  const autoDraftStartedRef = useRef(false);
  initialChapterIdRef.current = initialChapterId;
  onInitialChapterAppliedRef.current = onInitialChapterApplied;
  const projectWritable = project.status !== "archived";

  const draftTitles = useCallback(
    () => ({
      volume: t("writing.workspace.defaultVolume", getLocale()),
      chapter: t("writing.workspace.defaultDocument", getLocale()),
    }),
    [],
  );

  useEffect(() => subscribeEditorFrozen(setEditorFrozen), []);

  useEffect(() => {
    return subscribeAgentDataChanged((detail) => {
      if (
        detail.projectId != null &&
        detail.projectId !== "" &&
        detail.projectId !== project.id
      ) {
        return;
      }
      setOutlineTick((value) => value + 1);
    });
  }, [project.id]);

  const commitSelectChapter = useCallback((chapter: ChapterSummary | null) => {
    setSelectedChapter(chapter);
  }, []);

  useEffect(() => {
    if (!selectedChapter) {
      onWritingChapterChangeRef.current?.(null);
      return;
    }
    onWritingChapterChangeRef.current?.({
      projectId: project.id,
      chapterId: selectedChapter.id,
      title: selectedChapter.title,
    });
  }, [project.id, selectedChapter]);

  useEffect(() => {
    return () => {
      onWritingChapterChangeRef.current?.(null);
    };
  }, []);

  function handleTreeSelect(chapter: ChapterSummary | null) {
    const editor = editorRef.current;
    if (!editor) {
      setSelectedChapter(chapter);
      return;
    }
    editor.attemptSelectChapter(chapter);
  }

  function handleChapterDeleted(chapterId: string) {
    removeChapterAttachEverywhere(chapterId);
    if (selectedChapter?.id === chapterId) {
      setSelectedChapter(null);
    }
  }

  function toggleProperties() {
    setPropertiesOpen((current) => {
      const next = !current;
      persistFlag(PROPERTIES_OPEN_KEY, next);
      return next;
    });
  }

  function toggleOutline() {
    setOutlineOpen((current) => {
      const next = !current;
      persistFlag(OUTLINE_OPEN_KEY, next);
      return next;
    });
  }

  const bumpOutline = useCallback(() => {
    setOutlineTick((value) => value + 1);
  }, []);

  const startOrOpenDraft = useCallback(async () => {
    if (!projectWritable || draftBusy) {
      return;
    }
    setDraftBusy(true);
    setDraftError(null);
    try {
      const chapter = await ensureWritingDraft(project.id, draftTitles());
      bumpOutline();
      const editor = editorRef.current;
      if (!editor) {
        setSelectedChapter(chapter);
      } else {
        editor.attemptSelectChapter(chapter);
      }
    } catch {
      setDraftError(t("writing.workspace.startWritingFailed", getLocale()));
    } finally {
      setDraftBusy(false);
    }
  }, [bumpOutline, draftBusy, draftTitles, project.id, projectWritable]);

  useEffect(() => {
    autoDraftStartedRef.current = false;
  }, [project.id]);

  useEffect(() => {
    if (!initialChapterId) {
      return;
    }

    const targetChapterId = initialChapterId;
    const projectId = project.id;
    let cancelled = false;

    void (async () => {
      try {
        const chapters = await listChapters(projectId);
        if (cancelled || initialChapterIdRef.current !== targetChapterId) {
          return;
        }

        const found = chapters.find((chapter) => chapter.id === targetChapterId);
        if (!found || found.project_id !== projectId) {
          setDeepLinkError(
            t("writing.workspace.chapterNotFound", getLocale()),
          );
          onInitialChapterAppliedRef.current?.();
          return;
        }

        setDeepLinkError(null);
        const editor = editorRef.current;
        if (!editor) {
          setSelectedChapter(found);
        } else {
          editor.attemptSelectChapter(found);
        }
        onInitialChapterAppliedRef.current?.();
      } catch {
        if (cancelled || initialChapterIdRef.current !== targetChapterId) {
          return;
        }
        setDeepLinkError(t("errors.generic", getLocale()));
        onInitialChapterAppliedRef.current?.();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [initialChapterId, project.id]);

  // Open project → land in a writable document without volume/chapter ritual.
  useEffect(() => {
    if (initialChapterId || !projectWritable || autoDraftStartedRef.current) {
      return;
    }
    autoDraftStartedRef.current = true;
    void startOrOpenDraft();
  }, [initialChapterId, projectWritable, startOrOpenDraft]);

  async function handleBack() {
    if (leaving) {
      return;
    }
    setLeaving(true);
    try {
      const allowed = await requestLeaveWorkspace();
      if (!allowed) {
        return;
      }
      onBack();
    } finally {
      setLeaving(false);
    }
  }

  return (
    <div className="project-workspace">
      <header className="project-workspace__toolbar">
        <div className="project-workspace__toolbar-start">
          <button
            type="button"
            className="icon-button project-workspace__back"
            disabled={leaving}
            title={translate("writing.workspace.back")}
            aria-label={translate("writing.workspace.back")}
            onClick={() => void handleBack()}
          >
            <Icon name="arrowLeft" size={16} />
          </button>
          <h2
            className="project-workspace__title"
            title={project.description || project.name}
          >
            {project.name}
          </h2>
          <span className="status-chip" data-status={project.status}>
            {formatProjectStatus(project.status)}
          </span>
        </div>
        <div
          className="project-workspace__toolbar-end"
          role="group"
          aria-label={translate("shell.panels.aria")}
        >
          <ShellNavToggle />
          <button
            type="button"
            className={
              outlineOpen
                ? "icon-button project-workspace__outline-toggle is-active"
                : "icon-button project-workspace__outline-toggle"
            }
            aria-pressed={outlineOpen}
            aria-label={
              outlineOpen
                ? translate("writing.workspace.hideOutline")
                : translate("writing.workspace.showOutline")
            }
            title={
              outlineOpen
                ? translate("writing.workspace.hideOutline")
                : translate("writing.workspace.showOutline")
            }
            onClick={toggleOutline}
          >
            <Icon name="writing" size={16} />
          </button>
          <button
            type="button"
            className={
              propertiesOpen
                ? "icon-button project-workspace__properties-toggle is-active"
                : "icon-button project-workspace__properties-toggle"
            }
            aria-pressed={propertiesOpen}
            aria-label={
              propertiesOpen
                ? translate("writing.workspace.hideProperties")
                : translate("writing.workspace.showProperties")
            }
            title={
              propertiesOpen
                ? translate("writing.workspace.hideProperties")
                : translate("writing.workspace.showProperties")
            }
            onClick={toggleProperties}
          >
            <Icon name="panel" size={16} />
          </button>
          <ShellAgentToggle />
        </div>
      </header>

      {deepLinkError ? (
        <p className="status status--error banner-error">{deepLinkError}</p>
      ) : null}
      {draftError ? (
        <p className="status status--error banner-error">{draftError}</p>
      ) : null}

      <WritingSplitLayout
        leftCollapsed={!outlineOpen}
        rightCollapsed={!propertiesOpen}
        resizeLeftLabel={translate("writing.split.resizeVolumes")}
        resizeRightLabel={translate("writing.split.resizeProperties")}
        left={
          <VolumeChapterTree
            projectId={project.id}
            projectWritable={projectWritable}
            selectedChapterId={selectedChapter?.id ?? null}
            reloadToken={outlineTick}
            draftBusy={draftBusy}
            onSelectChapter={handleTreeSelect}
            onClearSelection={() => {
              editorRef.current?.discardAndClear();
              setSelectedChapter(null);
            }}
            onChapterDeleted={handleChapterDeleted}
          />
        }
        center={
          <ChapterEditor
            ref={editorRef}
            projectId={project.id}
            chapter={selectedChapter}
            projectWritable={projectWritable}
            onSelectChapter={commitSelectChapter}
            onStartWriting={
              projectWritable ? () => void startOrOpenDraft() : undefined
            }
            startWritingBusy={draftBusy}
            onAddSelectionToChat={onAddSelectionToChat}
          />
        }
        right={
          <aside
            className="panel panel--detail writing-properties-rail"
            aria-label={translate("writing.workspace.aria.properties")}
          >
            <div className="rail-toolbar">
              <h3 className="rail-title">
                {translate("writing.related.title")}
              </h3>
              {selectedChapter ? (
                <span className="rail-meta">
                  {translate("writing.workspace.propertiesStatus", {
                    status: chapterStatusLabel(selectedChapter.status),
                  })}
                </span>
              ) : null}
            </div>
            {!projectWritable ? (
              <p className="status">
                {translate("writing.workspace.archivedNotice")}
              </p>
            ) : null}
            <ChapterRelatedKnowledgePanel
              projectId={project.id}
              chapterId={selectedChapter?.id ?? null}
              projectWritable={projectWritable}
              editorFrozen={editorFrozen}
              onOpenEntry={onOpenKnowledgeEntry}
            />
          </aside>
        }
      />
    </div>
  );
}
