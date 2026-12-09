import { useState } from "react";
import { EmptyState } from "../../components/EmptyState";
import { PageHeader } from "../../components/PageHeader";
import { formatProjectStatus, type Project } from "../../types/project";
import type { Chapter } from "../../types/chapter";
import { VolumeChapterTree } from "./VolumeChapterTree";

type ProjectWorkspaceProps = {
  project: Project;
  onBack: () => void;
};

export function ProjectWorkspace({ project, onBack }: ProjectWorkspaceProps) {
  const [selectedChapter, setSelectedChapter] = useState<Chapter | null>(null);

  return (
    <div className="project-workspace">
      <div className="panel project-workspace__header">
        <div className="panel-toolbar">
          <div>
            <button type="button" className="linkish" onClick={onBack}>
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
          onSelectChapter={setSelectedChapter}
        />
        <section className="panel panel--editor" aria-label="Editor">
          <PageHeader
            title={selectedChapter ? selectedChapter.title : "Editor"}
            description="Markdown editing arrives in a later phase. Structure is managed in the left pane."
          />
          {selectedChapter ? (
            <EmptyState
              title="Chapter selected"
              description={`“${selectedChapter.title}” is ready for a future Markdown editor. Content is not editable in Phase 2.2.`}
            />
          ) : (
            <EmptyState
              title="Select a chapter"
              description="Choose a chapter from the tree to inspect it here. Writing tools are not connected yet."
            />
          )}
        </section>
      </div>
    </div>
  );
}
