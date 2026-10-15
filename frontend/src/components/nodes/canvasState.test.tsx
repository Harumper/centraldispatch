// SPDX-License-Identifier: AGPL-3.0-or-later
/** Canvas Lot 1: nodes render the real state they already receive (WAF runtime, S4 local check, certMode, no-route, unreachable backends). */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ReactFlowProvider, type NodeProps } from 'reactflow';
import WafNode from './WafNode';
import DomainBlockNode from './DomainBlockNode';
import DomainNode from './DomainNode';
import ServiceNode from './ServiceNode';

const waf = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('../../hooks/useWafStatus', () => ({ useWafStatus: () => waf.current }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k} ${Object.values(o).join(' ')}` : k) }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const props = (type: string, data: Record<string, unknown>) => ({ id: 'n', type, selected: false, isConnectable: false, xPos: 0, yPos: 0, zIndex: 0, dragging: false, data } as unknown as NodeProps);
const wrap = (el: React.ReactElement) => render(<MemoryRouter><ReactFlowProvider>{el}</ReactFlowProvider></MemoryRouter>); // T4: the domain lock navigates

describe('WafNode runtime', () => {
  const data = { containerName: 'waf-lab', mode: 'BLOCK', level: 'MEDIUM', dispatcherName: 'lab', dispatcherId: 'i1' };
  it('RUNNING → green dot, amber border; STOPPED → red border + "Stopped"; NOT_DEPLOYED → dashed grey "Not deployed"; error → "Status unavailable"', () => {
    waf.current = { data: { status: 'RUNNING' } };
    let r = wrap(<WafNode {...props('wafNode', data)} />);
    expect(screen.getByTestId('waf-runtime')).toHaveTextContent('Running');
    expect(screen.getByTestId('waf-dot')).toHaveClass('bg-green-500');
    expect(r.container.firstElementChild).toHaveClass('border-cat-amber-border');
    r.unmount();
    waf.current = { data: { status: 'STOPPED' } };
    r = wrap(<WafNode {...props('wafNode', data)} />);
    expect(screen.getByTestId('waf-runtime')).toHaveTextContent('Stopped');
    expect(screen.getByTestId('waf-dot')).toHaveClass('bg-red-500');
    expect(r.container.firstElementChild).toHaveClass('border-cat-red-border');
    r.unmount();
    waf.current = { data: { status: 'NOT_DEPLOYED' } };
    r = wrap(<WafNode {...props('wafNode', data)} />);
    expect(screen.getByTestId('waf-runtime')).toHaveTextContent('Not deployed');
    expect(r.container.firstElementChild).toHaveClass('border-dashed');
    r.unmount();
    waf.current = { isError: true };
    wrap(<WafNode {...props('wafNode', data)} />);
    expect(screen.getByTestId('waf-runtime')).toHaveTextContent('Status unavailable');
  });
});

describe('DomainBlockNode state', () => {
  const base = { id: 'd1', name: 'lab.example.test', certificateType: 'LETSENCRYPT', serviceCount: 1, onlineCount: 1, offlineCount: 0 };
  it('certMode on the SSL badge; S4 check + Local DNS on a local zone; "No route" when routeCount is 0', () => {
    let r = wrap(<DomainBlockNode {...props('domainBlockNode', { ...base, certMode: 'HTTP_PER_HOST', localZone: true, localCheckStatus: 'CASCADE_LEAK', localCheckedAt: '2026-09-29T04:00:00Z', routeCount: 0 })} />);
    expect(screen.getByText('SSL · per-host')).toBeInTheDocument();
    expect(screen.getByText('canvas:node.localDns')).toBeInTheDocument();
    expect(screen.getByTestId('local-check')).toHaveTextContent('domains:localCheck.CASCADE_LEAK');
    expect(screen.getByTestId('local-check')).toHaveClass('badge-danger');
    expect(screen.getByTestId('no-route')).toHaveTextContent('node.noRoute');
    r.unmount();
    r = wrap(<DomainBlockNode {...props('domainBlockNode', { ...base, certMode: 'DNS_WILDCARD', localZone: false, localCheckStatus: 'TXT_MISSING', routeCount: 3 })} />);
    expect(screen.getByText('SSL · wildcard')).toBeInTheDocument();
    expect(screen.queryByTestId('local-check')).toBeNull(); // not a local zone → no S4 badge
    expect(screen.queryByTestId('no-route')).toBeNull();
    r.unmount();
    wrap(<DomainBlockNode {...props('domainBlockNode', { ...base, certificateType: 'NONE', localZone: true, localCheckStatus: null, routeCount: 2 })} />);
    expect(screen.getByText('node.noCert')).toBeInTheDocument();
    expect(screen.queryByTestId('local-check')).toBeNull(); // not checked yet
  });
});

describe('DomainBlockNode certificate state (Lot 4)', () => {
  const base = { id: 'd1', name: 'x.example.test', certificateType: 'LETSENCRYPT', serviceCount: 0, onlineCount: 0, offlineCount: 0, routeCount: 1 };
  it('DEFAULT_CERT → red "No certificate"; EXPIRING → amber with the days; STAGING amber; ERROR grey with the error; OK → nothing', () => {
    const soon = new Date(Date.now() + 3 * 86_400_000).toISOString();
    let r = wrap(<DomainBlockNode {...props('domainBlockNode', { ...base, certCheckStatus: 'DEFAULT_CERT' })} />);
    expect(screen.getByTestId('cert-state')).toHaveTextContent('node.noCertificate'); expect(screen.getByTestId('cert-state')).toHaveClass('bg-danger-bg'); r.unmount(); // theme L1: the danger token (dark = red-500/20)
    r = wrap(<DomainBlockNode {...props('domainBlockNode', { ...base, certCheckStatus: 'EXPIRING', certNotAfter: soon })} />);
    expect(screen.getByTestId('cert-state')).toHaveTextContent(/node\.certExpiresIn [23]/); expect(screen.getByTestId('cert-state')).toHaveClass('bg-warning-bg'); r.unmount();
    r = wrap(<DomainBlockNode {...props('domainBlockNode', { ...base, certCheckStatus: 'STAGING' })} />);
    expect(screen.getByTestId('cert-state')).toHaveTextContent('node.stagingCert'); r.unmount();
    r = wrap(<DomainBlockNode {...props('domainBlockNode', { ...base, certCheckStatus: 'ERROR', certError: 'ECONNREFUSED' })} />);
    expect(screen.getByTestId('cert-state')).toHaveTextContent('node.certCheckFailed'); expect(screen.getByTestId('cert-state')).toHaveAttribute('title', 'ECONNREFUSED'); r.unmount();
    wrap(<DomainBlockNode {...props('domainBlockNode', { ...base, certCheckStatus: 'OK' })} />);
    expect(screen.queryByTestId('cert-state')).toBeNull();
  });
});

describe('DomainNode state', () => {
  it('no red border for the dead SYNC_FAILED state; S4 + certMode + no-route badges rendered', () => {
    const r = wrap(<DomainNode {...props('domainNode', { name: 'nas.example.test', syncStatus: 'SYNC_FAILED', certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD', localZone: true, localCheckStatus: 'OK', traefikId: 'i1', routes: [], _count: { routes: 0 } })} />);
    expect(r.container.firstElementChild).not.toHaveClass('border-cat-red-border');
    expect(r.container.firstElementChild).toHaveClass('border-border'); // theme L1: the border token (dark = gray-700)
    expect(screen.getByText('SSL · wildcard')).toBeInTheDocument();
    expect(screen.getByTestId('local-check')).toHaveTextContent('domains:localCheck.OK');
    expect(screen.getByTestId('no-route')).toBeInTheDocument();
  });
});

describe('ServiceNode unreachable backend (B3)', () => {
  const svc = (backends: unknown[]) => ({ name: 'app', status: 'ONLINE', loadBalancer: true, lbStrategy: 'ROUND_ROBIN', backends, routes: [] });
  it('ONLINE service with an unreachable backend → red border, red dot, "1 backend unreachable" naming the error', () => {
    const r = wrap(<ServiceNode {...props('serviceNode', svc([{ id: 'b1', port: 80, protocol: 'http', weight: 1, backend: { host: '10.0.0.9', name: 'nas', reachable: false, lastError: 'DNS lookup failed' } }, { id: 'b2', port: 80, protocol: 'http', weight: 1, backend: { host: '10.0.0.5', name: 'ok', reachable: true } }]))} />);
    expect(r.container.firstElementChild).toHaveClass('border-cat-red-border');
    expect(screen.getByTestId('service-dot')).toHaveClass('bg-red-500');
    expect(screen.getByTestId('backend-unreachable')).toHaveTextContent('1 backend unreachable');
    expect(screen.getByTestId('backend-unreachable')).toHaveAttribute('title', '10.0.0.9: DNS lookup failed');
  });
  it('all backends reachable (or never checked) → service keeps its ONLINE look', () => {
    const r = wrap(<ServiceNode {...props('serviceNode', svc([{ id: 'b1', port: 80, protocol: 'http', weight: 1, backend: { host: '10.0.0.5', name: 'ok' } }]))} />);
    expect(r.container.firstElementChild).toHaveClass('border-cat-green-border');
    expect(screen.queryByTestId('backend-unreachable')).toBeNull();
  });
});
