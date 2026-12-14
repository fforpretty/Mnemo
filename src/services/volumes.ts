import type { DeletePreview, MoveDirection, Volume } from "../types/volume";
import { invokeCommand } from "./tauri";

export function listVolumes(projectId: string): Promise<Volume[]> {
  return invokeCommand<Volume[]>("list_volumes", { projectId });
}

export function createVolume(input: {
  projectId: string;
  title: string;
  description?: string;
}): Promise<Volume> {
  return invokeCommand<Volume>("create_volume", {
    projectId: input.projectId,
    title: input.title,
    description: input.description ?? null,
  });
}

export function updateVolume(input: {
  id: string;
  title: string;
  description: string;
}): Promise<Volume> {
  return invokeCommand<Volume>("update_volume", {
    id: input.id,
    title: input.title,
    description: input.description,
  });
}

export function previewDeleteVolume(id: string): Promise<DeletePreview> {
  return invokeCommand<DeletePreview>("preview_delete_volume", { id });
}

export function deleteVolume(id: string): Promise<void> {
  return invokeCommand<void>("delete_volume", { id });
}

export function moveVolume(id: string, direction: MoveDirection): Promise<Volume> {
  return invokeCommand<Volume>("move_volume", { id, direction });
}

export function reorderVolume(id: string, targetIndex: number): Promise<Volume> {
  return invokeCommand<Volume>("reorder_volume", { id, targetIndex });
}
