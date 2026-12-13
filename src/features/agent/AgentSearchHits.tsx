import { useT } from "../../i18n";
import type { SearchHit } from "../../services/search";
import {
  formatSearchMatchedFields,
  searchKindLabel,
} from "../search/searchLabels";

type AgentSearchHitsProps = {
  query: string;
  loading: boolean;
  error: unknown | null;
  hasSearched: boolean;
  results: SearchHit[];
  formatError: (error: unknown) => string;
  onSelect: (hit: SearchHit) => void;
};

export function AgentSearchHits({
  query,
  loading,
  error,
  hasSearched,
  results,
  formatError,
  onSelect,
}: AgentSearchHitsProps) {
  const t = useT();

  if (error != null) {
    return <p className="status status--error">{formatError(error)}</p>;
  }
  if (loading) {
    return <p className="status">{t("search.loading")}</p>;
  }
  if (!query.trim()) {
    return null;
  }
  if (hasSearched && results.length === 0) {
    return <p className="status">{t("search.empty")}</p>;
  }
  if (results.length === 0) {
    return null;
  }

  return (
    <section className="agent-workspace__section" aria-label={t("search.title")}>
      <h3 className="agent-workspace__section-title">{t("search.title")}</h3>
      <ul className="agent-workspace__hit-list">
        {results.map((hit) => (
          <li key={`${hit.kind}:${hit.id}`}>
            <button
              type="button"
              className="agent-workspace__hit"
              onClick={() => onSelect(hit)}
            >
              <span className="agent-workspace__hit-kind">
                {searchKindLabel(hit.kind)}
              </span>
              <span className="agent-workspace__hit-main">
                <span className="agent-workspace__hit-title">
                  {hit.kind === "chapter" ? hit.title : hit.name}
                </span>
                {hit.kind === "knowledge_entry" && hit.summary.trim() ? (
                  <span className="agent-workspace__hit-subtitle">
                    {hit.summary}
                  </span>
                ) : null}
              </span>
              {hit.matched_fields.length > 0 ? (
                <span className="agent-workspace__hit-fields">
                  {formatSearchMatchedFields(hit.matched_fields)}
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
