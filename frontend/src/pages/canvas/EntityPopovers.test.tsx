// SPDX-License-Identifier: AGPL-3.0-or-later
/** Domain and service popovers: info rows from the node, the node's Traefik metrics through the shared flow block (polled), the no-descriptor message, and the link to the detail page. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import DomainPopover from './DomainPopover';
import ServicePopover from './ServicePopover';
import type { DomainPopoverData, ServicePopoverData } from './canvasSelection';

const api = vi.hoisted(() => ({ getMetrics: vi.fn(async (): Promise<{ data: unknown }> => ({ data: {} })) }));
vi.mock('../../services/api', () => ({ traefikApi: { getMetrics: api.getMetrics } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }) }));

const flow = { instanceId: 'm1', instanceName: 'master', filter: { routers: ['router-lab-example-com-root', 'router-lab-example-com-wildcard', 'router-lab-example-com-host-*'] }, title: 'lab.example.com', subtitle: 'routers', links: { domainId: 'd1' } };
const metrics = { instance: { id: 'm1', name: 'master' }, sampledAt: '2026-10-02T10:00:00Z', available: true, flow: { scope: 'router', names: [], found: true, requestsTotal: 200, byClass: { '2xx': 180, '3xx': 0, '4xx': 20, '5xx': 0, other: 0 }, byCode: {}, durationCount: 200, durationSumSec: 20, avgMs: 100, p95Ms: 350, openConnections: null } };
const domain: DomainPopoverData = { id: 'd1', name: 'lab.example.com', certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD', localZone: true, localCheckStatus: 'OK', localCheckedAt: null, certCheckStatus: 'EXPIRING', certNotAfter: new Date(Date.now() + 9 * 86400_000 + 3600_000).toISOString(), certError: null, routeCount: 3, flow, destination: '/domains/d1?tab=certificate' };
const service: ServicePopoverData = { id: 's1', name: 'Grafana', status: 'ONLINE', host: null, port: null, loadBalancer: true, lbStrategy: 'ROUND_ROBIN', backends: [{ host: '10.0.0.5', port: 3000, reachable: false, lastError: 'timeout', weight: 1 }, { host: '10.0.0.6', port: 3000, reachable: true, lastError: null, weight: 1 }], flow: { ...flow, filter: { service: 'service-grafana-abcdefgh' } }, destination: '/services/s1?tab=backends' };
const wrap = (ui: React.ReactElement) => render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider></MemoryRouter>);

describe('DomainPopover', () => {
  beforeEach(() => api.getMetrics.mockReset());
  it('shows SSL/cert mode, cert state with days left, split-DNS status, routes, the domain metrics (routers filter) and the detail link', async () => {
    api.getMetrics.mockResolvedValue({ data: metrics });
    wrap(<DomainPopover selection={domain} windowId="w1" onClose={vi.fn()} />);
    const pop = await screen.findByTestId('domain-popover');
    expect(screen.getByTestId('domain-info')).toHaveTextContent('SSL · wildcard');
    expect(pop).toHaveTextContent('EXPIRING · canvas:entity.daysLeft:{"count":9}');
    expect(pop).toHaveTextContent('OK'); // split-DNS
    expect(pop).toHaveTextContent('3');
    await screen.findByTestId('flow-metrics');
    expect(api.getMetrics).toHaveBeenCalledWith('m1', flow.filter);
    expect(pop).toHaveTextContent('90 %');
    expect(screen.getByRole('link', { name: 'canvas:actions.openPage' })).toHaveAttribute('href', '/domains/d1?tab=certificate');
    expect(screen.getByTestId('popover-manage-tls')).toHaveAttribute('href', '/certificates/domain/d1'); // maison TLS C3
  });
  it('without a flow descriptor: info still shown, "no metrics" message, no request', async () => {
    wrap(<DomainPopover selection={{ ...domain, flow: null, localZone: false, routeCount: 0 }} windowId="w1" onClose={vi.fn()} />);
    const pop = await screen.findByTestId('domain-popover');
    expect(screen.getByTestId('flow-none')).toBeInTheDocument();
    expect(pop).toHaveTextContent('canvas:entity.public');
    expect(pop).toHaveTextContent('canvas:entity.noRoute');
    expect(api.getMetrics).not.toHaveBeenCalled();
  });
});

describe('ServicePopover', () => {
  beforeEach(() => api.getMetrics.mockReset());
  it('shows status with unreachable count, LB strategy, backends with reachability, the service metrics and the detail link', async () => {
    api.getMetrics.mockResolvedValue({ data: metrics });
    wrap(<ServicePopover selection={service} windowId="w1" onClose={vi.fn()} />);
    const pop = await screen.findByTestId('service-popover');
    expect(screen.getByTestId('service-info')).toHaveTextContent('ONLINE · canvas:entity.unreachableCount:{"count":1}');
    expect(screen.getByTestId('service-info')).toHaveTextContent('round robin · canvas:entity.backendCount:{"count":2}');
    const backends = screen.getByTestId('service-backends');
    expect(backends).toHaveTextContent('10.0.0.5:3000');
    expect(backends).toHaveTextContent('canvas:entity.unreachable');
    expect(backends).toHaveTextContent('canvas:entity.reachable');
    await screen.findByTestId('flow-metrics');
    expect(api.getMetrics).toHaveBeenCalledWith('m1', { service: 'service-grafana-abcdefgh' });
    expect(pop).toHaveTextContent('350 ms');
    expect(screen.getByRole('link', { name: 'canvas:actions.openPage' })).toHaveAttribute('href', '/services/s1?tab=backends');
  });
});
