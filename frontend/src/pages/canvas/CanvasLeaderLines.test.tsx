// SPDX-License-Identifier: AGPL-3.0-or-later
/** Canvas A2 overlay: one <path> + anchor dot per window, pointer-events none below the windows, recomputed when a window moves or the viewport changes; nothing rendered without windows. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import CanvasLeaderLines from './CanvasLeaderLines';
import { CanvasWindowsContext, type CanvasWindowsApi, type CanvasWindowState } from './useCanvasWindows';
import { useCanvasStore } from '../../stores/canvasStore';

const rf = vi.hoisted(() => ({ viewport: { x: 0, y: 0, zoom: 1 } }));
vi.mock('reactflow', async (orig) => ({ ...(await orig<typeof import('reactflow')>()), useViewport: () => rf.viewport, useReactFlow: () => ({ flowToScreenPosition: (p: { x: number; y: number }) => ({ x: p.x * rf.viewport.zoom + rf.viewport.x, y: p.y * rf.viewport.zoom + rf.viewport.y }) }) }));

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) });
function setup(windows: CanvasWindowState[]) {
  const root = document.createElement('div');
  root.getBoundingClientRect = () => rect(0, 0, 1280, 800) as DOMRect;
  const node = document.createElement('div'); node.className = 'react-flow__node'; node.setAttribute('data-id', 'traefik-m');
  node.getBoundingClientRect = () => rect(100, 100, 240, 160) as DOMRect;
  root.appendChild(node);
  document.body.appendChild(root);
  const api: CanvasWindowsApi = { windows, open: vi.fn(), close: vi.fn(), closeLast: vi.fn(), focus: vi.fn(), move: vi.fn(), prune: vi.fn(), containerRef: { current: root } };
  // React owns its own mount point: the fake node wrapper stays a sibling inside the container.
  const view = render(<CanvasWindowsContext.Provider value={api}><CanvasLeaderLines /></CanvasWindowsContext.Provider>, { container: root.appendChild(document.createElement('div')) });
  return { root, view, api };
}
const win = (id: string, source: CanvasWindowState['source'], x: number, y: number): CanvasWindowState => ({ id, selection: { kind: 'domain', sel: {} as never }, source, x, y, z: 1 });

describe('CanvasLeaderLines', () => {
  beforeEach(() => { rf.viewport = { x: 0, y: 0, zoom: 1 }; useCanvasStore.setState({ nodes: [] }); });

  it('draws one dashed path and an anchor dot per window, in a pointer-events-none overlay; redraws on window move and viewport change', () => {
    const { root, view, api } = setup([win('n', { kind: 'node', nodeId: 'traefik-m' }, 600, 100), win('f', { kind: 'flow', x: 500, y: 500 }, 900, 500)]);
    const svg = screen.getByTestId('leader-lines');
    expect(svg.getAttribute('class')).toMatch(/pointer-events-none/);
    expect(svg.querySelectorAll('path')).toHaveLength(2);
    expect(svg.querySelectorAll('circle')).toHaveLength(2);
    // node window at (600,100) default box 320×200; element centre (220,180) → left edge at y=180
    expect(root.querySelector('g[data-line-for="n"] path')!.getAttribute('d')).toBe('M 600 180 L 220 180');
    // flow point (500,500) at zoom 1 → window (900,500): left edge at y=500
    expect(root.querySelector('g[data-line-for="f"] path')!.getAttribute('d')).toBe('M 900 500 L 500 500');

    act(() => { view.rerender(<CanvasWindowsContext.Provider value={{ ...api, windows: [api.windows[0], { ...api.windows[1], x: 950, y: 520 }] }}><CanvasLeaderLines /></CanvasWindowsContext.Provider>); });
    expect(root.querySelector('g[data-line-for="f"] path')!.getAttribute('d')).toBe('M 950 520 L 500 500');

    rf.viewport = { x: 100, y: 0, zoom: 2 }; // pan/zoom: the flow point moves to (1100, 1000)
    act(() => { view.rerender(<CanvasWindowsContext.Provider value={{ ...api, windows: [api.windows[0], { ...api.windows[1], x: 950, y: 520 }] }}><CanvasLeaderLines /></CanvasWindowsContext.Provider>); });
    expect(root.querySelector('g[data-line-for="f"] path')!.getAttribute('d')).toBe('M 1100 720 L 1100 1000');
    root.remove();
  });

  it('no windows → nothing rendered', () => {
    const { root } = setup([]);
    expect(screen.queryByTestId('leader-lines')).toBeNull();
    root.remove();
  });
});
