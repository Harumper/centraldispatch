/**
 * Canvas builder: every master output (direct dispatcher or WAF branch) uses
 * the bus edge; every other layer keeps the default smoothstep. Checked on a app-demo-like topology
 * (one dispatcher behind a WAF, one direct) and on a WAF-free topology.
 */
import { describe, it, expect } from 'vitest';
import { buildCanvasFromApi, LAYER_Y, NODE_H, MASTER_BUS_OFFSET } from './canvasBuildNodes';
import { EDGE_HEALTHY_COLOR } from './canvasEdgeState';
import type { TraefikInstance, Domain, Service } from '../types/models';

const master = { id: 'm', name: 'master', role: 'MASTER', parentId: null, status: 'RUNNING' } as unknown as TraefikInstance;
const protectedDispatcher = {
  id: 'pp', name: 'app-demo', role: 'DISPATCHER', parentId: 'm', status: 'RUNNING',
  wafEnabled: true, wafContainerName: 'waf-app-demo', wafMode: 'BLOCK', wafLevel: 'MEDIUM',
} as unknown as TraefikInstance;
const directDispatcher = { id: 'js', name: 'demo-site', role: 'DISPATCHER', parentId: 'm', status: 'RUNNING' } as unknown as TraefikInstance;
const domain = { id: 'd1', name: 'app-demo.fr', syncStatus: 'OK', certificateType: 'LETSENCRYPT', traefikId: 'pp' } as unknown as Domain;

const typeOf = (edges: { id: string; type?: string }[], id: string) => edges.find(e => e.id === id)?.type;

describe('buildCanvasFromApi — edge types', () => {
  it('WAF topology: only the direct master→dispatcher edge is a bus edge', async () => {
    const { nodes, edges } = await buildCanvasFromApi([master, protectedDispatcher, directDispatcher], [domain], [], null, 'global', true);

    expect(typeOf(edges, 'edge-t-m-js')).toBe('masterBusEdge');
    // Every master output rides the bus, WAF branch included; the WAF → dispatcher
    // hop stays a straight smoothstep (same column, no midpoint problem).
    expect(typeOf(edges, 'edge-t-m-waf-pp')).toBe('masterBusEdge');
    expect(typeOf(edges, 'edge-waf-pp-t-pp')).toBe('smoothstep');
    // Other layers untouched.
    expect(typeOf(edges, 'edge-internet-m')).toBe('smoothstep');
    expect(typeOf(edges, 'edge-d-d1')).toBe('smoothstep');

    // Geometry the bus relies on: master bottom, then the corridor, then the WAF row.
    const masterNode = nodes.find(n => n.id === 'traefik-m')!;
    const wafNode = nodes.find(n => n.id === 'waf-pp')!;
    const busY = masterNode.position.y + NODE_H + MASTER_BUS_OFFSET;
    expect(masterNode.position.y).toBe(LAYER_Y[1]);
    expect(wafNode.position.y).toBe(LAYER_Y[2]);
    expect(busY).toBeLessThan(wafNode.position.y);
  });

  it('domain block nodes carry their Traefik flow descriptor (master routers of the domain) for the domain popover', async () => {
    const { nodes } = await buildCanvasFromApi([master, directDispatcher], [{ ...domain, traefikId: 'js' } as Domain], [], null, 'global', false);
    const d = nodes.find(n => n.id === 'domain-d1')!;
    expect(d.data.flow).toMatchObject({ instanceId: 'm', filter: { routers: ['router-app-demo-fr-root', 'router-app-demo-fr-wildcard', 'router-app-demo-fr-host-*'] }, links: { domainId: 'd1' } });
  });

  it('domain block nodes carry the localZone flag (S2) for the Local DNS badge', async () => {
    const localDomain = { ...domain, id: 'd9', name: 'lab.example.fr', traefikId: 'js', localZone: true } as Domain;
    const { nodes } = await buildCanvasFromApi([master, directDispatcher], [localDomain, { ...domain, traefikId: 'js' } as Domain], [], null, 'global', false);
    expect((nodes.find(n => n.id === 'domain-d9')!.data as { localZone: boolean }).localZone).toBe(true);
    expect((nodes.find(n => n.id === 'domain-d1')!.data as { localZone: boolean }).localZone).toBe(false);
  });

  it('WAF-free topology: every master→dispatcher edge is a bus edge, nothing else changes', async () => {
    const d2 = { ...directDispatcher, id: 'd2', name: 'second' } as TraefikInstance;
    const { edges } = await buildCanvasFromApi([master, directDispatcher, d2], [{ ...domain, traefikId: 'js' } as Domain], [], null, 'global', true);

    expect(typeOf(edges, 'edge-t-m-js')).toBe('masterBusEdge');
    expect(typeOf(edges, 'edge-t-m-d2')).toBe('masterBusEdge');
    expect(edges.filter(e => e.type === 'masterBusEdge')).toHaveLength(2);
    expect(edges.filter(e => e.id.includes('waf'))).toHaveLength(0);
    expect(typeOf(edges, 'edge-d-d1')).toBe('smoothstep');
  });

  it('domain detail view routes the master→WAF edge on the bus too', async () => {
    const { edges } = await buildCanvasFromApi([master, protectedDispatcher], [domain], [], null, 'd1', true);
    expect(typeOf(edges, 'edge-t-m-waf-pp')).toBe('masterBusEdge');
    expect(typeOf(edges, 'edge-waf-pp-t-pp')).toBe('smoothstep');
  });

  it('domain detail view uses the same routing for the master→dispatcher edge', async () => {
    const { edges } = await buildCanvasFromApi([master, directDispatcher], [{ ...domain, traefikId: 'js' } as Domain], [], null, 'd1', true);
    expect(typeOf(edges, 'edge-t-m-js')).toBe('masterBusEdge');
    expect(typeOf(edges, 'edge-d-d1')).toBe('smoothstep');
  });

  it('bus edges keep the bottom→top handles and the animated style', async () => {
    const { edges } = await buildCanvasFromApi([master, directDispatcher], [], [], null, 'global', false);
    const bus = edges.find(e => e.id === 'edge-t-m-js')!;
    expect(bus.sourceHandle).toBe('bottom');
    expect(bus.targetHandle).toBe('top');
    expect(bus.animated).toBe(true);
    expect((bus.style as { stroke: string }).stroke).toBe(EDGE_HEALTHY_COLOR);
  });
});

/** C3 — placement proof: WAF above its dispatcher in both views, rows honoured, no card overlap, bus clear of every WAF card. */
import { NODE_W } from './canvasBuildNodes';
type Pos = { x: number; y: number };
const box = (p: Pos) => ({ x1: p.x, x2: p.x + NODE_W, y1: p.y, y2: p.y + NODE_H });
const overlaps = (a: Pos, b: Pos) => { const A = box(a), B = box(b); return A.x1 < B.x2 && B.x1 < A.x2 && A.y1 < B.y2 && B.y1 < A.y2; };
function assertNoOverlap(nodes: Array<{ id: string; position: Pos }>) {
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    expect(overlaps(nodes[i].position, nodes[j].position), `${nodes[i].id} overlaps ${nodes[j].id}`).toBe(false);
  }
}
const pos = (nodes: Array<{ id: string; position: Pos }>, id: string) => nodes.find(n => n.id === id)!.position;

describe('C3 — WAF placement, global vs per-domain', () => {
  const second = { ...protectedDispatcher, id: 'p2', name: 'second', wafContainerName: 'waf-second' } as TraefikInstance;
  const domains = [domain, { ...domain, id: 'd2', name: 'js.fr', traefikId: 'js' }, { ...domain, id: 'd3', name: 'two.fr', traefikId: 'p2' }] as Domain[];

  it('global view: each WAF sits exactly above its dispatcher, on the WAF row, no overlap, bus and drops clear of every WAF card', async () => {
    const { nodes, edges } = await buildCanvasFromApi([master, protectedDispatcher, directDispatcher, second], domains, [], null, 'global', true);
    for (const id of ['pp', 'p2']) {
      expect(pos(nodes, `waf-${id}`).x).toBe(pos(nodes, `traefik-${id}`).x);
      expect(pos(nodes, `waf-${id}`).y).toBe(LAYER_Y[2]);
      expect(pos(nodes, `traefik-${id}`).y).toBe(LAYER_Y[3]);
    }
    assertNoOverlap(nodes as never);
    // The direct dispatcher's vertical drop from the bus must not pass through a WAF card.
    const jsX = pos(nodes, 'traefik-js').x + NODE_W / 2;
    for (const id of ['pp', 'p2']) {
      const w = box(pos(nodes, `waf-${id}`));
      expect(jsX < w.x1 || jsX > w.x2).toBe(true);
    }
    // Bus row strictly above the WAF row.
    expect(pos(nodes, 'traefik-m').y + NODE_H + MASTER_BUS_OFFSET).toBeLessThan(LAYER_Y[2]);
    expect(edges.filter(e => e.type === 'masterBusEdge')).toHaveLength(3); // pp via WAF, js direct, p2 via WAF
  });

  it('per-domain view: internet → master → WAF → dispatcher → domain form one column; same WAF edges as the global view', async () => {
    const [global, detail] = await Promise.all([
      buildCanvasFromApi([master, protectedDispatcher, directDispatcher], domains.slice(0, 2), [], null, 'global', true),
      buildCanvasFromApi([master, protectedDispatcher, directDispatcher], domains.slice(0, 2), [], null, 'd1', true),
    ]);
    const col = ['internet-main', 'traefik-m', 'waf-pp', 'traefik-pp', 'domain-d1'].map(id => pos(detail.nodes, id));
    expect(new Set(col.map(p => p.x)).size).toBe(1);
    expect(col.map(p => p.y)).toEqual([LAYER_Y[0], LAYER_Y[1], LAYER_Y[2], LAYER_Y[3], LAYER_Y[4]]);
    expect(detail.nodes.find(n => n.id === 'traefik-js')).toBeUndefined(); // other dispatcher filtered out
    assertNoOverlap(detail.nodes as never);
    const wafEdges = (edges: typeof detail.edges) => edges.filter(e => e.id.includes('waf')).map(e => ({ id: e.id, type: e.type, stroke: (e.style as { stroke: string }).stroke, sh: e.sourceHandle, th: e.targetHandle }));
    expect(wafEdges(detail.edges)).toEqual(wafEdges(global.edges));
  });
});

describe('Lot 2: edges carry the downstream state', () => {
  const stopped = { ...directDispatcher, id: 'dead', name: 'dead', status: 'STOPPED' } as unknown as TraefikInstance;
  const byId = (edges: { id: string; animated?: boolean; style?: { stroke?: string }; data?: { state?: string } }[], id: string) => edges.find(e => e.id === id)!;
  it('running dispatcher → animated coloured bus edge; stopped dispatcher → grey, static, state=down', async () => {
    const { edges } = await buildCanvasFromApi([master, directDispatcher, stopped], [], [], null, 'global', true);
    const ok = byId(edges, 'edge-t-m-js');
    expect(ok.animated).toBe(true); expect(ok.style?.stroke).toBe(EDGE_HEALTHY_COLOR); expect(ok.data?.state).toBe('healthy');
    const dead = byId(edges, 'edge-t-m-dead');
    expect(dead.animated).toBe(false); expect(dead.style?.stroke).toBe('#6b7280'); expect(dead.data?.state).toBe('down');
  });
  it('domain without a route → its edge is off (inert); with routes on a running instance → animated', async () => {
    const inert = { ...domain, id: 'd0', name: 'inert.fr', traefikId: 'js', _count: { routes: 0 } } as unknown as Domain;
    const live = { ...domain, id: 'd9', name: 'live.fr', traefikId: 'js', _count: { routes: 2 } } as unknown as Domain;
    const { edges } = await buildCanvasFromApi([master, directDispatcher], [inert, live], [], null, 'global', true);
    expect(byId(edges, 'edge-d-d0').animated).toBe(false); expect(byId(edges, 'edge-d-d0').data?.state).toBe('down');
    expect(byId(edges, 'edge-d-d9').animated).toBe(true);
  });
  it('domain view: offline service → grey static edge; online → animated', async () => {
    const live = { ...domain, id: 'd9', name: 'live.fr', traefikId: 'js', _count: { routes: 2 } } as unknown as Domain;
    const svc = (id: string, status: string) => ({ id, name: id, status, backends: [], routes: [{ id: `r-${id}`, domainId: 'd9', subdomain: id }] }) as unknown as Service;
    const { edges } = await buildCanvasFromApi([master, directDispatcher], [live], [svc('up', 'ONLINE'), svc('dn', 'OFFLINE')], null, 'd9', true);
    expect(byId(edges, 'edge-s-up-d-d9').animated).toBe(true);
    expect(byId(edges, 'edge-s-dn-d-d9').animated).toBe(false); expect(byId(edges, 'edge-s-dn-d-d9').style?.stroke).toBe('#6b7280');
  });
});

describe('option B: no colour per family', () => {
  it('every healthy edge shares ONE colour whatever the link type (internet, bus, WAF hops, domain, service)', async () => {
    const live = { ...domain, id: 'd9', name: 'live.fr', traefikId: 'js', _count: { routes: 2 } } as unknown as Domain;
    const svc = { id: 'up', name: 'up', status: 'ONLINE', backends: [], routes: [{ id: 'r-up', domainId: 'd9', subdomain: 'up' }] } as unknown as Service;
    const { edges } = await buildCanvasFromApi([master, protectedDispatcher, directDispatcher], [live], [svc], null, 'd9', true);
    const strokes = new Set(edges.filter(e => e.animated).map(e => (e.style as { stroke: string }).stroke));
    expect(strokes).toEqual(new Set([EDGE_HEALTHY_COLOR]));
    expect(edges.length).toBeGreaterThanOrEqual(4);
  });
});

