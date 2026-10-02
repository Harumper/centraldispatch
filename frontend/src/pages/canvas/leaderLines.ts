// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas A2 — leader line geometry, PURE. A line joins the border point of a detail window
 * nearest to its element with the element's screen position: the centre of a node's DOM wrapper
 * (zoom and layout moves included), or the remembered click point of an edge projected from
 * flow coordinates. Everything is expressed in the canvas container's coordinate space, where
 * the overlay <svg> and the windows live.
 */
import type { Rect, CanvasWindowState, WindowSource } from './useCanvasWindows';

export interface Pt { x: number; y: number }
export interface LeaderLine { id: string; d: string; start: Pt; end: Pt }
export interface Box { x: number; y: number; width: number; height: number }

export interface GeometryDeps {
  /** Screen rect of a node's wrapper (`.react-flow__node[data-id]`), null when not rendered. */
  nodeRect: (nodeId: string) => Rect | null;
  /** React Flow 11 `flowToScreenPosition`. */
  flowToScreen: (p: Pt) => Pt;
  /** Screen rect of the canvas container (origin of the overlay). */
  container: Rect;
  /** Screen rect of the window element, null before first paint. */
  windowRect: (id: string) => Rect | null;
}

/** Element position in container coordinates, or null when it is not on the canvas (filtered view). */
export function anchorPoint(source: WindowSource, deps: GeometryDeps): Pt | null {
  if (source.kind === 'node') {
    const r = deps.nodeRect(source.nodeId);
    if (!r) return null;
    return { x: r.left + r.width / 2 - deps.container.left, y: r.top + r.height / 2 - deps.container.top };
  }
  const p = deps.flowToScreen({ x: source.x, y: source.y });
  return { x: p.x - deps.container.left, y: p.y - deps.container.top };
}

/** Border point of `box` nearest to `target`; null when the target lies inside the box (the window covers its element). */
export function nearestBorderPoint(box: Box, target: Pt): Pt | null {
  const inside = target.x >= box.x && target.x <= box.x + box.width && target.y >= box.y && target.y <= box.y + box.height;
  if (inside) return null;
  return { x: clamp(target.x, box.x, box.x + box.width), y: clamp(target.y, box.y, box.y + box.height) };
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function leaderPath(start: Pt, end: Pt): string {
  return `M ${r1(start.x)} ${r1(start.y)} L ${r1(end.x)} ${r1(end.y)}`;
}
const r1 = (n: number) => Math.round(n * 10) / 10;

/** One line per window whose element is on screen and not covered by the window itself. */
export function computeLeaderLines(windows: readonly CanvasWindowState[], deps: GeometryDeps): LeaderLine[] {
  const out: LeaderLine[] = [];
  for (const w of windows) {
    const end = anchorPoint(w.source, deps);
    if (!end) continue;
    const wr = deps.windowRect(w.id);
    const box: Box = wr
      ? { x: wr.left - deps.container.left, y: wr.top - deps.container.top, width: wr.width, height: wr.height }
      : { x: w.x, y: w.y, width: 320, height: 200 };
    const start = nearestBorderPoint(box, end);
    if (!start) continue;
    out.push({ id: w.id, d: leaderPath(start, end), start, end });
  }
  return out;
}
