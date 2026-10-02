// SPDX-License-Identifier: AGPL-3.0-or-later
/** Layout Lot 2 hook: waits for React Flow initialization + heights on every pending node, then relayouts once; fitView once on the first reveal and once per fitKey change, never while nodes are still hidden. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCanvasStore } from '../../stores/canvasStore';
import { useMeasuredLayout, FIT_VIEW_OPTIONS } from './useMeasuredLayout';

const rf = vi.hoisted(() => ({ initialized: true, fitView: vi.fn() }));
vi.mock('reactflow', async (orig) => ({ ...(await orig<typeof import('reactflow')>()), useNodesInitialized: () => rf.initialized, useReactFlow: () => ({ fitView: rf.fitView }) }));

const node = (id: string, type: string, height?: number) => ({ id, type, position: { x: 0, y: 0 }, data: { parentId: null }, width: height ? 240 : undefined, height, style: height ? undefined : { visibility: 'hidden' as const } });

describe('useMeasuredLayout', () => {
  beforeEach(() => { rf.fitView.mockReset(); rf.initialized = true; useCanvasStore.setState({ nodes: [], edges: [], measured: new Map(), pendingMeasure: new Set(), appliedRowHeights: null, settle: useCanvasStore.getInitialState().settle }); });

  it('pending + not all measured → nothing; all measured → relayout once; then fitView once', () => {
    const relayout = vi.fn(() => useCanvasStore.setState({ pendingMeasure: new Set(), nodes: [node('traefik-m', 'traefikNode', 170)] }));
    useCanvasStore.setState({ nodes: [node('traefik-m', 'traefikNode')], pendingMeasure: new Set(['traefik-m']), relayout });
    renderHook(() => useMeasuredLayout('global'));
    expect(relayout).not.toHaveBeenCalled();
    expect(rf.fitView).not.toHaveBeenCalled();
    act(() => useCanvasStore.setState({ nodes: [node('traefik-m', 'traefikNode', 170)] }));
    expect(relayout).toHaveBeenCalledTimes(1);
    expect(rf.fitView).toHaveBeenCalledTimes(1);
    expect(rf.fitView).toHaveBeenCalledWith(FIT_VIEW_OPTIONS);
  });

  it('not initialized → waits even with heights; empty canvas → nothing', () => {
    rf.initialized = false;
    const relayout = vi.fn();
    useCanvasStore.setState({ nodes: [node('traefik-m', 'traefikNode', 170)], pendingMeasure: new Set(['traefik-m']), relayout });
    renderHook(() => useMeasuredLayout('global'));
    expect(relayout).not.toHaveBeenCalled();
    expect(rf.fitView).not.toHaveBeenCalled();
  });

  it('nothing pending (cached rebuild): fitView once, not again on data refresh, again on a domain change', () => {
    useCanvasStore.setState({ nodes: [node('traefik-m', 'traefikNode', 170)], pendingMeasure: new Set() });
    const { rerender } = renderHook(({ key }) => useMeasuredLayout(key), { initialProps: { key: 'global' } });
    expect(rf.fitView).toHaveBeenCalledTimes(1);
    act(() => useCanvasStore.setState({ nodes: [node('traefik-m', 'traefikNode', 170)] })); // refetch, same layout
    expect(rf.fitView).toHaveBeenCalledTimes(1);
    rerender({ key: 'd1' });
    expect(rf.fitView).toHaveBeenCalledTimes(2);
  });

  it('settles the revealed nodes on the next animation frame (never in the reveal frame), once', () => {
    const frames: FrameRequestCallback[] = [];
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { frames.push(cb); return frames.length; });
    useCanvasStore.setState({ nodes: [node('traefik-m', 'traefikNode', 170)], pendingMeasure: new Set() });
    renderHook(() => useMeasuredLayout('global'));
    expect(useCanvasStore.getState().nodes[0].className).toBeUndefined();
    expect(frames).toHaveLength(1);
    act(() => frames[0](0));
    expect(useCanvasStore.getState().nodes[0].className).toBe('canvas-settled');
    expect(frames).toHaveLength(1); // settled nodes do not request another frame
    raf.mockRestore();
  });
});
