import type {
  KnowledgeEntry,
  KnowledgeEntryDeletePreview,
  KnowledgeEntrySummary,
} from "../types/knowledgeEntry";
import { invokeCommand } from "./tauri";

export function listKnowledgeEntries(input: {
  projectId: string;
  typeId?: string | null;
  tagId?: string | null;
}): Promise<KnowledgeEntrySummary[]> {
  return invokeCommand<KnowledgeEntrySummary[]>("list_knowledge_entries", {
    projectId: input.projectId,
    typeId: input.typeId ?? null,
    tagId: input.tagId ?? null,
  });
}

export function getKnowledgeEntry(id: string): Promise<KnowledgeEntry> {
  return invokeCommand<KnowledgeEntry>("get_knowledge_entry", { id });
}

export function createKnowledgeEntry(input: {
  projectId: string;
  typeId: string;
  name: string;
  summary?: string | null;
  content?: string | null;
  customFields?: string | null;
}): Promise<KnowledgeEntry> {
  return invokeCommand<KnowledgeEntry>("create_knowledge_entry", {
    projectId: input.projectId,
    typeId: input.typeId,
    name: input.name,
    summary: input.summary ?? null,
    content: input.content ?? null,
    customFields: input.customFields ?? null,
  });
}

export function updateKnowledgeEntry(input: {
  id: string;
  name: string;
  summary: string;
  content: string;
  customFields: string;
}): Promise<KnowledgeEntry> {
  return invokeCommand<KnowledgeEntry>("update_knowledge_entry", {
    id: input.id,
    name: input.name,
    summary: input.summary,
    content: input.content,
    customFields: input.customFields,
  });
}

export function previewDeleteKnowledgeEntry(
  id: string,
): Promise<KnowledgeEntryDeletePreview> {
  return invokeCommand<KnowledgeEntryDeletePreview>(
    "preview_delete_knowledge_entry",
    { id },
  );
}

export function deleteKnowledgeEntry(id: string): Promise<void> {
  return invokeCommand<void>("delete_knowledge_entry", { id });
}
