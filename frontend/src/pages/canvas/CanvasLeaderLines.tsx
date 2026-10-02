// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas A2 — the overlay drawing one leader line per detail window, from the window's nearest
 * border to its element. pointer-events:none, above the canvas and below the windows. Recomputed
 * after each commit that can move an end: pan/zoom (useViewport), window drag (windows state),
 * node repositions from the measured layout (store nodes) and browser resize. Geometry is read
 * from the DOM in a layout effect (wrapper and window rects), so it follows what is really painted.
 */
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useReactFlow, useViewport } from 'reactflow';
import { useCanvasStore } from '../../stores/canvasStore';
import { EDGE_UNKNOWN_COLOR } from '../../stores/canvasEdgeState';
import { useCanvasWindowsApi, type Rect, type CanvasWindowState } from './useCanvasWindows';
import { computeLeaderLines, type LeaderLine } from './leaderLines';

const EMPTY: CanvasWindowState[] = [];
const rectOf = (el: Element | null): Rect | null => (el ? el.getBoundingClientRect() : null);
const escapeAttr = (id: string) => (typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(id) : id.replace(/["\\]/g, '\\$&'));

export default function CanvasLeaderLines() {
  const api = useCanvasWindowsApi();
  const viewport = useViewport();
  const { flowToScreenPosition } = useReactFlow();
  const nodes = useCanvasStore((s) => s.nodes);
  const [lines, setLines] = useState<LeaderLine[]>([]);
  const [resizeTick, setResizeTick] = useState(0);

  useEffect(() => {
    const bump = () => setResizeTick((t) => t + 1);
    window.addEventListener('resize', bump);
    return () => window.removeEventListener('resize', bump);
  }, []);

  const apiWindows = api?.windows;
  const windows = useMemo(() => apiWindows ?? EMPTY, [apiWindows]);
  useLayoutEffect(() => {
    const root = api?.containerRef.current;
    if (!api || !root || windows.length === 0) { setLines((prev) => (prev.length ? [] : prev)); return; }
    const container = root.getBoundingClientRect();
    const next = computeLeaderLines(windows, {
      container,
      nodeRect: (id) => rectOf(root.querySelector(`.react-flow__node[data-id="${escapeAttr(id)}"]`)),
      windowRect: (id) => rectOf(root.querySelector(`[role="dialog"][data-window-id="${escapeAttr(id)}"]`)),
      flowToScreen: (p) => flowToScreenPosition(p),
    });
    setLines((prev) => (prev.length === next.length && prev.every((l, i) => l.d === next[i].d && l.id === next[i].id) ? prev : next));
  }, [api, windows, viewport, nodes, resizeTick, flowToScreenPosition]);

  if (lines.length === 0) return null;
  return (
    <svg data-testid="leader-lines" aria-hidden="true" className="absolute inset-0 w-full h-full pointer-events-none" style={{ zIndex: 25 }}>
      {lines.map((l) => (
        <g key={l.id} data-line-for={l.id}>
          <path d={l.d} fill="none" stroke={EDGE_UNKNOWN_COLOR} strokeWidth={1.5} strokeDasharray="4 3" opacity={0.85} />
          <circle cx={l.end.x} cy={l.end.y} r={3.5} fill={EDGE_UNKNOWN_COLOR} opacity={0.9} />
        </g>
      ))}
    </svg>
  );
}
