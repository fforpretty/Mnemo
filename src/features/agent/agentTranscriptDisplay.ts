/** Hide staged-import machine hints appended for the model. */
export function displayUserJournalText(text: string): string {
  return text
    .replace(/\n\n\[[^\]]*(?:staged_import_id|暂存导入)[^\]]*\]\s*$/i, "")
    .trimEnd();
}
