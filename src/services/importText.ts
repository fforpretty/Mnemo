import { invokeCommand } from "./tauri";

export type ImportSplitMode = "single" | "split_md_headings";
export type ImportSourceKind = "file" | "paste";

export type StagedImportView = {
  id: string;
  source_kind: ImportSourceKind;
  source_label: string;
  format: string;
  char_count: number;
  preview: string;
  created_at_ms: number;
};

export type ImportChapterPlanItem = {
  title: string;
  content_chars: number;
  content_preview: string;
};

export type ImportPreviewPlan = {
  staged_import_id: string;
  mode: ImportSplitMode;
  chapters: ImportChapterPlanItem[];
};

export type ImportApplyResult = {
  chapter_ids: string[];
  titles: string[];
};

export function importParsePath(path: string): Promise<StagedImportView> {
  return invokeCommand<StagedImportView>("import_parse_path", { path });
}

export function importParseText(input: {
  text: string;
  sourceLabel?: string;
  formatHint?: string;
}): Promise<StagedImportView> {
  return invokeCommand<StagedImportView>("import_parse_text", {
    text: input.text,
    sourceLabel: input.sourceLabel ?? null,
    formatHint: input.formatHint ?? null,
  });
}

export function importPreviewPlan(
  stagedImportId: string,
  mode: ImportSplitMode = "single",
): Promise<ImportPreviewPlan> {
  return invokeCommand<ImportPreviewPlan>("import_preview_plan", {
    stagedImportId,
    mode,
  });
}

export function importApply(input: {
  stagedImportId: string;
  projectId: string;
  volumeId: string;
  mode?: ImportSplitMode;
  titleOverrides?: string[];
}): Promise<ImportApplyResult> {
  return invokeCommand<ImportApplyResult>("import_apply", {
    stagedImportId: input.stagedImportId,
    projectId: input.projectId,
    volumeId: input.volumeId,
    mode: input.mode ?? "single",
    titleOverrides: input.titleOverrides ?? null,
  });
}

export function importDiscard(stagedImportId: string): Promise<void> {
  return invokeCommand<void>("import_discard", { stagedImportId });
}
