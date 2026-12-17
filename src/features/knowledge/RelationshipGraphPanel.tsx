import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import {
  ContextMenu,
  type ContextMenuItem,
} from "../../components/ContextMenu";
import { Switch } from "../../components/Switch";
import { useContextMenu } from "../../components/useContextMenu";
import { useT } from "../../i18n";
import { listProjectRelationshipGraph } from "../../services/relationships";
import type { RelationshipGraphView } from "../../types/relationshipGraph";
import { parseGraphNodeId } from "../../types/relationshipGraph";
import {
  computeGraphWorldSize,
  createRelationshipGraphSimulation,
  snapshotSimulationPrevious,
  type GraphLayout,
  type RelationshipGraphSimulation,
} from "./relationshipGraphLayout";

type RelationshipGraphPanelProps = {
  projectId: string;
  focusEntryId: string | null;
  onOpenEntry: (entryId: string) => void;
  /** Bump after relationship mutations so an open graph reloads without remount. */
  refreshToken?: number;
};

type ViewTransform = {
  scale: number;
  tx: number;
  ty: number;
};

const CLICK_SLOP_PX = 4;
/** Allow zooming out past 1 (world already fits at scale 1) and further in for large worlds. */
const MIN_SCALE = 0.25;
const MAX_SCALE = 4;

type NodeDragState = {
  id: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  moved: boolean;
};

type PanDragState = {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  originTx: number;
  originTy: number;
  moved: boolean;
};

export function RelationshipGraphPanel({
  projectId,
  focusEntryId,
  onOpenEntry,
  refreshToken = 0,
}: RelationshipGraphPanelProps) {
  const t = useT();
  const titleId = useId();
  const suggestSwitchId = useId();
  const canvasRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const simRef = useRef<RelationshipGraphSimulation | null>(null);
  const rafRef = useRef<number | null>(null);
  const viewRef = useRef<ViewTransform>({ scale: 1, tx: 0, ty: 0 });
  const nodeDragRef = useRef<NodeDragState | null>(null);
  const panDragRef = useRef<PanDragState | null>(null);
  const hasGraphRef = useRef(false);

  const [includeSuggestions, setIncludeSuggestions] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [graph, setGraph] = useState<RelationshipGraphView | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 360, height: 320 });
  const [layout, setLayout] = useState<GraphLayout | null>(null);
  const [view, setView] = useState<ViewTransform>({ scale: 1, tx: 0, ty: 0 });
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  /** Neighbor dimming only while this column is focused (or a node is hovered). */
  const [panelActive, setPanelActive] = useState(false);
  const {
    open: menuOpen,
    x: menuX,
    y: menuY,
    openAt: openMenuAt,
    close: closeMenu,
  } = useContextMenu();
  const [menuItems, setMenuItems] = useState<ContextMenuItem[]>([]);

  const stopLoop = useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const publishSnapshot = useCallback(() => {
    const sim = simRef.current;
    if (!sim) {
      setLayout(null);
      return;
    }
    setLayout(sim.getSnapshot());
  }, []);

  const startLoop = useCallback(() => {
    if (rafRef.current != null) {
      return;
    }
    const step = () => {
      const sim = simRef.current;
      if (!sim) {
        rafRef.current = null;
        return;
      }
      const keepGoing = sim.tick();
      publishSnapshot();
      if (keepGoing) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };
    rafRef.current = requestAnimationFrame(step);
  }, [publishSnapshot]);

  const worldSizeFor = useCallback(
    (nodeCount: number, viewport = canvasSize) =>
      computeGraphWorldSize(nodeCount, viewport.width, viewport.height),
    [canvasSize],
  );

  const rebuildSimulation = useCallback(
    (
      nextGraph: RelationshipGraphView,
      viewport: { width: number; height: number },
      mode: "merge" | "reseed",
    ) => {
      const previous =
        mode === "merge" && simRef.current
          ? snapshotSimulationPrevious(simRef.current)
          : null;
      const world = computeGraphWorldSize(
        nextGraph.nodes.length,
        viewport.width,
        viewport.height,
      );
      const sim = createRelationshipGraphSimulation({
        nodes: nextGraph.nodes,
        edges: nextGraph.edges,
        width: world.width,
        height: world.height,
        previous,
        alpha: 1,
      });
      if (mode === "reseed") {
        sim.reseed();
      }
      simRef.current = sim;
      publishSnapshot();
      stopLoop();
      startLoop();
    },
    [publishSnapshot, startLoop, stopLoop],
  );

  useEffect(() => {
    hasGraphRef.current = false;
    setGraph(null);
    simRef.current = null;
    setLayout(null);
  }, [projectId]);

  useEffect(() => {
    let cancelled = false;
    // Soft refresh keeps the current drawing; only first load / project switch
    // shows the loading state to avoid flicker while the panel stays open.
    if (!hasGraphRef.current) {
      setLoading(true);
    }
    setError(null);
    void listProjectRelationshipGraph(projectId, includeSuggestions)
      .then((view) => {
        if (cancelled) {
          return;
        }
        hasGraphRef.current = true;
        setGraph(view);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        hasGraphRef.current = false;
        setError(t("errors.generic"));
        setGraph(null);
        simRef.current = null;
        setLayout(null);
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, includeSuggestions, refreshToken, t]);

  useEffect(() => {
    if (!focusEntryId) {
      return;
    }
    setSelectedNodeId(`knowledge_entry:${focusEntryId}`);
  }, [focusEntryId]);

  useEffect(() => {
    if (!graph) {
      simRef.current = null;
      setLayout(null);
      return;
    }
    rebuildSimulation(graph, canvasSize, "merge");
  }, [graph, rebuildSimulation]); // canvasSize applied on create; resize handled below

  useEffect(() => {
    const sim = simRef.current;
    if (!sim) {
      return;
    }
    const nodeCount = graph?.nodes.length ?? sim.getSnapshot().nodes.length;
    const world = worldSizeFor(nodeCount);
    sim.setSize(world.width, world.height);
    sim.reheat(0.35);
    publishSnapshot();
    startLoop();
  }, [
    canvasSize.width,
    canvasSize.height,
    graph?.nodes.length,
    publishSnapshot,
    startLoop,
    worldSizeFor,
  ]);

  useEffect(() => {
    const node = canvasRef.current;
    if (!node || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) {
        return;
      }
      const width = Math.max(200, Math.floor(entry.contentRect.width));
      const height = Math.max(180, Math.floor(entry.contentRect.height));
      setCanvasSize((prev) =>
        prev.width === width && prev.height === height
          ? prev
          : { width, height },
      );
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => stopLoop(), [stopLoop]);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  function clientToWorld(
    clientX: number,
    clientY: number,
  ): { x: number; y: number } | null {
    const svg = svgRef.current;
    if (!svg) {
      return null;
    }
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return null;
    }
    const v = viewRef.current;
    const layoutW = simRef.current?.getSnapshot().width ?? canvasSize.width;
    const layoutH = simRef.current?.getSnapshot().height ?? canvasSize.height;
    const sx = ((clientX - rect.left) / rect.width) * layoutW;
    const sy = ((clientY - rect.top) / rect.height) * layoutH;
    return {
      x: (sx - v.tx) / v.scale,
      y: (sy - v.ty) / v.scale,
    };
  }

  function handleNodeActivate(nodeId: string) {
    setPanelActive(true);
    setSelectedNodeId(nodeId);
    const parsed = parseGraphNodeId(nodeId);
    if (parsed?.kind === "knowledge_entry") {
      onOpenEntry(parsed.entityId);
    }
  }

  function onNodePointerDown(
    nodeId: string,
    event: ReactPointerEvent<SVGElement>,
  ) {
    if (event.button !== 0) {
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    nodeDragRef.current = {
      id: nodeId,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      moved: false,
    };
    setPanelActive(true);
    setDraggingNodeId(nodeId);
    setSelectedNodeId(nodeId);
  }

  function onNodePointerMove(event: ReactPointerEvent<SVGElement>) {
    const drag = nodeDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    const dist = Math.hypot(
      event.clientX - drag.startClientX,
      event.clientY - drag.startClientY,
    );
    if (dist >= CLICK_SLOP_PX) {
      drag.moved = true;
    }
    if (!drag.moved) {
      return;
    }
    const world = clientToWorld(event.clientX, event.clientY);
    const sim = simRef.current;
    if (!world || !sim) {
      return;
    }
    sim.setPinned(drag.id, world);
    sim.reheat(0.25);
    publishSnapshot();
    startLoop();
  }

  function onNodePointerUp(event: ReactPointerEvent<SVGElement>) {
    const drag = nodeDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Capture may already be released.
    }
    const wasClick = !drag.moved;
    const nodeId = drag.id;
    nodeDragRef.current = null;
    setDraggingNodeId(null);
    if (wasClick) {
      handleNodeActivate(nodeId);
    }
  }

  function unpinNode(nodeId: string) {
    const sim = simRef.current;
    if (!sim) {
      return;
    }
    sim.setPinned(nodeId, null);
    sim.reheat(0.55);
    publishSnapshot();
    startLoop();
  }

  function onNodeDoubleClick(
    nodeId: string,
    event: React.MouseEvent<SVGElement>,
  ) {
    event.stopPropagation();
    event.preventDefault();
    unpinNode(nodeId);
  }

  function onNodeContextMenu(
    nodeId: string,
    pinned: boolean,
    event: React.MouseEvent<SVGElement>,
  ) {
    event.stopPropagation();
    if (!pinned) {
      event.preventDefault();
      return;
    }
    setMenuItems([
      {
        id: "unpin",
        label: t("knowledge.graph.unpin"),
        onSelect: () => unpinNode(nodeId),
      },
    ]);
    openMenuAt(event);
  }

  function onCanvasPointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.button !== 0) {
      return;
    }
    const target = event.target as Element;
    if (target.closest(".relationship-graph-panel__node")) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    panDragRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      originTx: viewRef.current.tx,
      originTy: viewRef.current.ty,
      moved: false,
    };
    setPanelActive(true);
    setIsPanning(true);
  }

  function onCanvasPointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const pan = panDragRef.current;
    if (!pan || pan.pointerId !== event.pointerId) {
      return;
    }
    const dist = Math.hypot(
      event.clientX - pan.startClientX,
      event.clientY - pan.startClientY,
    );
    if (dist >= CLICK_SLOP_PX) {
      pan.moved = true;
    }
    if (!pan.moved) {
      return;
    }
    const svg = svgRef.current;
    if (!svg) {
      return;
    }
    const rect = svg.getBoundingClientRect();
    const layoutW = layout?.width ?? canvasSize.width;
    const layoutH = layout?.height ?? canvasSize.height;
    const dx =
      ((event.clientX - pan.startClientX) / Math.max(rect.width, 1)) * layoutW;
    const dy =
      ((event.clientY - pan.startClientY) / Math.max(rect.height, 1)) *
      layoutH;
    const next = {
      scale: viewRef.current.scale,
      tx: pan.originTx + dx,
      ty: pan.originTy + dy,
    };
    viewRef.current = next;
    setView(next);
  }

  function onCanvasPointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    const pan = panDragRef.current;
    if (!pan || pan.pointerId !== event.pointerId) {
      return;
    }
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    const wasClick = !pan.moved;
    panDragRef.current = null;
    setIsPanning(false);
    if (wasClick) {
      setSelectedNodeId(null);
      setHoveredNodeId(null);
      const active = document.activeElement;
      if (
        active instanceof SVGElement &&
        event.currentTarget.contains(active)
      ) {
        active.blur();
      }
    }
  }

  function onCanvasWheel(event: ReactWheelEvent<SVGSVGElement>) {
    event.preventDefault();
    const world = clientToWorld(event.clientX, event.clientY);
    if (!world) {
      return;
    }
    const v = viewRef.current;
    const factor = event.deltaY < 0 ? 1.08 : 1 / 1.08;
    const nextScale = Math.min(
      MAX_SCALE,
      Math.max(MIN_SCALE, v.scale * factor),
    );
    // Keep world point under cursor stable.
    const next = {
      scale: nextScale,
      tx: world.x * v.scale + v.tx - world.x * nextScale,
      ty: world.y * v.scale + v.ty - world.y * nextScale,
    };
    viewRef.current = next;
    setView(next);
  }

  function handleRelayout() {
    if (!graph) {
      return;
    }
    setView({ scale: 1, tx: 0, ty: 0 });
    viewRef.current = { scale: 1, tx: 0, ty: 0 };
    rebuildSimulation(graph, canvasSize, "reseed");
  }

  const hasNodes = layout != null && layout.nodes.length > 0;
  // Keep selection ring from focusEntryId, but dim neighbors only while
  // interacting with this column (hover or panel focus).
  const dimFocusNodeId =
    hoveredNodeId ?? (panelActive ? selectedNodeId : null);
  const neighborIds = (() => {
    if (!layout || !dimFocusNodeId) {
      return null;
    }
    if (!layout.nodes.some((node) => node.id === dimFocusNodeId)) {
      return null;
    }
    const set = new Set<string>([dimFocusNodeId]);
    for (const edge of layout.edges) {
      if (
        edge.source_id === dimFocusNodeId ||
        edge.target_id === dimFocusNodeId
      ) {
        set.add(edge.source_id);
        set.add(edge.target_id);
      }
    }
    return set;
  })();

  function deactivatePanelIfLeft(
    currentTarget: HTMLElement,
    next: EventTarget | null,
  ) {
    if (nodeDragRef.current || panDragRef.current) {
      return;
    }
    if (next instanceof Node && currentTarget.contains(next)) {
      return;
    }
    const active = document.activeElement;
    if (active instanceof Node && currentTarget.contains(active)) {
      return;
    }
    setPanelActive(false);
    setHoveredNodeId(null);
  }

  function onPanelFocusCapture() {
    setPanelActive(true);
  }

  function onPanelBlurCapture(event: ReactFocusEvent<HTMLElement>) {
    deactivatePanelIfLeft(event.currentTarget, event.relatedTarget);
  }

  function onPanelPointerLeave(event: ReactPointerEvent<HTMLElement>) {
    deactivatePanelIfLeft(event.currentTarget, event.relatedTarget);
  }

  return (
    <section
      className="panel relationship-graph-panel"
      aria-labelledby={titleId}
      aria-label={t("knowledge.workspace.aria.graph")}
      onFocusCapture={onPanelFocusCapture}
      onBlurCapture={onPanelBlurCapture}
      onPointerLeave={onPanelPointerLeave}
    >
      <header className="relationship-graph-panel__header">
        <h3 id={titleId} className="rail-title">
          {t("knowledge.graph.title")}
        </h3>
        <div className="relationship-graph-panel__controls">
          <label
            className="relationship-graph-panel__toggle"
            htmlFor={suggestSwitchId}
          >
            <span>{t("knowledge.graph.includeSuggestions")}</span>
            <Switch
              id={suggestSwitchId}
              checked={includeSuggestions}
              onCheckedChange={setIncludeSuggestions}
            />
          </label>
          <button
            type="button"
            className="button--ghost button--sm"
            disabled={!hasNodes}
            onClick={handleRelayout}
          >
            {t("knowledge.graph.relayout")}
          </button>
        </div>
      </header>

      {loading ? <p className="status">{t("knowledge.graph.loading")}</p> : null}
      {error ? <p className="status status--error">{error}</p> : null}

      {!loading && !error && layout && layout.nodes.length === 0 ? (
        <p className="relationship-graph-panel__empty">
          {t("knowledge.graph.empty")}
        </p>
      ) : null}

      {!loading && !error && hasNodes ? (
        <div className="relationship-graph-panel__body">
          <div ref={canvasRef} className="relationship-graph-panel__canvas">
            <svg
              ref={svgRef}
              className={
                isPanning
                  ? "relationship-graph-panel__svg is-panning"
                  : "relationship-graph-panel__svg"
              }
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              width="100%"
              height="100%"
              role="img"
              aria-label={t("knowledge.graph.aria")}
              onPointerDown={onCanvasPointerDown}
              onPointerMove={onCanvasPointerMove}
              onPointerUp={onCanvasPointerUp}
              onPointerCancel={onCanvasPointerUp}
              onWheel={onCanvasWheel}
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
              <g
                transform={`translate(${view.tx} ${view.ty}) scale(${view.scale})`}
              >
                {layout.edges.map((edge) => {
                  const incident =
                    dimFocusNodeId != null &&
                    (edge.source_id === dimFocusNodeId ||
                      edge.target_id === dimFocusNodeId);
                  const dimmed = neighborIds != null && !incident;
                  const linkClass = [
                    "relationship-graph-panel__link",
                    edge.status === "suggested"
                      ? "relationship-graph-panel__link--suggested"
                      : null,
                    incident ? "relationship-graph-panel__link--active" : null,
                    dimmed ? "relationship-graph-panel__link--dim" : null,
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    <g key={edge.id} className="relationship-graph-panel__edge">
                      <path
                        d={edge.path}
                        className={linkClass}
                        markerEnd={
                          dimmed ? undefined : "url(#rel-graph-arrow)"
                        }
                      />
                      <title>{edge.relationship_type}</title>
                    </g>
                  );
                })}
                {layout.nodes.map((node) => {
                  const isSelected = node.id === selectedNodeId;
                  const isChapter = node.kind === "chapter";
                  const isPinned = Boolean(node.pinned);
                  const isDragging = draggingNodeId === node.id;
                  const isDimmed =
                    neighborIds != null && !neighborIds.has(node.id);
                  const classNames = [
                    "relationship-graph-panel__node",
                    isSelected ? "relationship-graph-panel__node--selected" : null,
                    isPinned ? "relationship-graph-panel__node--pinned" : null,
                    isDragging ? "relationship-graph-panel__node--dragging" : null,
                    isDimmed ? "relationship-graph-panel__node--dim" : null,
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    <g
                      key={node.id}
                      className={classNames}
                      transform={`translate(${node.x}, ${node.y})`}
                      onPointerEnter={() => setHoveredNodeId(node.id)}
                      onPointerLeave={() =>
                        setHoveredNodeId((prev) =>
                          prev === node.id ? null : prev,
                        )
                      }
                    >
                      <title>
                        {isChapter
                          ? t("knowledge.graph.kind.chapter")
                          : t("knowledge.graph.kind.entry")}
                        : {node.label}
                        {isPinned
                          ? ` · ${t("knowledge.graph.pinnedHint")}`
                          : ""}
                      </title>
                      {isChapter ? (
                        <rect
                          x={-14}
                          y={-14}
                          width={28}
                          height={28}
                          rx={4}
                          className="relationship-graph-panel__shape relationship-graph-panel__shape--chapter"
                          tabIndex={0}
                          role="button"
                          aria-label={node.label}
                          onPointerDown={(event) =>
                            onNodePointerDown(node.id, event)
                          }
                          onPointerMove={onNodePointerMove}
                          onPointerUp={onNodePointerUp}
                          onPointerCancel={onNodePointerUp}
                          onDoubleClick={(event) =>
                            onNodeDoubleClick(node.id, event)
                          }
                          onContextMenu={(event) =>
                            onNodeContextMenu(node.id, isPinned, event)
                          }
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
                          className="relationship-graph-panel__shape relationship-graph-panel__shape--entry"
                          tabIndex={0}
                          role="button"
                          aria-label={node.label}
                          onPointerDown={(event) =>
                            onNodePointerDown(node.id, event)
                          }
                          onPointerMove={onNodePointerMove}
                          onPointerUp={onNodePointerUp}
                          onPointerCancel={onNodePointerUp}
                          onDoubleClick={(event) =>
                            onNodeDoubleClick(node.id, event)
                          }
                          onContextMenu={(event) =>
                            onNodeContextMenu(node.id, isPinned, event)
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              handleNodeActivate(node.id);
                            }
                          }}
                        />
                      )}
                      {isPinned ? (
                        <circle
                          className="relationship-graph-panel__pin-dot"
                          r={3}
                          cx={10}
                          cy={-10}
                        />
                      ) : null}
                      <text
                        y={28}
                        textAnchor="middle"
                        className="relationship-graph-panel__label"
                      >
                        {node.label.length > 14
                          ? `${node.label.slice(0, 13)}…`
                          : node.label}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>

          <div className="relationship-graph-panel__legend" aria-hidden="true">
            <span className="relationship-graph-panel__legend-item">
              <span className="relationship-graph-panel__legend-dot relationship-graph-panel__legend-dot--entry" />
              {t("knowledge.graph.kind.entry")}
            </span>
            <span className="relationship-graph-panel__legend-item">
              <span className="relationship-graph-panel__legend-dot relationship-graph-panel__legend-dot--chapter" />
              {t("knowledge.graph.kind.chapter")}
            </span>
            <span className="relationship-graph-panel__legend-item">
              <span className="relationship-graph-panel__legend-line" />
              {t("knowledge.graph.edge.formal")}
            </span>
            <span className="relationship-graph-panel__legend-item">
              <span className="relationship-graph-panel__legend-line relationship-graph-panel__legend-line--suggested" />
              {t("knowledge.graph.edge.suggested")}
            </span>
          </div>

          <div
            className="relationship-graph-panel__list"
            aria-label={t("knowledge.graph.listAria")}
          >
            <p className="relationship-graph-panel__list-title">
              {t("knowledge.graph.listTitle")}
            </p>
            <ul className="relationship-graph-panel__list-items">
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
                      <span className="relationship-graph-panel__badge">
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

      <ContextMenu
        open={menuOpen}
        x={menuX}
        y={menuY}
        items={menuItems}
        onClose={closeMenu}
        ariaLabel={t("knowledge.graph.title")}
      />
    </section>
  );
}
