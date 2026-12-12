import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader } from "../../components/PageHeader";
import { getLocale, t, useT } from "../../i18n";
import { listChapters } from "../../services/chapters";
import { formatProjectStatus, type Project } from "../../types/project";
import type { ChapterSummary } from "../../types/chapter";
import {
  ChapterEditor,
  type ChapterEditorHandle,
} from "./ChapterEditor";
import { ChapterRelatedKnowledgePanel } from "./ChapterRelatedKnowledgePanel";
import {
  isEditorFrozen,
  requestLeaveWorkspace,
  subscribeEditorFrozen,
} from "./editorSession";
import { VolumeChapterTree } from "./VolumeChapterTree";
import { WritingSplitLayout } from "./WritingSplitLayout";
import { chapterStatusLabel } from "./writingLabels";

type ProjectWorkspaceProps = {
  project: Project;
  onBack: () => void;
  onOpenKnowledgeEntry: (entryId: string) => void;
  initialChapterId?: string | null;
  onInitialChapterApplied?: () => void;
};

export function ProjectWorkspace({
  project,
  onBack,
  onOpenKnowledgeEntry,
  initialChapterId = null,
  onInitialChapterApplied,
}: ProjectWorkspaceProps) {
  const translate = useT();
  const [selectedChapter, setSelectedChapter] = useState<ChapterSummary | null>(
    null,
  );
  const [leaving, setLeaving] = useState(false);
  const [editorFrozen, setEditorFrozen] = useState(isEditorFrozen());
  const [deepLinkError, setDeepLinkError] = useState<string | null>(null);
  const editorRef = useRef<ChapterEditorHandle>(null);
  const initialChapterIdRef = useRef<string | null>(initialChapterId);
  const onInitialChapterAppliedRef = useRef(onInitialChapterApplied);
  initialChapterIdRef.current = initialChapterId;
  onInitialChapterAppliedRef.current = onInitialChapterApplied;
  const projectWritable = project.status !== "archived";

  useEffect(() => subscribeEditorFrozen(setEditorFrozen), []);

  const commitSelectChapter = useCallback((chapter: ChapterSummary | null) => {
    setSelectedChapter(chapter);
  }, []);

  function handleTreeSelect(chapter: ChapterSummary | null) {
    const editor = editorRef.current;
    if (!editor) {
      setSelectedChapter(chapter);
      return;
    }
    editor.attemptSelectChapter(chapter);
  }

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
      <div className="panel project-workspace__header">
        <div className="panel-toolbar">
          <div>
            <button
              type="button"
              className="linkish"
              disabled={leaving}
              onClick={() => void handleBack()}
            >
              {translate("writing.workspace.back")}
            </button>
            <PageHeader
              title={project.name}
              description={`${formatProjectStatus(project.status)}${
                project.description ? ` · ${project.description}` : ""
              }`}
            />
          </div>
        </div>
      </div>

      {deepLinkError ? (
        <p className="status status--error banner-error">{deepLinkError}</p>
      ) : null}

      <WritingSplitLayout
        left={
          <VolumeChapterTree
            projectId={project.id}
            selectedChapterId={selectedChapter?.id ?? null}
            onSelectChapter={handleTreeSelect}
            onClearSelection={() => {
              editorRef.current?.discardAndClear();
              setSelectedChapter(null);
            }}
          />
        }
        center={
          <ChapterEditor
            ref={editorRef}
            projectId={project.id}
            chapter={selectedChapter}
            projectWritable={projectWritable}
            onSelectChapter={commitSelectChapter}
          />
        }
        right={
          <aside
            className="panel panel--detail"
            aria-label={translate("writing.workspace.aria.properties")}
          >
            <PageHeader
              title={translate("writing.workspace.properties")}
              description={
                selectedChapter
                  ? translate("writing.workspace.propertiesStatus", {
                      status: chapterStatusLabel(selectedChapter.status),
                    })
                  : undefined
              }
            />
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
