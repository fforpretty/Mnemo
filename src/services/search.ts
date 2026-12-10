import { invokeCommand } from "./tauri";

export type SearchMatchedField = "title" | "content" | "name" | "summary";

export type ChapterSearchHit = {
  kind: "chapter";
  id: string;
  project_id: string;
  volume_id: string;
  title: string;
  matched_fields: SearchMatchedField[];
};

export type KnowledgeEntrySearchHit = {
  kind: "knowledge_entry";
  id: string;
  project_id: string;
  type_id: string;
  name: string;
  summary: string;
  matched_fields: SearchMatchedField[];
};

export type SearchHit = ChapterSearchHit | KnowledgeEntrySearchHit;

export function searchProject(input: {
  projectId: string;
  query: string;
  typeId?: string | null;
  tagId?: string | null;
}): Promise<SearchHit[]> {
  return invokeCommand<SearchHit[]>("search_project", {
    projectId: input.projectId,
    query: input.query,
    typeId: input.typeId ?? null,
    tagId: input.tagId ?? null,
  });
}
