// SPDX-License-Identifier: AGPL-3.0-or-later
/** Canvas interactive Lot 3: edge → Traefik metrics filter mapping mirrors the backend's deterministic names. */
import { describe, it, expect } from 'vitest';
import { domainSlug, routeSlug, internetFlow, dispatcherFlow, domainFlow, serviceFlow, withFlow, flowSelectionFor } from './canvasEdgeFlow';
import type { TraefikInstance, Domain, Service } from '../types/models';

const master = { id: 'm1', name: 'master', containerName: 'traefik-master', parentId: null } as unknown as TraefikInstance;
const lab = { id: 'd1', name: 'lab', containerName: 'traefik-lab', parentId: 'm1' } as unknown as TraefikInstance;
const domain = { id: 'dom1', name: 'lab-site.example.com', traefikId: 'd1' } as unknown as Domain;
const svc = { id: 's1', name: 'Grafana', routes: [{ id: 'abcdefgh-1234', name: 'Grafana UI', domainId: 'dom1', subdomain: 'grafana' }] } as unknown as Service;

describe('canvasEdgeFlow', () => {
  it('slugs mirror backend naming (dashes doubled, dots → dashes; route slug lowercase alnum)', () => {
    expect(domainSlug('a-b.com')).toBe('a--b-com');
    expect(domainSlug('a.b.com')).toBe('a-b-com');
    expect(routeSlug('Grafana UI')).toBe('grafana-ui');
  });
  it('Internet → Master = websecure entrypoint on the Master', () => {
    expect(internetFlow(master)).toMatchObject({ instanceId: 'm1', filter: { entrypoint: 'websecure' }, links: { instanceId: 'm1' } });
  });
  it('Master → dispatcher (direct or via WAF) = the Master\'s dispatcher service; a master has none', () => {
    expect(dispatcherFlow(lab)).toMatchObject({ instanceId: 'm1', filter: { service: 'service-dispatcher-traefik-lab' }, title: '→ lab', links: { instanceId: 'd1' } });
    expect(dispatcherFlow(master)).toBeNull();
  });
  it('Traefik → domain: dispatcher-owned → root/wildcard/host-* routers on the MASTER; standalone owner → the route routers; no owner/no routes → null', () => {
    expect(domainFlow(domain, lab, [svc])).toMatchObject({ instanceId: 'm1', filter: { routers: ['router-lab--site-example-com-root', 'router-lab--site-example-com-wildcard', 'router-lab--site-example-com-host-*'] } });
    expect(domainFlow({ ...domain, traefikId: 'm1' }, master, [svc])).toMatchObject({ instanceId: 'm1', filter: { routers: ['router-grafana-ui-abcdefgh'] }, subtitle: 'router-grafana-ui-abcdefgh' });
    expect(domainFlow({ ...domain, traefikId: 'm1' }, master, [])).toBeNull();
    expect(domainFlow(domain, undefined, [svc])).toBeNull();
  });
  it('domain → service = service-<routeSlug>-<id8> on the domain\'s instance; no route for that domain → null', () => {
    expect(serviceFlow(svc, 'dom1', lab)).toMatchObject({ instanceId: 'd1', filter: { service: 'service-grafana-ui-abcdefgh' }, title: 'Grafana', links: { serviceId: 's1', domainId: 'dom1' } });
    expect(serviceFlow(svc, 'other', lab)).toBeNull();
  });
  it('withFlow stores the descriptor next to the edge state; flowSelectionFor reads it back (null when absent)', () => {
    const edge = withFlow({ id: 'e', source: 'a', target: 'b', data: { state: 'healthy' } }, internetFlow(master));
    expect(edge.data).toMatchObject({ state: 'healthy', flow: { instanceId: 'm1' } });
    expect(flowSelectionFor(edge)).toMatchObject({ filter: { entrypoint: 'websecure' } });
    expect(flowSelectionFor(withFlow({ id: 'e2', source: 'a', target: 'b', data: { state: 'down' } }, null))).toBeNull();
  });
});
