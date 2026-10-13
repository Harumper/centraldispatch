// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas A1 — several detail WINDOWS at once (yWorks "MANUAL" popover rule): an array of windows,
 * each with its selection, a free screen position (relative to the canvas container) and a
 * z-order. Opening an element already shown brings its window to front instead of duplicating;
 * at most MAX_WINDOWS are kept (oldest closed first). A window opens next to its element, then
 * the user drags it anywhere. Esc closes the most recently opened one; an outside click closes
 * nothing (that is what lets several stay open). A3: a window whose element left the canvas
 * (view/domain switch, deletion, SSE-driven refetch) is closed automatically — no ghost window.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Edge, Node } from 'reactflow';
import type { PopoverSelection, Anchor } from './canvasSelection';
import type { EdgeFlowSelection } from '../../stores/canvasEdgeFlow';

export const MAX_WINDOWS = 3;
export const WINDOW_W = 320;
/** Estimated height used only to keep a NEW window inside the viewport (content is scrollable). */
export const WINDOW_H_ESTIMATE = 360;
const GAP = 12;
const MARGIN = 8;

export interface Rect { left: number; top: number; right: number; bottom: number; width: number; height: number }
/** What the window's leader line points at: a node (its DOM wrapper is read each time) or a fixed point in FLOW coordinates (edge click). */
export type WindowSource = { kind: 'node'; nodeId: string } | { kind: 'flow'; x: number; y: number };
export interface CanvasWindowState { id: string; selection: PopoverSelection; source: WindowSource; x: number; y: number; z: number }

/** One window per element: same element → same id. */
export function windowIdFor(sel: PopoverSelection): string {
  switch (sel.kind) {
    case 'container': return `container:${sel.sel.instanceId}:${sel.sel.target}`;
    case 'flow': return `flow:${sel.sel.instanceId}:${JSON.stringify(sel.sel.filter)}`;
    case 'domain': return `domain:${sel.sel.id}`;
    case 'service': return `service:${sel.sel.id}`;
    case 'internet': return 'internet'; // a single Internet node → a single window
    case 'certManager': return 'cert-manager'; // part B: single nodes → single windows
    case 'ca': return 'cert-ca';
  }
}

/** Right of the element, flipped to the left when it would overflow, clamped into the container. */
export function initialPosition(anchor: Rect, container: Rect): { x: number; y: number } {
  const maxX = container.width - WINDOW_W - MARGIN;
  const maxY = Math.max(MARGIN, container.height - WINDOW_H_ESTIMATE - MARGIN);
  let x = anchor.right - container.left + GAP;
  if (x > maxX) x = anchor.left - container.left - GAP - WINDOW_W;
  const y = anchor.top - container.top;
  return { x: clamp(x, MARGIN, Math.max(MARGIN, maxX)), y: clamp(y, MARGIN, maxY) };
}

/** Windows whose source still exists on the canvas: a node by id, an edge flow by its window id. Positions untouched. */
export function pruneWindows(windows: readonly CanvasWindowState[], nodes: readonly Pick<Node, 'id'>[], edges: readonly Pick<Edge, 'data'>[]): CanvasWindowState[] {
  const nodeIds = new Set(nodes.map(n => n.id));
  const flowIds = new Set<string>();
  for (const e of edges) {
    const flow = (e.data as { flow?: EdgeFlowSelection } | undefined)?.flow;
    if (flow) flowIds.add(windowIdFor({ kind: 'flow', sel: flow }));
  }
  const kept = windows.filter(w => (w.source.kind === 'node' ? nodeIds.has(w.source.nodeId) : flowIds.has(w.id)));
  return kept.length === windows.length ? [...windows] : kept;
}

export function clampPosition(x: number, y: number, container: Rect): { x: number; y: number } {
  return { x: clamp(x, 0, Math.max(0, container.width - WINDOW_W)), y: clamp(y, 0, Math.max(0, container.height - 48)) };
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export interface CanvasWindowsApi {
  windows: CanvasWindowState[];
  open: (sel: PopoverSelection, anchor: Anchor, source: WindowSource) => void;
  close: (id: string) => void;
  closeLast: () => void;
  focus: (id: string) => void;
  move: (id: string, x: number, y: number) => void;
  /** Close the windows whose element is no longer on the canvas (call when nodes/edges change). */
  prune: (nodes: readonly Pick<Node, 'id'>[], edges: readonly Pick<Edge, 'data'>[]) => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
}

const FALLBACK_RECT: Rect = { left: 0, top: 0, right: 1280, bottom: 800, width: 1280, height: 800 };

export function useCanvasWindows(): CanvasWindowsApi {
  const [windows, setWindows] = useState<CanvasWindowState[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const zSeq = useRef(0);
  const bounds = () => containerRef.current?.getBoundingClientRect() ?? FALLBACK_RECT;

  const focus = useCallback((id: string) => {
    setWindows(ws => {
      const top = ws.reduce((m, w) => Math.max(m, w.z), 0);
      const w = ws.find(w => w.id === id);
      if (!w || w.z === top) return ws;
      return ws.map(w => (w.id === id ? { ...w, z: ++zSeq.current } : w));
    });
  }, []);

  const open = useCallback((sel: PopoverSelection, anchor: Anchor, source: WindowSource) => {
    const id = windowIdFor(sel);
    setWindows(ws => {
      if (ws.some(w => w.id === id)) return ws.map(w => (w.id === id ? { ...w, selection: sel, source, z: ++zSeq.current } : w));
      const { x, y } = initialPosition(anchor.getBoundingClientRect(), bounds());
      const next = [...ws, { id, selection: sel, source, x, y, z: ++zSeq.current }];
      return next.length > MAX_WINDOWS ? next.slice(next.length - MAX_WINDOWS) : next; // FIFO
    });
  }, []);

  const close = useCallback((id: string) => setWindows(ws => ws.filter(w => w.id !== id)), []);
  const closeLast = useCallback(() => setWindows(ws => (ws.length ? ws.slice(0, -1) : ws)), []);
  const move = useCallback((id: string, x: number, y: number) => {
    const p = clampPosition(x, y, bounds());
    setWindows(ws => ws.map(w => (w.id === id ? { ...w, x: p.x, y: p.y } : w)));
  }, []);

  const prune = useCallback((nodes: readonly Pick<Node, 'id'>[], edges: readonly Pick<Edge, 'data'>[]) => {
    setWindows(ws => { const kept = pruneWindows(ws, nodes, edges); return kept.length === ws.length ? ws : kept; });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeLast(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeLast]);

  return { windows, open, close, closeLast, focus, move, prune, containerRef };
}

export const CanvasWindowsContext = createContext<CanvasWindowsApi | null>(null);
export const useCanvasWindowsApi = () => useContext(CanvasWindowsContext);
