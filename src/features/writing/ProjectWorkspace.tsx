import { useCallback, useRef, useState } from "react";
import { EmptyState } from "../../components/EmptyState";
import { PageHeader } from "../../components/PageHeader";
import { formatProjectStatus, type Project } from "../../types/project";
import type { ChapterSummary } from "../../types/chapter";
import {
  ChapterEditor,
  type ChapterEditorHandle,
} from "./ChapterEditor";
import { requestLeaveWorkspace } from "./editorSession";
import { VolumeChapterTree } from "./VolumeChapterTree";

type ProjectWorkspaceProps = {
  project: Project;
  onBack: () => void;
};

export function ProjectWorkspace({ project, onBack }: ProjectWorkspaceProps) {
  const [selectedChapter, setSelectedChapter] = useState<ChapterSummary | null>(
    null,
  );
  const [leaving, setLeaving] = useState(false);
  const editorRef = useRef<ChapterEditorHandle>(null);
  const projectWritable = project.status !== "archived";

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

      <div className="split-layout split-layout--writing">
        <VolumeChapterTree
          projectId={project.id}
          selectedChapterId={selectedChapter?.id ?? null}
          onSelectChapter={handleTreeSelect}
          onClearSelection={() => {
            editorRef.current?.discardAndClear();
            setSelectedChapter(null);
          }}
        />

        <ChapterEditor
          ref={editorRef}
          projectId={project.id}
          chapter={selectedChapter}
          projectWritable={projectWritable}
          onSelectChapter={commitSelectChapter}
        />

        <aside className="panel panel--detail" aria-label="Chapter properties">
          <PageHeader
            title="Properties"
            description="Chapter metadata and AI tools arrive in later phases."
          />
          {selectedChapter ? (
            <EmptyState
              title={selectedChapter.title}
              description={`Status: ${selectedChapter.status}. Word count and richer properties are deferred.`}
            />
          ) : (
            <EmptyState
              title="No chapter selected"
              description="Select a chapter to inspect properties here."
            />
          )}
        </aside>
      </div>
    </div>
  );
}
