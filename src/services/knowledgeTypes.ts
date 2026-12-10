import type {
  KnowledgeType,
  KnowledgeTypeDeletePreview,
} from "../types/knowledgeType";
import { invokeCommand } from "./tauri";

export function listKnowledgeTypes(projectId: string): Promise<KnowledgeType[]> {
  return invokeCommand<KnowledgeType[]>("list_knowledge_types", { projectId });
}

export function createCustomKnowledgeType(input: {
  projectId: string;
  name: string;
  description?: string | null;
  schema?: string | null;
}): Promise<KnowledgeType> {
  return invokeCommand<KnowledgeType>("create_custom_knowledge_type", {
    projectId: input.projectId,
    name: input.name,
    description: input.description ?? null,
    schema: input.schema ?? null,
  });
}

export function updateCustomKnowledgeType(input: {
  id: string;
  name: string;
  description: string;
  schema: string;
}): Promise<KnowledgeType> {
  return invokeCommand<KnowledgeType>("update_custom_knowledge_type", {
    id: input.id,
    name: input.name,
    description: input.description,
    schema: input.schema,
  });
}

export function previewDeleteCustomKnowledgeType(
  id: string,
): Promise<KnowledgeTypeDeletePreview> {
  return invokeCommand<KnowledgeTypeDeletePreview>(
    "preview_delete_custom_knowledge_type",
    { id },
  );
}

export function deleteCustomKnowledgeType(id: string): Promise<void> {
  return invokeCommand<void>("delete_custom_knowledge_type", { id });
}
