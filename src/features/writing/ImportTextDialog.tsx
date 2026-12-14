import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { DialogBackdrop } from "../../components/DialogBackdrop";
import { useT } from "../../i18n";
import {
  importApply,
  importDiscard,
  importParsePath,
  importParseText,
  importPreviewPlan,
  type ImportPreviewPlan,
  type ImportSplitMode,
  type StagedImportView,
} from "../../services/importText";
import type { Volume } from "../../types/volume";

type ImportTextDialogProps = {
  projectId: string;
  volumes: Volume[];
  defaultVolumeId?: string | null;
  onClose: () => void;
  onImported: (chapterIds: string[]) => void;
};

type Tab = "file" | "paste";

export function ImportTextDialog({
  projectId,
  volumes,
  defaultVolumeId = null,
  onClose,
  onImported,
}: ImportTextDialogProps) {
  const t = useT();
  const titleId = useId();
  const [tab, setTab] = useState<Tab>("file");
  const [volumeId, setVolumeId] = useState(
    defaultVolumeId ?? volumes[0]?.id ?? "",
  );
  const [splitMode, setSplitMode] = useState<ImportSplitMode>("single");
  const [pasteText, setPasteText] = useState("");
  const [pasteAsMd, setPasteAsMd] = useState(false);
  const [staged, setStaged] = useState<StagedImportView | null>(null);
  const stagedIdRef = useRef<string | null>(null);
  const [plan, setPlan] = useState<ImportPreviewPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!volumeId && volumes[0]) {
      setVolumeId(volumes[0].id);
    }
  }, [volumeId, volumes]);

  useEffect(() => {
    return () => {
      const id = stagedIdRef.current;
      if (id) {
        void importDiscard(id).catch(() => undefined);
      }
    };
  }, []);

  async function refreshPlan(next: StagedImportView, mode: ImportSplitMode) {
    const preview = await importPreviewPlan(next.id, mode);
    setPlan(preview);
  }

  async function replaceStaged(next: StagedImportView) {
    if (stagedIdRef.current && stagedIdRef.current !== next.id) {
      void importDiscard(stagedIdRef.current).catch(() => undefined);
    }
    stagedIdRef.current = next.id;
    setStaged(next);
    await refreshPlan(next, splitMode);
  }

  async function handlePickFile() {
    setError(null);
    const selected = await open({
      multiple: false,
      filters: [
        {
          name: t("writing.import.fileFilter"),
          extensions: ["txt", "md", "markdown", "docx", "pdf"],
        },
      ],
    });
    if (selected === null) {
      return;
    }
    const path = Array.isArray(selected) ? selected[0] : selected;
    if (!path) {
      return;
    }
    setBusy(true);
    try {
      const view = await importParsePath(path);
      await replaceStaged(view);
    } catch {
      setError(t("writing.import.parseFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function handleStagePaste() {
    setError(null);
    if (!pasteText.trim()) {
      setError(t("writing.import.pasteRequired"));
      return;
    }
    setBusy(true);
    try {
      const view = await importParseText({
        text: pasteText,
        sourceLabel: t("writing.import.pastedLabel"),
        formatHint: pasteAsMd ? "md" : "txt",
      });
      await replaceStaged(view);
    } catch {
      setError(t("writing.import.parseFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function handleModeChange(mode: ImportSplitMode) {
    setSplitMode(mode);
    if (!staged) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await refreshPlan(staged, mode);
    } catch {
      setError(t("writing.import.parseFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function handleApply(event: FormEvent) {
    event.preventDefault();
    if (!staged || !volumeId || !plan || plan.chapters.length === 0) {
      setError(t("writing.import.needPreview"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await importApply({
        stagedImportId: staged.id,
        projectId,
        volumeId,
        mode: splitMode,
      });
      stagedIdRef.current = null;
      setStaged(null);
      setPlan(null);
      onImported(result.chapter_ids);
    } catch {
      setError(t("writing.import.applyFailed"));
    } finally {
      setBusy(false);
    }
  }

  function handleClose() {
    if (busy) {
      return;
    }
    if (stagedIdRef.current) {
      void importDiscard(stagedIdRef.current).catch(() => undefined);
      stagedIdRef.current = null;
    }
    onClose();
  }

  return (
    <DialogBackdrop onClose={handleClose} escapeDismissible={!busy}>
      <div
        className="dialog dialog--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="dialog__title">
          {t("writing.import.title")}
        </h2>
        <p className="settings-note">{t("writing.import.description")}</p>

        <div className="import-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "file"}
            className={
              tab === "file"
                ? "import-tabs__btn import-tabs__btn--active"
                : "import-tabs__btn"
            }
            disabled={busy}
            onClick={() => setTab("file")}
          >
            {t("writing.import.tabFile")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "paste"}
            className={
              tab === "paste"
                ? "import-tabs__btn import-tabs__btn--active"
                : "import-tabs__btn"
            }
            disabled={busy}
            onClick={() => setTab("paste")}
          >
            {t("writing.import.tabPaste")}
          </button>
        </div>

        <form className="dialog__form" onSubmit={(e) => void handleApply(e)}>
          {tab === "file" ? (
            <div className="settings-field">
              <button
                type="button"
                className="button--quiet"
                disabled={busy}
                onClick={() => void handlePickFile()}
              >
                {t("writing.import.chooseFile")}
              </button>
              {staged?.source_kind === "file" ? (
                <p className="status">
                  {staged.source_label} · {staged.char_count}{" "}
                  {t("writing.import.chars")}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="settings-field">
              <span>{t("writing.import.pasteLabel")}</span>
              <textarea
                rows={8}
                value={pasteText}
                disabled={busy}
                onChange={(event) => setPasteText(event.target.value)}
                placeholder={t("writing.import.pastePlaceholder")}
              />
              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={pasteAsMd}
                  disabled={busy}
                  onChange={(event) => setPasteAsMd(event.target.checked)}
                />
                <span>{t("writing.import.pasteAsMarkdown")}</span>
              </label>
              <button
                type="button"
                className="button--quiet button--sm"
                disabled={busy}
                onClick={() => void handleStagePaste()}
              >
                {t("writing.import.stagePaste")}
              </button>
            </div>
          )}

          <label className="settings-field">
            <span>{t("writing.import.targetVolume")}</span>
            <select
              value={volumeId}
              disabled={busy || volumes.length === 0}
              onChange={(event) => setVolumeId(event.target.value)}
              required
            >
              {volumes.map((volume) => (
                <option key={volume.id} value={volume.id}>
                  {volume.title}
                </option>
              ))}
            </select>
          </label>

          <label className="settings-check">
            <input
              type="checkbox"
              checked={splitMode === "split_md_headings"}
              disabled={busy || !staged}
              onChange={(event) =>
                void handleModeChange(
                  event.target.checked ? "split_md_headings" : "single",
                )
              }
            />
            <span>{t("writing.import.splitHeadings")}</span>
          </label>

          {plan ? (
            <div className="import-preview">
              <p className="settings-note">
                {t("writing.import.previewCount", {
                  count: String(plan.chapters.length),
                })}
              </p>
              <ul className="import-preview__list">
                {plan.chapters.map((chapter, index) => (
                  <li key={`${chapter.title}-${index}`}>
                    <strong>{chapter.title}</strong>
                    <span>
                      {chapter.content_chars} {t("writing.import.chars")}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {error ? <p className="status status--error">{error}</p> : null}

          <div className="dialog__actions">
            <button type="button" onClick={handleClose} disabled={busy}>
              {t("common.cancel")}
            </button>
            <button
              type="submit"
              className="button--primary"
              disabled={busy || !plan || !volumeId}
            >
              {busy
                ? t("writing.import.applying")
                : t("writing.import.apply")}
            </button>
          </div>
        </form>
      </div>
    </DialogBackdrop>
  );
}
