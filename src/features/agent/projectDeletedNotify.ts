/**
 * Writing / Knowledge notify App of project deletion only after a successful
 * delete. Archive, cancel, and failure must not notify.
 */

export type ProjectListConfirmAction = "archive" | "delete";

/**
 * Returns the project id to report to App, or null when App must not be notified.
 */
export function deletedProjectIdToNotify(
  action: ProjectListConfirmAction,
  projectId: string,
): string | null {
  return action === "delete" ? projectId : null;
}

/**
 * Shared success-path helper for WritingPage / KnowledgePage confirmed actions.
 */
export function notifyAppAfterProjectListAction(input: {
  action: ProjectListConfirmAction;
  projectId: string;
  onProjectDeleted?: (deletedProjectId: string) => void;
}): void {
  const id = deletedProjectIdToNotify(input.action, input.projectId);
  if (id !== null) {
    input.onProjectDeleted?.(id);
  }
}
