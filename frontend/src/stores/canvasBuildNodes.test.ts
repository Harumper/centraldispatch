/**
 * Canvas builder: every master output (direct dispatcher or WAF branch) uses
 * the bus edge; every other layer keeps the default smoothstep. Checked on a app-demo-like topology
 * (one dispatcher behind a WAF, one direct) and on a WAF-free topology.
 */
import { describe, it, expect } from 'vitest';
import { buildCanvasFromApi, LAYER_Y, NODE_H, MASTER_BUS_OFFSET } from './canvasBuildNodes';
import type { TraefikInstance, Domain } from '../types/models';

const master = { id: 'm', name: 'master', role: 'MASTER', parentId: null, status: 'RUNNING' } as unknown as TraefikInstance;
const protectedDispatcher = {
  id: 'pp', name: 'app-demo', role: 'DISPATCHER', parentId: 'm', status: 'RUNNING',
  wafEnabled: true, wafContainerName: 'waf-app-demo', wafMode: 'BLOCK', wafLevel: 'MEDIUM',
} as unknown as TraefikInstance;
const directDispatcher = { id: 'js', name: 'demo-site', role: 'DISPATCHER', parentId: 'm', status: 'RUNNING' } as unknown as TraefikInstance;
const domain = { id: 'd1', name: 'app-demo.fr', provider: 'OVH', syncStatus: 'OK', certificateType: 'LETSENCRYPT', traefikId: 'pp' } as unknown as Domain;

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
    expect((bus.style as { stroke: string }).stroke).toBe('#10b981');
  });
});
