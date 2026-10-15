// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas builder: every master output (direct dispatcher or WAF branch) uses
 * the bus edge; every other layer keeps the default smoothstep. Checked on a alpha-like topology
 * (one dispatcher behind a WAF, one direct) and on a WAF-free topology.
 */
import { certManagerNode, caNode, caEdge } from './canvasCertManagerNode';
import { describe, it, expect } from 'vitest';
import { buildCanvasFromApi, nodeLayer, NODE_W, applyCenteredLayout } from './canvasBuildNodes';
import { layoutMetrics, DEFAULT_ROW_HEIGHTS, ROW_GAPS } from './layoutMetrics';
import { EDGE_HEALTHY_COLOR } from './canvasEdgeState';
import type { TraefikInstance, Domain, Service } from '../types/models';

const master = { id: 'm', name: 'master', role: 'MASTER', parentId: null, status: 'RUNNING' } as unknown as TraefikInstance;
const protectedDispatcher = {
  id: 'pp', name: 'alpha', role: 'DISPATCHER', parentId: 'm', status: 'RUNNING',
  wafEnabled: true, wafContainerName: 'waf-alpha', wafMode: 'BLOCK', wafLevel: 'MEDIUM',
} as unknown as TraefikInstance;
const directDispatcher = { id: 'js', name: 'main', role: 'DISPATCHER', parentId: 'm', status: 'RUNNING' } as unknown as TraefikInstance;
const domain = { id: 'd1', name: 'alpha.example.test', syncStatus: 'OK', certificateType: 'LETSENCRYPT', traefikId: 'pp', wafEnabled: true } as unknown as Domain; // brique 4: its WAF is on (per domain)

const typeOf = (edges: { id: string; type?: string }[], id: string) => edges.find(e => e.id === id)?.type;
/** Default metrics: what the builder uses when no measured heights are injected (Lot 1). */
const M = layoutMetrics(DEFAULT_ROW_HEIGHTS);
const ROW_Y = M.rowY;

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

    // Geometry the bus relies on: master bottom, then the corridor, then the WAF row — from REAL row heights.
    const masterNode = nodes.find(n => n.id === 'traefik-m')!;
    const wafNode = nodes.find(n => n.id === 'waf-pp')!;
    expect(masterNode.position.y).toBe(ROW_Y[1]);
    expect(wafNode.position.y).toBe(ROW_Y[2]);
    expect(M.busCenterY).toBeGreaterThan(masterNode.position.y + DEFAULT_ROW_HEIGHTS[1]);
    expect(M.busCenterY).toBeLessThan(wafNode.position.y);
    // Every bus edge carries the computed bus height for MasterBusEdge.
    for (const e of edges.filter(e => e.type === 'masterBusEdge')) expect((e.data as { busCenterY: number }).busCenterY).toBe(M.busCenterY);
  });

  it('domain block nodes carry their Traefik flow descriptor (master routers of the domain) for the domain popover', async () => {
    const { nodes } = await buildCanvasFromApi([master, directDispatcher], [{ ...domain, traefikId: 'js' } as Domain], [], null, 'global', false);
    const d = nodes.find(n => n.id === 'domain-d1')!;
    expect(d.data.flow).toMatchObject({ instanceId: 'm', filter: { routers: ['router-alpha-example-test-root', 'router-alpha-example-test-wildcard', 'router-alpha-example-test-host-*'] }, links: { domainId: 'd1' } });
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

/** C3 / layout Lot 1 — placement proof on REAL per-row heights: WAF above its dispatcher in both views, rows honoured, no card overlap, bus clear of every WAF card. */
type Pos = { x: number; y: number };
type Placed = { id: string; type?: string; position: Pos };
/** A card's box uses the height of ITS row (the old test used a fictitious 120px for every card and passed while cards overlapped). */
const box = (n: Placed, heights: readonly number[] = M.rowHeights) => ({ x1: n.position.x, x2: n.position.x + NODE_W, y1: n.position.y, y2: n.position.y + heights[nodeLayer(n)] });
const overlaps = (a: Placed, b: Placed) => { const A = box(a), B = box(b); return A.x1 < B.x2 && B.x1 < A.x2 && A.y1 < B.y2 && B.y1 < A.y2; };
function assertNoOverlap(nodes: Placed[]) {
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    expect(overlaps(nodes[i], nodes[j]), `${nodes[i].id} overlaps ${nodes[j].id}`).toBe(false);
  }
}
const pos = (nodes: Array<{ id: string; position: Pos }>, id: string) => nodes.find(n => n.id === id)!.position;
const placed = (nodes: Array<{ id: string; position: Pos }>, id: string) => nodes.find(n => n.id === id)! as Placed;

describe('C3 — WAF placement, global vs per-domain', () => {
  const second = { ...protectedDispatcher, id: 'p2', name: 'second', wafContainerName: 'waf-second' } as TraefikInstance;
  const domains = [domain, { ...domain, id: 'd2', name: 'js.fr', traefikId: 'js' }, { ...domain, id: 'd3', name: 'two.fr', traefikId: 'p2' }] as Domain[];

  it('global view: each WAF sits exactly above its dispatcher, on the WAF row, no overlap, bus and drops clear of every WAF card', async () => {
    const { nodes, edges } = await buildCanvasFromApi([master, protectedDispatcher, directDispatcher, second], domains, [], null, 'global', true);
    for (const id of ['pp', 'p2']) {
      expect(pos(nodes, `waf-${id}`).x).toBe(pos(nodes, `traefik-${id}`).x);
      expect(pos(nodes, `waf-${id}`).y).toBe(ROW_Y[2]);
      expect(pos(nodes, `traefik-${id}`).y).toBe(ROW_Y[3]);
      // Real WAF card bottom → dispatcher top: a visible hop, not 8px.
      expect(pos(nodes, `traefik-${id}`).y - (pos(nodes, `waf-${id}`).y + DEFAULT_ROW_HEIGHTS[2])).toBe(ROW_GAPS.wafToDispatcher);
    }
    assertNoOverlap(nodes as never);
    // The direct dispatcher's vertical drop from the bus must not pass through a WAF card.
    const jsX = pos(nodes, 'traefik-js').x + NODE_W / 2;
    for (const id of ['pp', 'p2']) {
      const w = box(placed(nodes, `waf-${id}`));
      expect(jsX < w.x1 || jsX > w.x2).toBe(true);
    }
    // Bus row strictly above the WAF row, below the real master bottom.
    expect(M.busCenterY).toBeGreaterThan(pos(nodes, 'traefik-m').y + DEFAULT_ROW_HEIGHTS[1]);
    expect(M.busCenterY).toBeLessThan(ROW_Y[2]);
    expect(edges.filter(e => e.type === 'masterBusEdge')).toHaveLength(3); // pp via WAF, js direct, p2 via WAF
  });

  it('per-domain view: internet → master → WAF → dispatcher → domain form one column; same WAF edges as the global view', async () => {
    const [global, detail] = await Promise.all([
      buildCanvasFromApi([master, protectedDispatcher, directDispatcher], domains.slice(0, 2), [], null, 'global', true),
      buildCanvasFromApi([master, protectedDispatcher, directDispatcher], domains.slice(0, 2), [], null, 'd1', true),
    ]);
    const col = ['internet-main', 'traefik-m', 'waf-pp', 'traefik-pp', 'domain-d1'].map(id => pos(detail.nodes, id));
    expect(new Set(col.map(p => p.x)).size).toBe(1);
    expect(col.map(p => p.y)).toEqual([ROW_Y[0], ROW_Y[1], ROW_Y[2], ROW_Y[3], ROW_Y[4]]);
    expect(detail.nodes.find(n => n.id === 'traefik-js')).toBeUndefined(); // other dispatcher filtered out
    assertNoOverlap(detail.nodes as never);
    const wafEdges = (edges: typeof detail.edges) => edges.filter(e => e.id.includes('waf')).map(e => ({ id: e.id, type: e.type, stroke: (e.style as { stroke: string }).stroke, sh: e.sourceHandle, th: e.targetHandle }));
    expect(wafEdges(detail.edges)).toEqual(wafEdges(global.edges));
  });
});

describe('brique 4 — the WAF is per domain on the canvas', () => {
  const plain = { ...domain, id: 'd9', name: 'plain.example.test', wafEnabled: false } as unknown as Domain;
  it('the view of a domain WITHOUT WAF draws its path direct: no WAF node, the master → dispatcher edge', async () => {
    const { nodes, edges } = await buildCanvasFromApi([master, protectedDispatcher], [domain, plain], [], null, 'd9', true);
    expect(nodes.find(n => n.id === 'waf-pp')).toBeUndefined();
    expect(edges.find(e => e.id === 'edge-t-m-pp')).toBeDefined();
  });
  it('the view of a domain WITH its WAF on keeps master → WAF → dispatcher', async () => {
    const { nodes, edges } = await buildCanvasFromApi([master, protectedDispatcher], [domain, plain], [], null, 'd1', true);
    expect(nodes.find(n => n.id === 'waf-pp')).toBeDefined();
    expect(edges.find(e => e.id === 'edge-t-m-pp')).toBeUndefined();
  });
  it('the global view tells which domain crosses the WAF (wafEnabled on the domain card data)', async () => {
    const { nodes } = await buildCanvasFromApi([master, protectedDispatcher], [domain, plain], [], null, 'global', true);
    expect([nodes.find(n => n.id === 'domain-d1')!.data.wafEnabled, nodes.find(n => n.id === 'domain-d9')!.data.wafEnabled]).toEqual([true, false]);
  });
});

describe('layout Lot 1 — injected heights drive the rows', () => {
  it('taller measured rows push the rows below; the bus follows the real master bottom', async () => {
    const tall = DEFAULT_ROW_HEIGHTS.map((h, i) => (i === 1 ? 220 : h)); // a master card with every badge
    const { nodes, edges } = await buildCanvasFromApi([master, protectedDispatcher], [domain], [], null, 'global', true, tall);
    const m = layoutMetrics(tall);
    expect(pos(nodes, 'traefik-m').y).toBe(m.rowY[1]);
    expect(pos(nodes, 'waf-pp').y).toBe(m.rowY[2]);
    expect(m.rowY[2]).toBe(ROW_Y[2] + (220 - DEFAULT_ROW_HEIGHTS[1]));
    expect((edges.find(e => e.id === 'edge-t-m-waf-pp')!.data as { busCenterY: number }).busCenterY).toBe(m.busCenterY);
    expect(m.busCenterY).toBeGreaterThan(m.rowY[1] + 220);
    expect(m.busCenterY).toBeLessThan(m.rowY[2]);
    assertNoOverlap(nodes as never);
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

describe('UI-3a — the cert layer\'s fields reach the domain block', () => {
  it('tlsTermination (wish), tlsTerminationActive (now) and dispatcherCustody are propagated', async () => {
    const d = { ...domain, tlsTermination: 'DISPATCHER', tlsTerminationActive: 'MASTER', dispatcherCustody: 'ISOLATED' } as unknown as Domain;
    const { nodes } = await buildCanvasFromApi([master, protectedDispatcher], [d], [], null, 'global', true);
    expect(nodes.find(n => n.id === 'domain-d1')!.data).toMatchObject({ tlsTermination: 'DISPATCHER', tlsTerminationActive: 'MASTER', dispatcherCustody: 'ISOLATED' });
  });
});

describe('UI-3b — the cert-manager node (cert layer)', () => {
  const cm = { alive: true, active: true, drift: false, failing: 0, pendingJobs: 0, masterTlsSource: 'CD_FILES', directory: 'https://acme-v02.api.letsencrypt.org/directory' };
  it('absent without the layer; with it: cd-certs RIGHT of Internet, the CA LEFT of it — the ACME wire goes cd-certs → Internet → CA', async () => {
    expect((await buildCanvasFromApi([master, directDispatcher], [domain], [], null, 'global', true)).nodes.some(n => n.id === 'cert-manager')).toBe(false);
    const { nodes, edges } = await buildCanvasFromApi([master, directDispatcher], [domain], [], null, 'global', true, undefined, cm);
    const node = nodes.find(n => n.id === 'cert-manager')!;
    const internet = nodes.find(n => n.type === 'internetNode')!;
    const ca = nodes.find(n => n.id === 'cert-ca')!;
    expect([node.type, nodeLayer(node), node.position.y]).toEqual(['certManagerNode', 0, ROW_Y[0]]);
    expect(node.position).toEqual({ x: internet.position.x + NODE_W + 80, y: internet.position.y });
    expect(ca.position).toEqual({ x: internet.position.x - NODE_W - 80, y: internet.position.y }); // beyond the boundary, outward
    const acme = edges.filter(e => (e.data as { certLink?: string } | undefined)?.certLink === 'acme').map(e => [e.source, e.sourceHandle, e.target, e.targetHandle]);
    expect(acme).toEqual([['cert-manager', 'left', internet.id, 'right'], [internet.id, 'left', 'cert-ca', 'right']]);
    expect(edges.some(e => e.source === 'cert-manager' && e.target === 'cert-ca')).toBe(false); // no isolated cd-certs → CA link any more
    expect(edges.filter(e => e.target === 'cert-manager')).toEqual([]); // nothing ever comes IN
  });
  it('« provides the certificates »: dashed, OUT of cd-certs, to the Master in files mode and the Dispatchers in central custody — never the reverse, never through the Master', async () => {
    const central = { ...domain, id: 'd2', name: 'b.example.net', traefikId: 'js', tlsTerminationActive: 'DISPATCHER', dispatcherCustody: 'CENTRAL' } as unknown as Domain;
    const isolated = { ...domain, id: 'd3', name: 'c.example.net', traefikId: 'pp', tlsTerminationActive: 'DISPATCHER', dispatcherCustody: 'ISOLATED' } as unknown as Domain;
    const provides = async (source: string | null) => (await buildCanvasFromApi([master, protectedDispatcher, directDispatcher], [domain, central, isolated], [], null, 'global', true, undefined, { ...cm, masterTlsSource: source }))
      .edges.filter(e => (e.data as { certLink?: string } | undefined)?.certLink === 'provides');
    const files = await provides('CD_FILES');
    expect(files.map(e => [e.source, e.target])).toEqual([['cert-manager', 'traefik-m'], ['cert-manager', 'traefik-js']]);
    expect(files.every(e => String((e.style as { strokeDasharray?: string }).strokeDasharray).length > 0 && (e.markerEnd as { type: string }).type === 'arrowclosed')).toBe(true);
    expect((await provides('TRAEFIK_ACME')).map(e => e.target)).toEqual(['traefik-js']); // the Master issues itself: not provisioned
  });
  it('the cluster\'s links never move the topology (not tree edges)', async () => {
    const without = await buildCanvasFromApi([master, protectedDispatcher, directDispatcher], [domain], [], null, 'global', true);
    const withCm = await buildCanvasFromApi([master, protectedDispatcher, directDispatcher], [domain], [], null, 'global', true, undefined, cm);
    const pos = (ns: typeof without.nodes) => Object.fromEntries(ns.filter(n => !['cert-manager', 'cert-ca'].includes(n.id)).map(n => [n.id, n.position]));
    expect(pos(withCm.nodes)).toEqual(pos(without.nodes));
  });
  it('no Internet node: anchored beside the outer edge — the rightmost Master, on its row, nothing of the topology moved', async () => {
    const m2 = { ...master, id: 'm2', name: 'master-2' } as typeof master;
    const without = await buildCanvasFromApi([master, m2, directDispatcher], [domain], [], null, 'global', false);
    const withCm = await buildCanvasFromApi([master, m2, directDispatcher], [domain], [], null, 'global', false, undefined, cm);
    const pos = (ns: typeof without.nodes) => Object.fromEntries(ns.filter(n => !['cert-manager', 'cert-ca'].includes(n.id)).map(n => [n.id, n.position]));
    expect(pos(withCm.nodes)).toEqual(pos(without.nodes));
    const masters = withCm.nodes.filter(n => n.type === 'traefikNode' && !(n.data as { parentId?: string }).parentId);
    const outer = masters.reduce((a, b) => (b.position.x > a.position.x ? b : a));
    const node = withCm.nodes.find(n => n.id === 'cert-manager')!;
    expect(node.position).toEqual({ x: outer.position.x + NODE_W + 80, y: outer.position.y });
    expect(Math.max(...masters.map(n => n.position.x))).toBeLessThan(node.position.x); // nothing of the master row to its right
    const ca = withCm.nodes.find(n => n.id === 'cert-ca')!;
    expect(ca.position).toEqual({ x: node.position.x + NODE_W + 80, y: node.position.y }); // no Internet: the CA right beside, linked directly
    expect(withCm.edges.find(e => e.id === 'edge-cert-ca')).toMatchObject({ source: 'cert-manager', target: 'cert-ca', sourceHandle: 'right', targetHandle: 'left' });
  });
  it('anchor not shown (e.g. a filtered view): cd-certs falls back to a root of its own — never stuck at the origin', () => {
    const nodes = [certManagerNode(cm, 'internet-main'), caNode(cm.directory)];
    applyCenteredLayout(nodes, [caEdge()]);
    expect(nodes[0].position.y).toBe(ROW_Y[0]);
    expect(nodes[1].position).toEqual({ x: nodes[0].position.x + NODE_W + 80, y: nodes[0].position.y });
  });
  describe('T3 — domain view: cd-certs always there, « provides » to THIS domain\'s terminating node only', () => {
    const central = { ...domain, id: 'd9', name: 'z.example.test', traefikId: 'js', tlsTerminationActive: 'DISPATCHER', dispatcherCustody: 'CENTRAL' } as unknown as Domain;
    const view = async (d: Domain, source: string | null) => buildCanvasFromApi([master, protectedDispatcher, directDispatcher], [d, central], [], null, d.id, true, undefined, { ...cm, masterTlsSource: source });
    const provides = (r: Awaited<ReturnType<typeof view>>) => r.edges.filter(e => (e.data as { certLink?: string } | undefined)?.certLink === 'provides').map(e => e.target);
    const selfIssued = (r: Awaited<ReturnType<typeof view>>) => (r.nodes.find(n => n.id === 'cert-manager')!.data as { domainSelfIssued?: boolean }).domainSelfIssued;
    it('Master terminates, files mode → the Master only (never the other domains\' consumers)', async () => {
      const r = await view(domain, 'CD_FILES');
      expect([provides(r), selfIssued(r)]).toEqual([['traefik-m'], false]);
    });
    it('Master terminates with its own ACME → no link, « issues its own »; unknown source → neither', async () => {
      const own = await view(domain, 'TRAEFIK_ACME');
      expect([provides(own), selfIssued(own)]).toEqual([[], true]);
      const unknown = await view(domain, null);
      expect([provides(unknown), selfIssued(unknown)]).toEqual([[], false]);
    });
    it('Dispatcher terminates: central custody → that Dispatcher; isolated → no link, « issues its own »', async () => {
      const c = await view({ ...domain, tlsTerminationActive: 'DISPATCHER', dispatcherCustody: 'CENTRAL' } as unknown as Domain, 'CD_FILES');
      expect([provides(c), selfIssued(c)]).toEqual([['traefik-pp'], false]);
      const i = await view({ ...domain, tlsTerminationActive: 'DISPATCHER', dispatcherCustody: 'ISOLATED' } as unknown as Domain, 'CD_FILES');
      expect([provides(i), selfIssued(i)]).toEqual([[], true]);
    });
    it('the other nodes keep their positions; cd-certs beside Internet, no link comes in', async () => {
      const without = await buildCanvasFromApi([master, protectedDispatcher], [domain], [], null, domain.id, true);
      const withCm = await buildCanvasFromApi([master, protectedDispatcher], [domain], [], null, domain.id, true, undefined, cm);
      const pos = (ns: typeof without.nodes) => Object.fromEntries(ns.filter(n => !['cert-manager', 'cert-ca'].includes(n.id)).map(n => [n.id, n.position]));
      expect(pos(withCm.nodes)).toEqual(pos(without.nodes));
      const internet = withCm.nodes.find(n => n.type === 'internetNode')!;
      expect(withCm.nodes.find(n => n.id === 'cert-manager')!.position).toEqual({ x: internet.position.x + NODE_W + 80, y: internet.position.y });
      expect(withCm.edges.filter(e => e.target === 'cert-manager')).toEqual([]);
    });
  });
  it('the domain block carries its instance (the path finds the terminating node)', async () => {
    const { nodes } = await buildCanvasFromApi([master, protectedDispatcher], [domain], [], null, 'global', true);
    expect(nodes.find(n => n.id === 'domain-d1')!.data.traefikId).toBe('pp');
  });
});
