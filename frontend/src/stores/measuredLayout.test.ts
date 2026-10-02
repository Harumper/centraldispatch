/** Layout Lot 2, pure part: seed hides only unknown nodes (and their edges), known ones get their cached size and final place; reveal relayouts on real heights and unhides; the cache remembers sizes. */
import { describe, it, expect } from 'vitest';
import type { Node, Edge } from 'reactflow';
import { seedFromCache, reveal, rememberSizes, allMeasured, type HeightCache } from './measuredLayout';
import { layoutMetrics, DEFAULT_ROW_HEIGHTS } from './layoutMetrics';

const node = (id: string, type: string, data: Record<string, unknown> = {}): Node => ({ id, type, position: { x: 0, y: 0 }, data });
const topo = () => ({
  nodes: [node('internet-main', 'internetNode'), node('traefik-m', 'traefikNode', { parentId: null }), node('traefik-d', 'traefikNode', { parentId: 'm' }), node('domain-1', 'domainBlockNode')],
  edges: [{ id: 'e1', source: 'internet-main', target: 'traefik-m' }, { id: 'e2', source: 'traefik-m', target: 'traefik-d', type: 'masterBusEdge' }, { id: 'e3', source: 'traefik-d', target: 'domain-1' }] as Edge[],
});
const vis = (n: Node) => (n.style as { visibility?: string } | undefined)?.visibility;

describe('seedFromCache', () => {
  it('empty cache: every node hidden (visibility, not display/hidden), every edge hidden, all pending, default rows', () => {
    const { nodes, edges, pending } = seedFromCache(topo().nodes, topo().edges, new Map());
    expect(nodes.every(n => vis(n) === 'hidden')).toBe(true);
    expect(nodes.every(n => n.hidden === undefined)).toBe(true);
    expect(edges.every(e => e.hidden)).toBe(true);
    expect(pending).toEqual(new Set(['internet-main', 'traefik-m', 'traefik-d', 'domain-1']));
    expect(nodes.find(n => n.id === 'traefik-d')!.position.y).toBe(layoutMetrics(DEFAULT_ROW_HEIGHTS).rowY[3]);
  });
  it('full cache: nothing hidden, sizes restored, rows from the cached heights (the 60 s refetch path)', () => {
    const cache: HeightCache = new Map([['internet-main', { width: 240, height: 100 }], ['traefik-m', { width: 240, height: 220 }], ['traefik-d', { width: 240, height: 150 }], ['domain-1', { width: 240, height: 230 }]]);
    const { nodes, edges, pending } = seedFromCache(topo().nodes, topo().edges, cache);
    expect(pending.size).toBe(0);
    expect(nodes.every(n => vis(n) === undefined)).toBe(true);
    expect(edges.every(e => !e.hidden)).toBe(true);
    expect(nodes.find(n => n.id === 'traefik-m')).toMatchObject({ width: 240, height: 220 });
    const m = layoutMetrics([100, 220, DEFAULT_ROW_HEIGHTS[2], 150, 230, DEFAULT_ROW_HEIGHTS[5]]);
    expect(nodes.find(n => n.id === 'traefik-d')!.position.y).toBe(m.rowY[3]);
    expect((edges.find(e => e.id === 'e2')!.data as { busCenterY: number }).busCenterY).toBe(m.busCenterY);
  });
  it('partial cache (new domain after a view change): only the new node and its edges are hidden', () => {
    const cache: HeightCache = new Map([['internet-main', { width: 240, height: 100 }], ['traefik-m', { width: 240, height: 164 }], ['traefik-d', { width: 240, height: 137 }]]);
    const { nodes, edges, pending } = seedFromCache(topo().nodes, topo().edges, cache);
    expect(pending).toEqual(new Set(['domain-1']));
    expect(nodes.filter(n => vis(n) === 'hidden').map(n => n.id)).toEqual(['domain-1']);
    expect(edges.filter(e => e.hidden).map(e => e.id)).toEqual(['e3']);
  });
});

describe('allMeasured / rememberSizes / reveal', () => {
  it('allMeasured waits for a height on every pending node', () => {
    const nodes = topo().nodes;
    expect(allMeasured(nodes, new Set())).toBe(true);
    expect(allMeasured(nodes, new Set(['traefik-m']))).toBe(false);
    nodes[1] = { ...nodes[1], width: 240, height: 170 };
    expect(allMeasured(nodes, new Set(['traefik-m']))).toBe(true);
    expect(allMeasured(nodes, new Set(['traefik-m', 'ghost']))).toBe(false);
  });
  it('reveal: rows from the measured heights (max per layer), visibility and hidden cleared, sizes cached', () => {
    const seeded = seedFromCache(topo().nodes, topo().edges, new Map());
    const measuredNodes = seeded.nodes.map(n => ({ ...n, width: 240, height: n.id === 'domain-1' ? 260 : n.id === 'traefik-m' ? 180 : 140 }));
    const cache: HeightCache = new Map();
    const { nodes, edges } = reveal(measuredNodes, seeded.edges, cache);
    expect(nodes.every(n => vis(n) === undefined)).toBe(true);
    expect(edges.every(e => e.hidden === false)).toBe(true);
    const m = layoutMetrics([140, 180, DEFAULT_ROW_HEIGHTS[2], 140, 260, DEFAULT_ROW_HEIGHTS[5]]);
    expect(nodes.find(n => n.id === 'domain-1')!.position.y).toBe(m.rowY[4]);
    expect(cache.get('domain-1')).toEqual({ width: 240, height: 260 });
    expect(rememberSizes([{ ...node('x', 'serviceNode'), width: 240, height: 0 }], cache).has('x')).toBe(false);
  });
});
