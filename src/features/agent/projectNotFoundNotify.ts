import { isProjectNotFoundError } from "../../services/errors";

/**
 * Notify App of a project NOT_FOUND only for that explicit error code.
 * DATABASE / IO / INTERNAL / INVOKE_FAILED must not clear Agent binding.
 */
export function notifyAppAfterProjectNotFound(input: {
  error: unknown;
  projectId: string;
  onProjectNotFound?: (failedProjectId: string) => void;
}): void {
  if (!isProjectNotFoundError(input.error)) {
    return;
  }
  input.onProjectNotFound?.(input.projectId);
}
