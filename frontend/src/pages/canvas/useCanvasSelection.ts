/**
 * Canvas — what is selected (one container node OR one edge, never both) and the element the
 * popover is anchored to: the node's DOM wrapper (`.react-flow__node[data-id]`), or a virtual
 * element at the click point for an edge (an edge's box spans its whole path, the click point
 * is what "near the edge" means). `close` serves pane click, pan/zoom and dismissal alike.
 */
import { useCallback, useState } from 'react';
import type { Node, Edge } from 'reactflow';
import type { ReferenceType, VirtualElement } from '@floating-ui/react';
import { statsSelectionFor, type StatsSelection } from './nodeStats';
import { flowSelectionFor, type EdgeFlowSelection } from '../../stores/canvasEdgeFlow';

export interface Anchored<T> { sel: T; anchor: ReferenceType }
type ClickLike = { clientX: number; clientY: number; currentTarget?: unknown };

export function pointAnchor(e: ClickLike): VirtualElement {
  const { clientX: x, clientY: y } = e;
  const el = e.currentTarget instanceof Element ? e.currentTarget : undefined;
  return { getBoundingClientRect: () => ({ x, y, width: 0, height: 0, top: y, left: x, right: x, bottom: y }), contextElement: el };
}

const escapeAttr = (id: string) => (typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(id) : id.replace(/["\\]/g, '\\$&'));

export function nodeAnchor(e: ClickLike, nodeId: string): ReferenceType {
  const wrapper = typeof document !== 'undefined' ? document.querySelector(`.react-flow__node[data-id="${escapeAttr(nodeId)}"]`) : null;
  if (wrapper) return wrapper;
  return e.currentTarget instanceof Element ? e.currentTarget : pointAnchor(e);
}

export function useCanvasSelection() {
  const [stats, setStats] = useState<Anchored<StatsSelection> | null>(null);
  const [flow, setFlow] = useState<Anchored<EdgeFlowSelection> | null>(null);

  const onNodeClick = useCallback((e: React.MouseEvent, node: Node) => {
    const sel = statsSelectionFor(node as { type?: string; data: Record<string, unknown> });
    setStats(sel ? { sel, anchor: nodeAnchor(e, node.id) } : null);
    if (sel) setFlow(null);
  }, []);
  const onEdgeClick = useCallback((e: React.MouseEvent, edge: Edge) => {
    const sel = flowSelectionFor(edge);
    setFlow(sel ? { sel, anchor: pointAnchor(e) } : null);
    if (sel) setStats(null);
  }, []);
  const close = useCallback(() => { setStats(null); setFlow(null); }, []);

  return { stats, flow, onNodeClick, onEdgeClick, close };
}
