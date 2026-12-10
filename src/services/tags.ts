import type { Tag, TagDeletePreview } from "../types/tag";
import { invokeCommand } from "./tauri";

export function listTags(projectId: string): Promise<Tag[]> {
  return invokeCommand<Tag[]>("list_tags", { projectId });
}

export function createTag(input: {
  projectId: string;
  name: string;
}): Promise<Tag> {
  return invokeCommand<Tag>("create_tag", {
    projectId: input.projectId,
    name: input.name,
  });
}

export function renameTag(input: { id: string; name: string }): Promise<Tag> {
  return invokeCommand<Tag>("rename_tag", {
    id: input.id,
    name: input.name,
  });
}

export function previewDeleteTag(id: string): Promise<TagDeletePreview> {
  return invokeCommand<TagDeletePreview>("preview_delete_tag", { id });
}

export function deleteTag(id: string): Promise<void> {
  return invokeCommand<void>("delete_tag", { id });
}

export function listEntryTags(entryId: string): Promise<Tag[]> {
  return invokeCommand<Tag[]>("list_entry_tags", { entryId });
}

export function attachTagToEntry(input: {
  entryId: string;
  tagId: string;
}): Promise<void> {
  return invokeCommand<void>("attach_tag_to_entry", {
    entryId: input.entryId,
    tagId: input.tagId,
  });
}

export function detachTagFromEntry(input: {
  entryId: string;
  tagId: string;
}): Promise<void> {
  return invokeCommand<void>("detach_tag_from_entry", {
    entryId: input.entryId,
    tagId: input.tagId,
  });
}
