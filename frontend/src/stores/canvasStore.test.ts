// SPDX-License-Identifier: AGPL-3.0-or-later
/** Layout Lot 2 in the store: first load hides everything; React Flow "dimensions" changes feed the cache; relayout reveals on real heights; a rebuild (60 s refetch) with the cache goes straight to the final, visible layout. */
import { describe, it, expect, beforeEach } from 'vitest';
import { useCanvasStore } from './canvasStore';
import type { TraefikInstance, Domain } from '../types/models';
import { layoutMetrics, DEFAULT_ROW_HEIGHTS } from './layoutMetrics';

const master = { id: 'm', name: 'master', role: 'MASTER', parentId: null, status: 'RUNNING' } as unknown as TraefikInstance;
const disp = { id: 'd', name: 'disp', role: 'DISPATCHER', parentId: 'm', status: 'RUNNING' } as unknown as TraefikInstance;
const domain = { id: 'd1', name: 'a.fr', certificateType: 'LETSENCRYPT', traefikId: 'd' } as unknown as Domain;
const vis = (id: string) => (useCanvasStore.getState().nodes.find(n => n.id === id)!.style as { visibility?: string } | undefined)?.visibility;
const y = (id: string) => useCanvasStore.getState().nodes.find(n => n.id === id)!.position.y;

describe('canvasStore — measure dance', () => {
  beforeEach(() => useCanvasStore.setState({ nodes: [], edges: [], measured: new Map(), pendingMeasure: new Set(), appliedRowHeights: null }));

  it('first load → hidden + pending; dimensions → cache; relayout → visible, rows from real heights; rebuild → no hiding', async () => {
    const s = useCanvasStore.getState();
    await s.loadFromApi([master, disp], [domain], [], null, 'global', true);
    expect(useCanvasStore.getState().pendingMeasure.size).toBe(4);
    expect(vis('traefik-d')).toBe('hidden');
    expect(useCanvasStore.getState().edges.every(e => e.hidden)).toBe(true);

    // React Flow measures: a tall master (220) and a tall domain (260).
    const sizes: Record<string, number> = { 'internet-main': 100, 'traefik-m': 220, 'traefik-d': 140, 'domain-d1': 260 };
    useCanvasStore.getState().onNodesChange(Object.entries(sizes).map(([id, height]) => ({ type: 'dimensions' as const, id, dimensions: { width: 240, height } })));
    expect(useCanvasStore.getState().measured.get('traefik-m')).toEqual({ width: 240, height: 220 });

    useCanvasStore.getState().relayout();
    const st = useCanvasStore.getState();
    expect(st.pendingMeasure.size).toBe(0);
    expect(st.nodes.every(n => (n.style as { visibility?: string } | undefined)?.visibility === undefined)).toBe(true);
    expect(st.edges.every(e => e.hidden === false)).toBe(true);
    const m = layoutMetrics([100, 220, DEFAULT_ROW_HEIGHTS[2], 140, 260, DEFAULT_ROW_HEIGHTS[5]]);
    expect(y('traefik-d')).toBe(m.rowY[3]);
    expect(y('domain-d1')).toBe(m.rowY[4]);

    // 60 s refetch: brand-new node objects, same ids → final layout directly, nothing hidden, sizes carried.
    await useCanvasStore.getState().loadFromApi([master, disp], [domain], [], null, 'global', true);
    const again = useCanvasStore.getState();
    expect(again.pendingMeasure.size).toBe(0);
    expect(again.nodes.every(n => (n.style as { visibility?: string } | undefined)?.visibility === undefined)).toBe(true);
    expect(again.edges.every(e => !e.hidden)).toBe(true);
    expect(again.nodes.find(n => n.id === 'traefik-m')).toMatchObject({ width: 240, height: 220 });
    expect(y('traefik-d')).toBe(m.rowY[3]);

    // A new domain appears: only it is hidden.
    await useCanvasStore.getState().loadFromApi([master, disp], [domain, { ...domain, id: 'd2', name: 'b.fr' } as Domain], [], null, 'global', true);
    expect([...useCanvasStore.getState().pendingMeasure]).toEqual(['domain-d2']);
    expect(vis('domain-d2')).toBe('hidden');
    expect(vis('domain-d1')).toBeUndefined();
  });

  it('Lot 3: after the reveal, a dimensions change that alters a row moves the rows; equal sizes or a drag change nothing; no loop', async () => {
    await useCanvasStore.getState().loadFromApi([master, disp], [domain], [], null, 'global', true);
    const dims = (sizes: Record<string, number>) => useCanvasStore.getState().onNodesChange(Object.entries(sizes).map(([id, height]) => ({ type: 'dimensions' as const, id, dimensions: { width: 240, height } })));
    dims({ 'internet-main': 145, 'traefik-m': 164, 'traefik-d': 137, 'domain-d1': 227 });
    useCanvasStore.getState().relayout();
    const before = useCanvasStore.getState();
    expect(before.appliedRowHeights).toEqual([145, 164, DEFAULT_ROW_HEIGHTS[2], 137, 227, DEFAULT_ROW_HEIGHTS[5]]);
    const dBefore = y('traefik-d');

    // The master grows (a "Recreate required" badge): the dispatcher row moves down, the bus follows.
    dims({ 'traefik-m': 220 });
    const grown = useCanvasStore.getState();
    expect(grown.appliedRowHeights![1]).toBe(220);
    expect(y('traefik-d')).toBe(dBefore + 56);
    expect(grown.nodes.every(n => (n.style as { visibility?: string } | undefined)?.visibility === undefined)).toBe(true); // no re-hide
    expect((grown.edges.find(e => e.id === 'edge-t-m-d')!.data as { busCenterY: number }).busCenterY).toBe(layoutMetrics(grown.appliedRowHeights!).busCenterY);

    // Same size reported again (ResizeObserver noise) → rows untouched, no relayout (same applied array).
    dims({ 'traefik-m': 220 });
    expect(useCanvasStore.getState().appliedRowHeights).toBe(grown.appliedRowHeights);
    expect(y('traefik-d')).toBe(dBefore + 56);

    // A drag (position change) never relayouts.
    useCanvasStore.getState().onNodesChange([{ type: 'position', id: 'domain-d1', position: { x: 5, y: 5 } }]);
    const dragged = useCanvasStore.getState();
    expect(dragged.nodes.find(n => n.id === 'domain-d1')!.position).toEqual({ x: 5, y: 5 });
    expect(dragged.appliedRowHeights).toBe(grown.appliedRowHeights);
    expect(y('traefik-d')).toBe(dBefore + 56);

    // Settle marks every node once (idempotent).
    useCanvasStore.getState().settle();
    expect(useCanvasStore.getState().nodes.every(n => n.className === 'canvas-settled')).toBe(true);
    const settled = useCanvasStore.getState().nodes;
    useCanvasStore.getState().settle();
    expect(useCanvasStore.getState().nodes.map(n => n.className)).toEqual(settled.map(n => n.className));
  });
});
