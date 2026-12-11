import type {
  AskAiAboutProjectInput,
  AskAiAboutProjectResult,
} from "../types/aiAsk";
import { invokeCommand } from "./tauri";

/**
 * Project-scoped read-only Q&A. Always pass an explicit `projectId`;
 * do not rely on UI selection as backend context.
 *
 * Late responses after a project switch must be discarded by the caller (Phase 5.4).
 * This invoke does not cancel remote model inference.
 */
export function askAiAboutProject(
  input: AskAiAboutProjectInput,
): Promise<AskAiAboutProjectResult> {
  return invokeCommand<AskAiAboutProjectResult>("ask_ai_about_project", {
    projectId: input.projectId,
    question: input.question,
  });
}
