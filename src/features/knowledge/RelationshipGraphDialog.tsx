import { useEffect, useId, useMemo, useState } from "react";
import { DialogBackdrop } from "../../components/DialogBackdrop";
import { Switch } from "../../components/Switch";
import { useT } from "../../i18n";
import { listProjectRelationshipGraph } from "../../services/relationships";
import type { RelationshipGraphView } from "../../types/relationshipGraph";
import { parseGraphNodeId } from "../../types/relationshipGraph";
import { layoutRelationshipGraph } from "./relationshipGraphLayout";

type RelationshipGraphDialogProps = {
  projectId: string;
  focusEntryId: string | null;
  onClose: () => void;
  onOpenEntry: (entryId: string) => void;
};

export function RelationshipGraphDialog({
  projectId,
  focusEntryId,
  onClose,
  onOpenEntry,
}: RelationshipGraphDialogProps) {
  const t = useT();
  const titleId = useId();
  const suggestSwitchId = useId();
  const [includeSuggestions, setIncludeSuggestions] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [graph, setGraph] = useState<RelationshipGraphView | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void listProjectRelationshipGraph(projectId, includeSuggestions)
      .then((view) => {
        if (cancelled) {
          return;
        }
        setGraph(view);
        if (focusEntryId) {
          setSelectedNodeId(`knowledge_entry:${focusEntryId}`);
        }
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setError(t("errors.generic"));
        setGraph(null);
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, includeSuggestions, focusEntryId, t]);

  const layout = useMemo(() => {
    if (!graph) {
      return null;
    }
    return layoutRelationshipGraph(graph.nodes, graph.edges, {
      width: 760,
      height: 480,
    });
  }, [graph]);

  const focusNodeId = focusEntryId
    ? `knowledge_entry:${focusEntryId}`
    : null;

  function handleNodeActivate(nodeId: string) {
    setSelectedNodeId(nodeId);
    const parsed = parseGraphNodeId(nodeId);
    if (parsed?.kind === "knowledge_entry") {
      onOpenEntry(parsed.entityId);
    }
  }

  return (
    <DialogBackdrop onClose={onClose} closeOnBackdropClick>
      <div
        className="dialog relationship-graph-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="relationship-graph-dialog__header">
          <h2 id={titleId} className="dialog__title">
            {t("knowledge.graph.title")}
          </h2>
          <div className="relationship-graph-dialog__controls">
            <label
              className="relationship-graph-dialog__toggle"
              htmlFor={suggestSwitchId}
            >
              <span>{t("knowledge.graph.includeSuggestions")}</span>
              <Switch
                id={suggestSwitchId}
                checked={includeSuggestions}
                onCheckedChange={setIncludeSuggestions}
              />
            </label>
            <button type="button" className="button--ghost" onClick={onClose}>
              {t("common.close")}
            </button>
          </div>
        </header>

        <p className="relationship-graph-dialog__hint">
          {t("knowledge.graph.hint")}
        </p>

        {loading ? <p className="status">{t("knowledge.graph.loading")}</p> : null}
        {error ? <p className="status status--error">{error}</p> : null}

        {!loading && !error && layout && layout.nodes.length === 0 ? (
          <p className="relationship-graph-dialog__empty">
            {t("knowledge.graph.empty")}
          </p>
        ) : null}

        {!loading && !error && layout && layout.nodes.length > 0 ? (
          <div className="relationship-graph-dialog__body">
            <svg
              className="relationship-graph-dialog__svg"
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              role="img"
              aria-label={t("knowledge.graph.aria")}
            >
              <defs>
                <marker
                  id="rel-graph-arrow"
                  viewBox="0 0 10 10"
                  refX="18"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
                </marker>
              </defs>
              {layout.edges.map((edge) => (
                <g key={edge.id} className="relationship-graph-dialog__edge">
                  <line
                    x1={edge.x1}
                    y1={edge.y1}
                    x2={edge.x2}
                    y2={edge.y2}
                    className={
                      edge.status === "suggested"
                        ? "relationship-graph-dialog__link relationship-graph-dialog__link--suggested"
                        : "relationship-graph-dialog__link"
                    }
                    markerEnd="url(#rel-graph-arrow)"
                  />
                  <title>{edge.relationship_type}</title>
                </g>
              ))}
              {layout.nodes.map((node) => {
                const isFocus = node.id === focusNodeId;
                const isSelected = node.id === selectedNodeId;
                const isChapter = node.kind === "chapter";
                return (
                  <g
                    key={node.id}
                    className={
                      isSelected
                        ? "relationship-graph-dialog__node relationship-graph-dialog__node--selected"
                        : isFocus
                          ? "relationship-graph-dialog__node relationship-graph-dialog__node--focus"
                          : "relationship-graph-dialog__node"
                    }
                    transform={`translate(${node.x}, ${node.y})`}
                  >
                    <title>
                      {isChapter
                        ? t("knowledge.graph.kind.chapter")
                        : t("knowledge.graph.kind.entry")}
                      : {node.label}
                    </title>
                    {isChapter ? (
                      <rect
                        x={-14}
                        y={-14}
                        width={28}
                        height={28}
                        rx={4}
                        className="relationship-graph-dialog__shape relationship-graph-dialog__shape--chapter"
                        tabIndex={0}
                        role="button"
                        aria-label={node.label}
                        onClick={() => handleNodeActivate(node.id)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            handleNodeActivate(node.id);
                          }
                        }}
                      />
                    ) : (
                      <circle
                        r={14}
                        className="relationship-graph-dialog__shape relationship-graph-dialog__shape--entry"
                        tabIndex={0}
                        role="button"
                        aria-label={node.label}
                        onClick={() => handleNodeActivate(node.id)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            handleNodeActivate(node.id);
                          }
                        }}
                      />
                    )}
                    <text
                      y={28}
                      textAnchor="middle"
                      className="relationship-graph-dialog__label"
                    >
                      {node.label.length > 14
                        ? `${node.label.slice(0, 13)}…`
                        : node.label}
                    </text>
                  </g>
                );
              })}
            </svg>

            <div className="relationship-graph-dialog__legend" aria-hidden="true">
              <span className="relationship-graph-dialog__legend-item">
                <span className="relationship-graph-dialog__legend-dot relationship-graph-dialog__legend-dot--entry" />
                {t("knowledge.graph.kind.entry")}
              </span>
              <span className="relationship-graph-dialog__legend-item">
                <span className="relationship-graph-dialog__legend-dot relationship-graph-dialog__legend-dot--chapter" />
                {t("knowledge.graph.kind.chapter")}
              </span>
              <span className="relationship-graph-dialog__legend-item">
                <span className="relationship-graph-dialog__legend-line" />
                {t("knowledge.graph.edge.formal")}
              </span>
              <span className="relationship-graph-dialog__legend-item">
                <span className="relationship-graph-dialog__legend-line relationship-graph-dialog__legend-line--suggested" />
                {t("knowledge.graph.edge.suggested")}
              </span>
            </div>

            <div
              className="relationship-graph-dialog__list"
              aria-label={t("knowledge.graph.listAria")}
            >
              <p className="relationship-graph-dialog__list-title">
                {t("knowledge.graph.listTitle")}
              </p>
              <ul className="relationship-graph-dialog__list-items">
                {layout.edges.map((edge) => {
                  const source =
                    graph?.nodes.find((n) => n.id === edge.source_id)?.label ??
                    edge.source_id;
                  const target =
                    graph?.nodes.find((n) => n.id === edge.target_id)?.label ??
                    edge.target_id;
                  return (
                    <li key={edge.id}>
                      <span>
                        {source} —{edge.relationship_type}→ {target}
                      </span>
                      {edge.status === "suggested" ? (
                        <span className="relationship-graph-dialog__badge">
                          {t("knowledge.graph.edge.suggested")}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        ) : null}
      </div>
    </DialogBackdrop>
  );
}
