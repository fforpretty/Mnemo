import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeader } from "../../components/PageHeader";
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

type ProjectWorkspaceProps = {
  project: Project;
  onBack: () => void;
  onOpenKnowledgeEntry: (entryId: string) => void;
};

export function ProjectWorkspace({
  project,
  onBack,
  onOpenKnowledgeEntry,
}: ProjectWorkspaceProps) {
  const [selectedChapter, setSelectedChapter] = useState<ChapterSummary | null>(
    null,
  );
  const [leaving, setLeaving] = useState(false);
  const [editorFrozen, setEditorFrozen] = useState(isEditorFrozen());
  const editorRef = useRef<ChapterEditorHandle>(null);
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
              ← Back to projects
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
          <aside className="panel panel--detail" aria-label="Chapter properties">
            <PageHeader
              title="Properties"
              description={
                selectedChapter
                  ? `Status: ${selectedChapter.status}`
                  : "Select a chapter to inspect properties."
              }
            />
            {!projectWritable ? (
              <p className="status">
                This project is archived. Editing is disabled.
              </p>
            ) : null}
            <ChapterRelatedKnowledgePanel
              projectId={project.id}
              chapterId={selectedChapter?.id ?? null}
              chapterTitle={selectedChapter?.title ?? null}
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
