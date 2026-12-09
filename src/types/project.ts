export type EditableProjectStatus = "active" | "on_hold" | "completed";

export type ProjectStatus = EditableProjectStatus | "archived";

export type Project = {
  id: string;
  name: string;
  description: string;
  status: ProjectStatus;
  created_at: string;
  updated_at: string;
};

export type CreateProjectPayload = {
  name: string;
  description?: string;
  status?: EditableProjectStatus;
};

export type UpdateProjectPayload = {
  id: string;
  name: string;
  description: string;
  status: EditableProjectStatus;
};

export const EDITABLE_PROJECT_STATUSES: readonly EditableProjectStatus[] = [
  "active",
  "on_hold",
  "completed",
] as const;

export function formatProjectStatus(status: ProjectStatus): string {
  switch (status) {
    case "active":
      return "Active";
    case "on_hold":
      return "On hold";
    case "completed":
      return "Completed";
    case "archived":
      return "Archived";
  }
}
