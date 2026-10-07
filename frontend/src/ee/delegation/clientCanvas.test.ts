// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation D4 — the client canvas: its sub-tree plus the parent Master and Internet as
 * SILHOUETTES (own node type / flag, no data, no panel, no Internet metrics), Master hops read
 * through its own dispatcher (edge-metrics), the silhouette never reaching non-canvas pages.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../services/httpClient', () => ({ default: { get: api.get, post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const { buildCanvasFromApi } = await import('../../stores/canvasBuildNodes');
const { popoverSelectionFor } = await import('../../pages/canvas/canvasSelection');
const { flowQueryOptions } = await import('../../pages/canvas/edgeFlow');
const { traefikApi } = await import('../../services/traefikApi');
import type { TraefikInstance, Domain } from '../../types/models';

const master = { id: 'm1', role: 'MASTER', silhouette: true } as unknown as TraefikInstance;
const disp = { id: 'd1', name: 'disp-a', role: 'DISPATCHER', status: 'RUNNING', parentId: 'm1', containerName: 'traefik-disp-a', wafEnabled: false } as unknown as TraefikInstance;
const domain = { id: 'dom1', name: 'a.test', traefikId: 'd1', routes: [] } as unknown as Domain;

beforeEach(() => api.get.mockReset());

describe('client canvas', () => {
  it('the Master is a silhouette node, Internet a silhouette, and the Internet → Master hop carries no metrics', async () => {
    const { nodes, edges } = await buildCanvasFromApi([master, disp], [domain], [], null, 'global', true);
    expect(nodes.find((n) => n.id === 'traefik-m1')).toMatchObject({ type: 'silhouetteNode', data: { id: 'm1', role: 'MASTER', silhouette: true } });
    expect(nodes.find((n) => n.id === 'traefik-d1')?.type).toBe('traefikNode');
    expect(nodes.find((n) => n.id === 'internet-main')?.data).toMatchObject({ silhouette: true });
    expect((edges.find((e) => e.id === 'edge-internet-m1')?.data as { flow?: unknown }).flow).toBeUndefined();
  });
  it('the Master → dispatcher and Traefik → domain hops carry the client edge (read via its own dispatcher)', async () => {
    const { nodes, edges } = await buildCanvasFromApi([master, disp], [domain], [], null, 'global', true);
    expect((edges.find((e) => e.id === 'edge-t-m1-d1')?.data as { flow: { edge: unknown } }).flow.edge).toEqual({ instanceId: 'd1', hop: 'dispatcher' });
    expect((nodes.find((n) => n.id === 'domain-dom1')?.data as { flow: { edge: unknown } }).flow.edge).toEqual({ instanceId: 'd1', hop: 'domain', domainId: 'dom1' });
  });
  it('an admin canvas (real Master) is unchanged: traefikNode, Internet metrics on the Master', async () => {
    const realMaster = { id: 'm1', name: 'master', role: 'MASTER', status: 'RUNNING', parentId: null, containerName: 'traefik-master' } as unknown as TraefikInstance;
    const { nodes, edges } = await buildCanvasFromApi([realMaster, disp], [domain], [], null, 'global', true);
    expect(nodes.find((n) => n.id === 'traefik-m1')?.type).toBe('traefikNode');
    expect(nodes.find((n) => n.id === 'internet-main')?.data).not.toHaveProperty('silhouette');
    expect((edges.find((e) => e.id === 'edge-internet-m1')?.data as { flow: { filter: unknown } }).flow.filter).toEqual({ entrypoint: 'websecure' });
  });
  it('clicking a silhouette (Master or Internet) opens nothing', () => {
    expect(popoverSelectionFor({ type: 'silhouetteNode', data: { id: 'm1', role: 'MASTER', silhouette: true } })).toBeNull();
    expect(popoverSelectionFor({ type: 'internetNode', data: { name: 'Internet', silhouette: true } })).toBeNull();
    expect(popoverSelectionFor({ type: 'internetNode', data: { name: 'Internet' } })).toEqual({ kind: 'internet' });
  });
  it('a client reads a Master hop through edge-metrics on ITS dispatcher; an admin keeps the direct Master read', async () => {
    const sel = { instanceId: 'm1', instanceName: 'disp-a', filter: { service: 'service-dispatcher-traefik-disp-a' }, title: '', subtitle: '', links: {}, edge: { instanceId: 'd1', hop: 'dispatcher' as const } };
    api.get.mockResolvedValue({ data: {} });
    await flowQueryOptions(sel, true).queryFn();
    expect(api.get).toHaveBeenLastCalledWith('/traefik/instances/d1/edge-metrics', { params: { hop: 'dispatcher', domainId: undefined } });
    await flowQueryOptions(sel, false).queryFn();
    expect(api.get).toHaveBeenLastCalledWith('/traefik/instances/m1/metrics', expect.anything());
  });
  it('pages other than the canvas never see the silhouette (getInstances drops it; getTopology keeps it)', async () => {
    api.get.mockResolvedValue({ data: [master, disp] });
    expect((await traefikApi.getInstances()).data.map((i) => i.id)).toEqual(['d1']);
    expect((await traefikApi.getTopology()).data).toHaveLength(2);
  });
});
