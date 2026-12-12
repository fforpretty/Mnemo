import { getLocale, t, type Locale } from "../i18n";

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

export function formatProjectStatus(
  status: ProjectStatus,
  locale: Locale = getLocale(),
): string {
  switch (status) {
    case "active":
      return t("project.status.active", locale);
    case "on_hold":
      return t("project.status.on_hold", locale);
    case "completed":
      return t("project.status.completed", locale);
    case "archived":
      return t("project.status.archived", locale);
  }
}
