// SPDX-License-Identifier: AGPL-3.0-or-later
/** Canvas selection helpers: node → container / domain / service selection with normalised details, flow descriptor and alert-aware destination; anchors = node wrapper or click point. */
import { describe, it, expect } from 'vitest';
import { nodeAnchor, pointAnchor, popoverSelectionFor } from './canvasSelection';

const flow = { instanceId: 'm1', instanceName: 'master', filter: { routers: ['router-x-root'] }, title: 'x', subtitle: 'x', links: {} };
const traefik = { type: 'traefikNode', data: { id: 'i1', name: 'master', role: 'MASTER' } };
const domainBlock = { type: 'domainBlockNode', data: { id: 'd1', name: 'lab.example.com', certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD', localZone: true, localCheckStatus: 'TXT_MISSING', certCheckStatus: 'EXPIRING', certNotAfter: '2026-10-10T00:00:00Z', routeCount: 2, flow } };
const domainRaw = { type: 'domainNode', data: { id: 'd2', name: 'raw.example.com', certificateType: 'LETSENCRYPT', _count: { routes: 0 }, flow: null } };
const service = { type: 'serviceNode', data: { id: 's1', name: 'Grafana', status: 'ONLINE', loadBalancer: true, lbStrategy: 'ROUND_ROBIN', backends: [{ port: 3000, weight: 1, backend: { host: '10.0.0.5', reachable: false, lastError: 'timeout' } }, { port: 3000, weight: 1, backend: { host: '10.0.0.6', reachable: true } }], flow } };
const click = (x: number, y: number, target?: Element) => ({ clientX: x, clientY: y, currentTarget: target });

describe('popoverSelectionFor', () => {
  it('container node → container stats; internet → internet popover; service group → null', () => {
    expect(popoverSelectionFor(traefik)).toMatchObject({ kind: 'container', sel: { instanceId: 'i1', target: 'traefik' } });
    expect(popoverSelectionFor({ type: 'internetNode', data: {} })).toEqual({ kind: 'internet' });
    // part B: cd-certs and its CA open their info windows (one each)
    expect(popoverSelectionFor({ type: 'certManagerNode', data: { alive: false } })).toEqual({ kind: 'certManager' });
    expect(popoverSelectionFor({ type: 'caNode', data: { directory: 'https://acme-v02.api.letsencrypt.org/directory', satelliteOf: 'cert-manager' } })).toEqual({ kind: 'ca', sel: { directory: 'https://acme-v02.api.letsencrypt.org/directory' } });
    expect(popoverSelectionFor({ type: 'serviceGroupNode', data: { name: 'g' } })).toBeNull();
  });
  it('domain node (block or raw) → cert mode/state, split-DNS, route count, flow, alert-aware destination', () => {
    expect(popoverSelectionFor(domainBlock)).toMatchObject({ kind: 'domain', sel: { id: 'd1', certMode: 'DNS_WILDCARD', localZone: true, localCheckStatus: 'TXT_MISSING', certCheckStatus: 'EXPIRING', routeCount: 2, flow: { filter: { routers: ['router-x-root'] } }, destination: '/domains/d1?tab=dns' } });
    expect(popoverSelectionFor(domainRaw)).toMatchObject({ kind: 'domain', sel: { id: 'd2', certMode: null, localZone: false, routeCount: 0, flow: null, destination: '/domains/d2?tab=routes' } });
  });
  it('service node → status, LB, backends with reachability, flow, destination (backends tab when one is down)', () => {
    const s = popoverSelectionFor(service);
    expect(s).toMatchObject({ kind: 'service', sel: { id: 's1', status: 'ONLINE', loadBalancer: true, lbStrategy: 'ROUND_ROBIN', destination: '/services/s1?tab=backends' } });
    expect(s?.kind === 'service' && s.sel.backends).toEqual([{ host: '10.0.0.5', port: 3000, reachable: false, lastError: 'timeout', weight: 1 }, { host: '10.0.0.6', port: 3000, reachable: true, lastError: null, weight: 1 }]);
  });
});

describe('anchors', () => {
  it('nodeAnchor prefers the React Flow node wrapper, then the event target, then the click point', () => {
    const wrapper = document.createElement('div'); wrapper.className = 'react-flow__node'; wrapper.setAttribute('data-id', 'traefik-i1'); document.body.appendChild(wrapper);
    expect(nodeAnchor(click(1, 2), 'traefik-i1')).toBe(wrapper);
    const other = document.createElement('div');
    expect(nodeAnchor(click(1, 2, other), 'missing')).toBe(other);
    expect(nodeAnchor(click(10, 20), 'missing').getBoundingClientRect()).toMatchObject({ left: 10, top: 20, width: 0 });
    wrapper.remove();
  });
  it('pointAnchor is a zero-size rectangle at the click point', () => {
    expect(pointAnchor(click(100, 50)).getBoundingClientRect()).toMatchObject({ left: 100, right: 100, top: 50, bottom: 50, width: 0, height: 0 });
  });
});
