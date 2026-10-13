// SPDX-License-Identifier: AGPL-3.0-or-later
/** Canvas A1: several windows at once (max 3, FIFO), one per element (re-open → front, no duplicate), free positions (open next to the element, clamped in the container), drag moves, X closes one, Esc closes the last, nothing closes on an outside click. */
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';
import { useCanvasWindows, windowIdFor, initialPosition, clampPosition, pruneWindows, MAX_WINDOWS, WINDOW_W } from './useCanvasWindows';
import type { PopoverSelection } from './canvasSelection';

const container = { left: 100, top: 50, right: 1380, bottom: 850, width: 1280, height: 800 };
const rect = (left: number, top: number, w = 240, h = 160) => ({ left, top, right: left + w, bottom: top + h, width: w, height: h });
const anchor = (r: ReturnType<typeof rect>) => ({ getBoundingClientRect: () => r });
const cont = (id: string): PopoverSelection => ({ kind: 'container', sel: { instanceId: id, target: 'traefik', title: id } });
const dom = (id: string): PopoverSelection => ({ kind: 'domain', sel: { id, name: id, certificateType: '', certMode: null, localZone: false, localCheckStatus: null, localCheckedAt: null, certCheckStatus: null, certNotAfter: null, certError: null, routeCount: 0, flow: null, destination: `/domains/${id}` } });

describe('pure helpers', () => {
  it('windowIdFor: one id per element, independent of the click', () => {
    expect([windowIdFor({ kind: 'certManager' }), windowIdFor({ kind: 'ca', sel: { directory: null } })]).toEqual(['cert-manager', 'cert-ca']); // part B
    expect(windowIdFor(cont('i1'))).toBe('container:i1:traefik');
    expect(windowIdFor({ kind: 'container', sel: { instanceId: 'i1', target: 'waf', title: 'w' } })).toBe('container:i1:waf');
    expect(windowIdFor(dom('d1'))).toBe('domain:d1');
    expect(windowIdFor({ kind: 'flow', sel: { instanceId: 'm', instanceName: 'm', filter: { entrypoint: 'websecure' }, title: '', subtitle: '', links: {} } })).toBe('flow:m:{"entrypoint":"websecure"}');
  });
  it('initialPosition: right of the element, flipped left near the right edge, clamped top/bottom', () => {
    expect(initialPosition(rect(300, 200), container)).toEqual({ x: 300 + 240 - 100 + 12, y: 150 });
    const nearRight = initialPosition(rect(1250, 200), container);
    expect(nearRight.x).toBe(1250 - 100 - 12 - WINDOW_W);
    const nearBottom = initialPosition(rect(300, 800), container);
    expect(nearBottom.y).toBe(800 - 360 - 8);
    expect(initialPosition(rect(-500, -500), container)).toEqual({ x: 8, y: 8 });
  });
  it('clampPosition keeps a dragged window inside the container', () => {
    expect(clampPosition(-50, -50, container)).toEqual({ x: 0, y: 0 });
    expect(clampPosition(5000, 5000, container)).toEqual({ x: 1280 - WINDOW_W, y: 800 - 48 });
  });
});

describe('A3 — orphan cleanup', () => {
  const flowSel = { instanceId: 'm', instanceName: 'm', filter: { service: 'service-dispatcher-x' }, title: '', subtitle: '', links: {} };
  const windows = [
    { id: 'container:a:traefik', selection: cont('a'), source: { kind: 'node' as const, nodeId: 'traefik-a' }, x: 10, y: 20, z: 1 },
    { id: 'domain:d1', selection: dom('d1'), source: { kind: 'node' as const, nodeId: 'domain-d1' }, x: 300, y: 40, z: 2 },
    { id: windowIdFor({ kind: 'flow', sel: flowSel }), selection: { kind: 'flow' as const, sel: flowSel }, source: { kind: 'flow' as const, x: 1, y: 2 }, x: 600, y: 60, z: 3 },
  ];
  it('pruneWindows keeps windows whose node / edge flow is still on the canvas, at the same position; drops the others', () => {
    const all = pruneWindows(windows, [{ id: 'traefik-a' }, { id: 'domain-d1' }], [{ data: { flow: flowSel } }]);
    expect(all.map(w => w.id)).toEqual(windows.map(w => w.id));
    expect(all[1]).toMatchObject({ x: 300, y: 40 });
    // domain view switch: the domain node is gone, the edge is rebuilt with the same flow → its window stays
    expect(pruneWindows(windows, [{ id: 'traefik-a' }], [{ data: { flow: { ...flowSel } } }]).map(w => w.id)).toEqual(['container:a:traefik', windows[2].id]);
    // the edge disappears too (no flow data) → flow window closed
    expect(pruneWindows(windows, [{ id: 'traefik-a' }], [{ data: { state: 'healthy' } }]).map(w => w.id)).toEqual(['container:a:traefik']);
    expect(pruneWindows(windows, [], [])).toEqual([]);
  });
  it('the hook closes orphaned windows when prune is called with the new canvas (SSE deletion, view change)', () => {
    const { result } = renderHook(() => useCanvasWindows());
    act(() => { result.current.open(cont('a'), anchor(rect(0, 0)), { kind: 'node', nodeId: 'traefik-a' }); result.current.open(dom('d1'), anchor(rect(300, 0)), { kind: 'node', nodeId: 'domain-d1' }); });
    const before = result.current.windows;
    act(() => result.current.prune([{ id: 'traefik-a' }, { id: 'domain-d1' }], []));
    expect(result.current.windows).toBe(before); // nothing to do → same state object, no re-render storm
    act(() => result.current.prune([{ id: 'traefik-a' }], []));
    expect(result.current.windows.map(w => w.id)).toEqual(['container:a:traefik']);
    expect(result.current.windows[0]).toMatchObject({ x: before[0].x, y: before[0].y });
  });
  it('FIFO is strict: five openings leave exactly the last three, in opening order', () => {
    const { result } = renderHook(() => useCanvasWindows());
    act(() => { for (const id of ['a', 'b', 'c', 'd', 'e']) result.current.open(cont(id), anchor(rect(0, 0)), { kind: 'node', nodeId: `n-${id}` }); });
    expect(result.current.windows.map(w => w.id)).toEqual(['container:c:traefik', 'container:d:traefik', 'container:e:traefik']);
    expect(result.current.windows).toHaveLength(MAX_WINDOWS);
  });
});

describe('useCanvasWindows', () => {
  it('opens several windows, re-opening an element brings it to front without duplicate, FIFO at 3', () => {
    const { result } = renderHook(() => useCanvasWindows());
    act(() => { result.current.open(cont('a'), anchor(rect(0, 0)), { kind: 'node', nodeId: 'n-a' }); result.current.open(cont('b'), anchor(rect(300, 0)), { kind: 'node', nodeId: 'n-b' }); result.current.open(dom('c'), anchor(rect(600, 0)), { kind: 'node', nodeId: 'n-c' }); });
    expect(result.current.windows.map(w => w.id)).toEqual(['container:a:traefik', 'container:b:traefik', 'domain:c']);
    expect(result.current.windows[0].source).toEqual({ kind: 'node', nodeId: 'n-a' });
    const zBefore = result.current.windows.map(w => w.z);
    act(() => result.current.open(cont('a'), anchor(rect(0, 0)), { kind: 'node', nodeId: 'n-a' }));
    expect(result.current.windows).toHaveLength(3);
    expect(result.current.windows.find(w => w.id === 'container:a:traefik')!.z).toBeGreaterThan(Math.max(...zBefore));
    act(() => result.current.open(dom('d'), anchor(rect(900, 0)), { kind: 'node', nodeId: 'n-d' }));
    expect(result.current.windows.map(w => w.id)).toEqual(['container:b:traefik', 'domain:c', 'domain:d']);
    expect(result.current.windows).toHaveLength(MAX_WINDOWS);
  });
  it('focus raises z only when needed; move clamps; close removes one; Esc closes the last; an outside click closes nothing', () => {
    const { result } = renderHook(() => useCanvasWindows());
    act(() => { result.current.open(cont('a'), anchor(rect(0, 0)), { kind: 'node', nodeId: 'n-a' }); result.current.open(cont('b'), anchor(rect(300, 0)), { kind: 'node', nodeId: 'n-b' }); });
    const zb = result.current.windows[1].z;
    act(() => result.current.focus('container:b:traefik'));
    expect(result.current.windows[1].z).toBe(zb); // already on top
    act(() => result.current.focus('container:a:traefik'));
    expect(result.current.windows[0].z).toBeGreaterThan(zb);
    act(() => result.current.move('container:a:traefik', -20, 123));
    expect(result.current.windows[0]).toMatchObject({ x: 0, y: 123 });
    fireEvent.pointerDown(document.body); fireEvent.pointerUp(document.body); fireEvent.click(document.body);
    expect(result.current.windows).toHaveLength(2);
    act(() => result.current.close('container:a:traefik'));
    expect(result.current.windows.map(w => w.id)).toEqual(['container:b:traefik']);
    act(() => result.current.open(cont('c'), anchor(rect(0, 0)), { kind: 'node', nodeId: 'n-c' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(result.current.windows.map(w => w.id)).toEqual(['container:b:traefik']);
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(result.current.windows).toHaveLength(0);
  });
});
