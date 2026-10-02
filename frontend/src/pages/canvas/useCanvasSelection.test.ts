/** Canvas selection: container node → stats anchored to the node wrapper; edge → flow at the click point; domain / service node → normalised details + their flow descriptor + destination; one at a time; close clears. */
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCanvasSelection, nodeAnchor, pointAnchor, popoverSelectionFor } from './useCanvasSelection';

const flow = { instanceId: 'm1', instanceName: 'master', filter: { routers: ['router-x-root'] }, title: 'x', subtitle: 'x', links: {} };
const traefik = { id: 'traefik-i1', type: 'traefikNode', data: { id: 'i1', name: 'master', role: 'MASTER' }, position: { x: 0, y: 0 } };
const edge = { id: 'e1', source: 'a', target: 'b', data: { state: 'healthy', flow: { ...flow, filter: { entrypoint: 'websecure' } } } };
const domainBlock = { type: 'domainBlockNode', data: { id: 'd1', name: 'lab.example.com', certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD', localZone: true, localCheckStatus: 'TXT_MISSING', certCheckStatus: 'EXPIRING', certNotAfter: '2026-10-10T00:00:00Z', routeCount: 2, flow } };
const domainRaw = { type: 'domainNode', data: { id: 'd2', name: 'raw.example.com', certificateType: 'LETSENCRYPT', _count: { routes: 0 }, flow: null } };
const service = { type: 'serviceNode', data: { id: 's1', name: 'Grafana', status: 'ONLINE', loadBalancer: true, lbStrategy: 'ROUND_ROBIN', backends: [{ port: 3000, weight: 1, backend: { host: '10.0.0.5', reachable: false, lastError: 'timeout' } }, { port: 3000, weight: 1, backend: { host: '10.0.0.6', reachable: true } }], flow } };
const click = (x: number, y: number, target?: Element) => ({ clientX: x, clientY: y, currentTarget: target } as unknown as React.MouseEvent);

describe('popoverSelectionFor', () => {
  it('container node → container stats; internet / service group → null', () => {
    expect(popoverSelectionFor(traefik)).toMatchObject({ kind: 'container', sel: { instanceId: 'i1', target: 'traefik' } });
    expect(popoverSelectionFor({ type: 'internetNode', data: {} })).toBeNull();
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
  it('nodeAnchor prefers the React Flow node wrapper (moves with the canvas), then the event target, then the click point', () => {
    const wrapper = document.createElement('div'); wrapper.className = 'react-flow__node'; wrapper.setAttribute('data-id', 'traefik-i1'); document.body.appendChild(wrapper);
    expect(nodeAnchor(click(1, 2), 'traefik-i1')).toBe(wrapper);
    const other = document.createElement('div');
    expect(nodeAnchor(click(1, 2, other), 'missing')).toBe(other);
    expect(nodeAnchor(click(10, 20), 'missing').getBoundingClientRect()).toMatchObject({ left: 10, top: 20, width: 0 });
    wrapper.remove();
  });
  it('pointAnchor is a zero-size virtual element at the click point with the edge as context', () => {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const a = pointAnchor(click(100, 50, g));
    expect(a.getBoundingClientRect()).toMatchObject({ x: 100, y: 50, left: 100, right: 100, top: 50, bottom: 50, width: 0, height: 0 });
    expect(a.contextElement).toBe(g);
  });
});

describe('useCanvasSelection', () => {
  it('one selection at a time: node → container, edge → flow (replaces), domain → domain, close → null, non-mapped node → null', () => {
    const { result } = renderHook(() => useCanvasSelection());
    act(() => result.current.onNodeClick(click(5, 5), traefik as never));
    expect(result.current.selection).toMatchObject({ kind: 'container', sel: { instanceId: 'i1' } });
    expect(result.current.selection?.anchor.getBoundingClientRect().left).toBe(5);
    act(() => result.current.onEdgeClick(click(300, 200), edge as never));
    expect(result.current.selection).toMatchObject({ kind: 'flow', sel: { filter: { entrypoint: 'websecure' } } });
    expect(result.current.selection?.anchor.getBoundingClientRect()).toMatchObject({ left: 300, top: 200 });
    act(() => result.current.onNodeClick(click(0, 0), { id: 'domain-d1', ...domainBlock } as never));
    expect(result.current.selection).toMatchObject({ kind: 'domain', sel: { id: 'd1' } });
    act(() => result.current.close());
    expect(result.current.selection).toBeNull();
    act(() => result.current.onNodeClick(click(0, 0), { id: 'i', type: 'internetNode', data: {} } as never));
    expect(result.current.selection).toBeNull();
  });
});
