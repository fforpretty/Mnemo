import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { DialogBackdrop } from "../../components/DialogBackdrop";
import { AppError } from "../../services/errors";
import {
  searchProject,
  type SearchHit,
} from "../../services/search";
import "./ProjectSearchDialog.css";

const DEBOUNCE_MS = 300;

export type ProjectSearchDialogHandle = {
  /** Focus the keyword field without remounting or clearing query. */
  focusQuery: () => void;
};

type ProjectSearchDialogProps = {
  projectId: string;
  onClose: () => void;
  onSelect: (hit: SearchHit) => void;
};

export const ProjectSearchDialog = forwardRef<
  ProjectSearchDialogHandle,
  ProjectSearchDialogProps
>(function ProjectSearchDialog({ projectId, onClose, onSelect }, ref) {
  const titleId = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const requestIdRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const projectIdRef = useRef(projectId);
  const queryInputRef = useRef<HTMLInputElement>(null);
  projectIdRef.current = projectId;

  useImperativeHandle(ref, () => ({
    focusQuery() {
      queryInputRef.current?.focus();
    },
  }));

  function clearDebounce() {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }

  function invalidateRequests() {
    requestIdRef.current += 1;
    clearDebounce();
  }

  useEffect(() => {
    setQuery("");
    setResults([]);
    setError(null);
    setLoading(false);
    setHasSearched(false);
    requestIdRef.current += 1;
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, [projectId]);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, []);

  function runSearch(rawQuery: string) {
    clearDebounce();

    const trimmed = rawQuery.trim();
    if (!trimmed) {
      invalidateRequests();
      setResults([]);
      setError(null);
      setLoading(false);
      setHasSearched(false);
      return;
    }

    const requestId = ++requestIdRef.current;
    const searchProjectId = projectIdRef.current;
    setLoading(true);
    setError(null);
    setHasSearched(true);

    void (async () => {
      try {
        const hits = await searchProject({
          projectId: searchProjectId,
          query: trimmed,
        });
        if (requestId !== requestIdRef.current) {
          return;
        }
        setResults(hits);
        setLoading(false);
      } catch (err) {
        if (requestId !== requestIdRef.current) {
          return;
        }
        setResults([]);
        setError(formatError(err));
        setLoading(false);
      }
    })();
  }

  function scheduleSearch(rawQuery: string) {
    clearDebounce();
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      runSearch(rawQuery);
    }, DEBOUNCE_MS);
  }

  function handleQueryChange(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.value;
    setQuery(next);

    if (!next.trim()) {
      invalidateRequests();
      setResults([]);
      setError(null);
      setLoading(false);
      setHasSearched(false);
      return;
    }

    scheduleSearch(next);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") {
      return;
    }
    event.preventDefault();
    runSearch(query);
  }

  let body: ReactNode;
  if (error) {
    body = <p className="status status--error">{error}</p>;
  } else if (loading) {
    body = <p className="status">Searching…</p>;
  } else if (!query.trim()) {
    body = <p className="status">Type a keyword to search this project.</p>;
  } else if (hasSearched && results.length === 0) {
    body = <p className="status">No results.</p>;
  } else if (results.length > 0) {
    body = (
      <ul className="project-search-dialog__results">
        {results.map((hit) => (
          <li key={`${hit.kind}:${hit.id}`}>
            <button
              type="button"
              className="project-search-dialog__hit"
              onClick={() => onSelect(hit)}
            >
              <span className="project-search-dialog__hit-kind">
                {hit.kind === "chapter" ? "章节" : "知识"}
              </span>
              <span className="project-search-dialog__hit-main">
                <span className="project-search-dialog__hit-title">
                  {hit.kind === "chapter" ? hit.title : hit.name}
                </span>
                {hit.kind === "knowledge_entry" && hit.summary.trim() ? (
                  <span className="project-search-dialog__hit-subtitle">
                    {hit.summary}
                  </span>
                ) : null}
              </span>
              {hit.matched_fields.length > 0 ? (
                <span className="project-search-dialog__hit-fields">
                  {hit.matched_fields.join(", ")}
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    );
  } else {
    body = <p className="status">Type a keyword to search this project.</p>;
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div
        className="dialog dialog--wide project-search-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="dialog__title">
          Search project
        </h2>

        <label className="field project-search-dialog__query">
          <span>Keyword</span>
          <input
            ref={queryInputRef}
            autoFocus
            data-dialog-initial-focus
            value={query}
            onChange={handleQueryChange}
            onKeyDown={handleKeyDown}
            placeholder="Search chapters and knowledge…"
            aria-label="Search keyword"
          />
        </label>

        <div className="project-search-dialog__body" aria-live="polite">
          {body}
        </div>

        <div className="dialog__actions">
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </DialogBackdrop>
  );
});

function formatError(error: unknown): string {
  if (error instanceof AppError) {
    return `${error.code}: ${error.message}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Unknown error";
}
