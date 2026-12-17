import { useEffect, useId, useRef } from "react";
import { useT } from "../../i18n";

export type EditorFindReplaceBarProps = {
  mode: "find" | "replace";
  query: string;
  replaceWith: string;
  caseSensitive: boolean;
  matchIndex: number;
  matchCount: number;
  replaceEnabled: boolean;
  onQueryChange: (value: string) => void;
  onReplaceWithChange: (value: string) => void;
  onCaseSensitiveChange: (value: boolean) => void;
  onFindNext: () => void;
  onFindPrev: () => void;
  onReplace: () => void;
  onReplaceAll: () => void;
  onClose: () => void;
  onShowReplace: () => void;
};

export function EditorFindReplaceBar({
  mode,
  query,
  replaceWith,
  caseSensitive,
  matchIndex,
  matchCount,
  replaceEnabled,
  onQueryChange,
  onReplaceWithChange,
  onCaseSensitiveChange,
  onFindNext,
  onFindPrev,
  onReplace,
  onReplaceAll,
  onClose,
  onShowReplace,
}: EditorFindReplaceBarProps) {
  const t = useT();
  const findId = useId();
  const replaceId = useId();
  const caseId = useId();
  const findInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    findInputRef.current?.focus();
    findInputRef.current?.select();
  }, []);

  const status =
    query.length === 0
      ? t("writing.find.typeToSearch")
      : matchCount === 0
        ? t("writing.find.noMatches")
        : t("writing.find.matchStatus", {
            current: String(matchIndex + 1),
            total: String(matchCount),
          });

  return (
    <div
      className="editor-find-bar"
      role="search"
      aria-label={t("writing.find.aria")}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="editor-find-bar__row">
        <label className="editor-find-bar__field" htmlFor={findId}>
          <span className="visually-hidden">{t("writing.find.query")}</span>
          <input
            ref={findInputRef}
            id={findId}
            type="text"
            value={query}
            placeholder={t("writing.find.query")}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                if (event.shiftKey) {
                  onFindPrev();
                } else {
                  onFindNext();
                }
              }
            }}
          />
        </label>
        <span className="editor-find-bar__status" aria-live="polite">
          {status}
        </span>
        <div className="editor-find-bar__actions">
          <button
            type="button"
            className="button--quiet button--sm"
            disabled={matchCount === 0}
            onClick={onFindPrev}
            title={t("writing.find.prev")}
            aria-label={t("writing.find.prev")}
          >
            ↑
          </button>
          <button
            type="button"
            className="button--quiet button--sm"
            disabled={matchCount === 0}
            onClick={onFindNext}
            title={t("writing.find.next")}
            aria-label={t("writing.find.next")}
          >
            ↓
          </button>
          {mode === "find" ? (
            <button
              type="button"
              className="button--quiet button--sm"
              onClick={onShowReplace}
            >
              {t("writing.find.showReplace")}
            </button>
          ) : null}
          <button
            type="button"
            className="button--quiet button--sm"
            onClick={onClose}
            aria-label={t("common.close")}
          >
            ×
          </button>
        </div>
      </div>

      {mode === "replace" ? (
        <div className="editor-find-bar__row">
          <label className="editor-find-bar__field" htmlFor={replaceId}>
            <span className="visually-hidden">{t("writing.find.replaceWith")}</span>
            <input
              id={replaceId}
              type="text"
              value={replaceWith}
              disabled={!replaceEnabled}
              placeholder={t("writing.find.replaceWith")}
              onChange={(event) => onReplaceWithChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  onReplace();
                }
              }}
            />
          </label>
          <div className="editor-find-bar__actions">
            <button
              type="button"
              className="button--quiet button--sm"
              disabled={!replaceEnabled || matchCount === 0}
              onClick={onReplace}
            >
              {t("writing.find.replace")}
            </button>
            <button
              type="button"
              className="button--quiet button--sm"
              disabled={!replaceEnabled || matchCount === 0}
              onClick={onReplaceAll}
            >
              {t("writing.find.replaceAll")}
            </button>
          </div>
        </div>
      ) : null}

      <div className="editor-find-bar__options">
        <label className="editor-find-bar__check" htmlFor={caseId}>
          <input
            id={caseId}
            type="checkbox"
            checked={caseSensitive}
            onChange={(event) => onCaseSensitiveChange(event.target.checked)}
          />
          <span>{t("writing.find.caseSensitive")}</span>
        </label>
      </div>
    </div>
  );
}
