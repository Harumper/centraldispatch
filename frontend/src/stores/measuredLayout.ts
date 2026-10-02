/**
 * Canvas layout Lot 2 — the measure dance, PURE part. React Flow 11 measures a rendered node
 * and reports node.width / node.height through "dimensions" changes (applied by the store's
 * onNodesChange). Flow:
 *   seed  : nodes whose size is already known (cache by id) get width/height back and a final
 *           position; brand-new nodes are hidden (visibility:hidden — never display:none or the
 *           RF `hidden` flag, which skip measurement) with the edges touching them;
 *   reveal: once every pending node has a height, relayout everything with the real row heights
 *           (tallest node per layer) and unhide, in ONE state update → no flash.
 * The cache is what keeps the 60 s refetch (which rebuilds every node object) from re-hiding.
 */
import type { Node, Edge } from 'reactflow';
import { applyCenteredLayout, nodeLayer } from './canvasBuildNodes';
import { layoutMetrics, rowHeightsFrom, DEFAULT_ROW_HEIGHTS } from './layoutMetrics';

export interface NodeSize { width: number; height: number }
export type HeightCache = Map<string, NodeSize>;

const measured = (n: { width?: number | null; height?: number | null }): n is Node & NodeSize =>
  typeof n.width === 'number' && n.width > 0 && typeof n.height === 'number' && n.height > 0;

/** Remember every measured node (id → size). Returns the same Map, mutated. */
export function rememberSizes(nodes: readonly Node[], cache: HeightCache): HeightCache {
  for (const n of nodes) if (measured(n)) cache.set(n.id, { width: n.width, height: n.height });
  return cache;
}

export interface Seeded { nodes: Node[]; edges: Edge[]; pending: Set<string> }

/**
 * Rebuilt nodes carry no size: give known ones their cached size (so React Flow keeps them
 * initialized), hide unknown ones and their edges, lay everything out with the best heights
 * available (cached, defaults for the rest).
 */
export function seedFromCache(nodes: Node[], edges: Edge[], cache: HeightCache): Seeded {
  const pending = new Set<string>();
  const seeded = nodes.map(n => {
    const size = cache.get(n.id);
    if (size) return { ...n, width: size.width, height: size.height };
    pending.add(n.id);
    return { ...n, style: { ...(n.style ?? {}), visibility: 'hidden' as const } };
  });
  const seededEdges = edges.map(e => (pending.has(e.source) || pending.has(e.target) ? { ...e, hidden: true } : e));
  applyCenteredLayout(seeded, seededEdges, layoutMetrics(rowHeightsFrom(seeded, nodeLayer, DEFAULT_ROW_HEIGHTS)));
  return { nodes: seeded, edges: seededEdges, pending };
}

/** True when every pending node has been measured (height on the node). */
export function allMeasured(nodes: readonly Node[], pending: ReadonlySet<string>): boolean {
  if (pending.size === 0) return true;
  const byId = new Map(nodes.map(n => [n.id, n]));
  for (const id of pending) { const n = byId.get(id); if (!n || !measured(n)) return false; }
  return true;
}

/** Final layout from the real heights, everything visible. One object graph → one set(). */
export function reveal(nodes: Node[], edges: Edge[], cache: HeightCache): { nodes: Node[]; edges: Edge[] } {
  rememberSizes(nodes, cache);
  const shown = nodes.map(n => {
    if (!n.style || !('visibility' in n.style)) return { ...n };
    const style: Record<string, unknown> = { ...n.style };
    delete style.visibility;
    return { ...n, style };
  });
  const shownEdges = edges.map(e => (e.hidden ? { ...e, hidden: false } : e));
  applyCenteredLayout(shown, shownEdges, layoutMetrics(rowHeightsFrom(shown, nodeLayer, DEFAULT_ROW_HEIGHTS)));
  return { nodes: shown, edges: shownEdges };
}
