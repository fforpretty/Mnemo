import type {
  CreateProjectPayload,
  Project,
  UpdateProjectPayload,
} from "../types/project";
import { invokeCommand } from "./tauri";

export function listProjects(includeArchived = false): Promise<Project[]> {
  return invokeCommand<Project[]>("list_projects", { includeArchived });
}

export function getProject(id: string): Promise<Project> {
  return invokeCommand<Project>("get_project", { id });
}

export function createProject(payload: CreateProjectPayload): Promise<Project> {
  return invokeCommand<Project>("create_project", {
    name: payload.name,
    description: payload.description ?? null,
    status: payload.status ?? null,
  });
}

export function updateProject(payload: UpdateProjectPayload): Promise<Project> {
  return invokeCommand<Project>("update_project", {
    id: payload.id,
    name: payload.name,
    description: payload.description,
    status: payload.status,
  });
}

export function archiveProject(id: string): Promise<Project> {
  return invokeCommand<Project>("archive_project", { id });
}

export function deleteProject(id: string): Promise<void> {
  return invokeCommand<void>("delete_project", { id });
}
