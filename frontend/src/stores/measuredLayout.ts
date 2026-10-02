// SPDX-License-Identifier: AGPL-3.0-or-later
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
 * Lot 3: after the reveal a node may GROW (a badge appears) — `relayoutIfRowsChanged` moves the
 * rows only when the per-row heights really change (a reposition never does → no loop), and
 * settled nodes carry a class that gives them a short transform transition (they slide, no flash).
 */
import type { Node, Edge } from 'reactflow';
import { applyCenteredLayout, nodeLayer } from './canvasBuildNodes';
import { layoutMetrics, rowHeightsFrom, DEFAULT_ROW_HEIGHTS } from './layoutMetrics';

/** Class of a node that has been revealed at least one frame ago: it may animate its moves (see index.css). */
export const SETTLED_CLASS = 'canvas-settled';

export interface NodeSize { width: number; height: number }
export type HeightCache = Map<string, NodeSize>;

const measured = (n: { width?: number | null; height?: number | null }): n is Node & NodeSize =>
  typeof n.width === 'number' && n.width > 0 && typeof n.height === 'number' && n.height > 0;

/** Remember every measured node (id → size). Returns the same Map, mutated. */
export function rememberSizes(nodes: readonly Node[], cache: HeightCache): HeightCache {
  for (const n of nodes) if (measured(n)) cache.set(n.id, { width: n.width, height: n.height });
  return cache;
}

export interface Seeded { nodes: Node[]; edges: Edge[]; pending: Set<string>; rowHeights: number[] }

const withClass = (n: Node): Node => (n.className?.split(' ').includes(SETTLED_CLASS) ? n : { ...n, className: [n.className, SETTLED_CLASS].filter(Boolean).join(' ') });
/** Every node settled (called one frame after a reveal, so the reveal itself never animates). */
export function settle(nodes: Node[]): Node[] { return nodes.map(withClass); }
export const allSettled = (nodes: readonly Node[]): boolean => nodes.every(n => n.className?.split(' ').includes(SETTLED_CLASS));
export const rowsEqual = (a: readonly number[] | null, b: readonly number[]): boolean => a !== null && a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * Rebuilt nodes carry no size: give known ones their cached size (so React Flow keeps them
 * initialized), hide unknown ones and their edges, lay everything out with the best heights
 * available (cached, defaults for the rest).
 */
export function seedFromCache(nodes: Node[], edges: Edge[], cache: HeightCache): Seeded {
  const pending = new Set<string>();
  const seeded = nodes.map(n => {
    const size = cache.get(n.id);
    if (size) return withClass({ ...n, width: size.width, height: size.height }); // was visible before: may animate
    pending.add(n.id);
    return { ...n, style: { ...(n.style ?? {}), visibility: 'hidden' as const } };
  });
  const seededEdges = edges.map(e => (pending.has(e.source) || pending.has(e.target) ? { ...e, hidden: true } : e));
  const rowHeights = rowHeightsFrom(seeded, nodeLayer, DEFAULT_ROW_HEIGHTS);
  applyCenteredLayout(seeded, seededEdges, layoutMetrics(rowHeights));
  return { nodes: seeded, edges: seededEdges, pending, rowHeights };
}

/** True when every pending node has been measured (height on the node). */
export function allMeasured(nodes: readonly Node[], pending: ReadonlySet<string>): boolean {
  if (pending.size === 0) return true;
  const byId = new Map(nodes.map(n => [n.id, n]));
  for (const id of pending) { const n = byId.get(id); if (!n || !measured(n)) return false; }
  return true;
}

/** Final layout from the real heights, everything visible. One object graph → one set(). */
export function reveal(nodes: Node[], edges: Edge[], cache: HeightCache): { nodes: Node[]; edges: Edge[]; rowHeights: number[] } {
  rememberSizes(nodes, cache);
  const shown = nodes.map(n => {
    if (!n.style || !('visibility' in n.style)) return { ...n };
    const style: Record<string, unknown> = { ...n.style };
    delete style.visibility;
    return { ...n, style };
  });
  const shownEdges = edges.map(e => (e.hidden ? { ...e, hidden: false } : e));
  const rowHeights = rowHeightsFrom(shown, nodeLayer, DEFAULT_ROW_HEIGHTS);
  applyCenteredLayout(shown, shownEdges, layoutMetrics(rowHeights));
  return { nodes: shown, edges: shownEdges, rowHeights };
}

/**
 * Lot 3 — after the reveal, a measured node changed size (React Flow "dimensions" change,
 * already applied to `nodes`). Returns the repositioned graph when the per-row heights differ
 * from the last applied ones, null otherwise. Positions never feed back into heights → no loop.
 */
export function relayoutIfRowsChanged(nodes: Node[], edges: Edge[], applied: readonly number[] | null): { nodes: Node[]; edges: Edge[]; rowHeights: number[] } | null {
  const rowHeights = rowHeightsFrom(nodes, nodeLayer, DEFAULT_ROW_HEIGHTS);
  if (rowsEqual(applied, rowHeights)) return null;
  const moved = nodes.map(n => ({ ...n }));
  const movedEdges = edges.map(e => ({ ...e }));
  applyCenteredLayout(moved, movedEdges, layoutMetrics(rowHeights));
  return { nodes: moved, edges: movedEdges, rowHeights };
}
