// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Vue transit TLS, lot T2 — the linear view renders what transitPath computes: one line per path, the six
 * states, the axis B hole ringed and counted, the edge certificate's real state, the handover, the edge cases.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TransitTlsSection from './TransitTlsSection';
import type { Domain } from '../../../types/models';

const data = vi.hoisted(() => ({
  services: [] as unknown[], instances: [] as unknown[], inventory: [] as unknown[],
  status: { state: { summary: { masterTlsSource: 'CD_FILES' } } } as unknown,
  features: { ready: true, agent: false },
}));
vi.mock('../../../services/api', () => ({
  serviceApi: { getServices: async () => ({ data: data.services }) },
  traefikApi: { getInstances: async () => ({ data: data.instances }) },
  certManagerApi: { getStatus: async () => data.status, inventory: async () => data.inventory },
}));
vi.mock('../../../hooks/useFeatures', () => ({ useFeatures: () => data.features }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: { count?: number }) => (o?.count !== undefined ? `${k}:${o.count}` : k) }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const master = { id: 'm', name: 'master', parentId: null };
const disp = { id: 'd', name: 'disp', parentId: 'm', wafEnabled: true, wafContainerName: 'waf-d' };
const domain = (over: Record<string, unknown> = {}) => ({ id: 'dom', name: 'example.net', traefikId: 'd', certMode: 'DNS_WILDCARD', tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER', dispatcherCustody: 'ISOLATED', ...over }) as unknown as Domain;
const junction = (host: string, protocol: string, meshNodeId: string | null = null) => ({ backendId: `b-${host}`, port: 443, protocol, backend: { id: `b-${host}`, name: host, host, meshNodeId } });
const svc = (id: string, over: Record<string, unknown> = {}) => ({ id, name: `svc-${id}`, routes: [{ domainId: 'dom', type: 'HTTP' }], backends: [junction('10.0.0.5', 'http')], ...over });
const renderIt = (d: Domain = domain()) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TransitTlsSection domain={d} /></QueryClientProvider>);

describe('TransitTlsSection', () => {
  beforeEach(() => { data.instances = [master, disp]; data.inventory = []; data.features = { ready: true, agent: false }; });

  it('one line per path; Master terminates: Internet ─🔒✔─ Master ─🔓─ WAF ─🔓─ Dispatcher ─🔓─ backend, the clear hops after termination ringed and counted', async () => {
    data.services = [svc('a')];
    renderIt();
    const row = (await screen.findAllByTestId('transit-row'))[0];
    expect(within(row).getAllByTestId(/^transit-node-/).map((n) => n.dataset.testid)).toEqual(['transit-node-internet', 'transit-node-master', 'transit-node-waf', 'transit-node-dispatcher', 'transit-node-backend']);
    expect(within(row).getByTestId('transit-node-master')).toHaveTextContent('transit.terminates · transit.owner.CD · transit.mode.DNS_WILDCARD · transit.custody.CENTRAL');
    expect(within(row).getByTestId('transit-node-dispatcher')).toHaveTextContent('transit.crossed');
    expect(within(row).getAllByTestId('transit-seg-clear').every((s) => s.dataset.gap === 'true')).toBe(true);
    expect(within(row).getByTestId('transit-seg-verified').dataset.gap).toBeUndefined();
    expect(screen.getByTestId('transit-gap-summary')).toHaveTextContent('transit.gaps:3');
  });

  it('the six states are each rendered where they occur; 🔒⚠ and 🔒❓ are ringed; a VPN backend reads « remote (VPN) »', async () => {
    data.services = [
      svc('v', { backends: [junction('nas.example.net', 'https')] }),
      svc('u', { insecureSkipVerify: true, backends: [junction('nas.example.net', 'https')] }),
      svc('i', { backends: [junction('10.0.0.9', 'https')] }),
      svc('t', { backends: [junction('100.64.0.2', 'http', 'n1')] }),
    ];
    renderIt(domain({ tlsTerminationActive: 'DISPATCHER', tlsTermination: 'DISPATCHER' }));
    await screen.findAllByTestId('transit-row');
    for (const s of ['verified', 'unverified', 'unverifiable', 'passthrough', 'tunnel']) expect(screen.getAllByTestId(`transit-seg-${s}`).length).toBeGreaterThan(0);
    expect(screen.getByTestId('transit-seg-unverified').dataset.gap).toBe('true');
    expect(screen.getByTestId('transit-seg-unverifiable').dataset.gap).toBe('true');
    expect(screen.getAllByTestId('transit-node-backend').some((n) => n.textContent?.includes('transit.location.vpn'))).toBe(true);
    expect(screen.getAllByTestId('transit-waf-bypassed').length).toBe(4); // passthrough bypasses this Dispatcher's WAF
    expect(screen.getByTestId('transit-legend')).toHaveTextContent('transit.limit');
  });

  it('handover flagged; the edge certificate\'s real state (inventory) shown beside, staging included', async () => {
    data.services = [svc('a')];
    data.inventory = [{ id: 'c', state: 'EXPIRING', staging: true, owner: { kind: 'CD' }, cran: { domain: { id: 'dom', name: 'example.net' } } }];
    renderIt(domain({ tlsTermination: 'DISPATCHER', tlsTerminationActive: 'MASTER' }));
    expect(await screen.findByTestId('transit-handover')).toHaveTextContent('transit.handover');
    const edge = await screen.findByTestId('transit-edge-cert');
    expect(edge).toHaveTextContent('transit.staging');
    expect(within(edge).getByTestId('cert-state-badge')).toBeInTheDocument();
  });

  it('edge cases: no backend (edge part, flagged), UDP (listed, not drawn), TCP on an internal Dispatcher (said), no instance (reason)', async () => {
    data.services = [svc('n', { backends: [] }), svc('udp', { routes: [{ domainId: 'dom', type: 'UDP' }] }), svc('tcp', { routes: [{ domainId: 'dom', type: 'TCP', tlsEnabled: true, serviceUrl: 'db:5432' }] })];
    const a = renderIt();
    const rows = await screen.findAllByTestId('transit-row');
    expect(rows.map((r) => within(r).queryByTestId('transit-unsupported')?.textContent)).toEqual(['transit.unsupported.noBackend', 'transit.unsupported.UDP', 'transit.unsupported.tcpNotExposed']);
    expect(within(rows[0]).getAllByTestId(/^transit-node-/)).toHaveLength(4); // the edge part is still drawn
    a.unmount();
    renderIt(domain({ traefikId: null }));
    expect(await screen.findByTestId('transit-reason')).toHaveTextContent('transit.reason.noInstance');
  });

  it('the cert agent is mentioned only when the edition carries it (Pro) — never in the core', async () => {
    data.services = [svc('a')];
    renderIt();
    await screen.findAllByTestId('transit-row');
    expect(screen.queryByTestId('transit-agent')).toBeNull();
  });

  it('T5 — agents on: a backend whose junction carries certAgent reads « certificate agent »; agents off: never, even if sent', async () => {
    const withAgent = { ...junction('nas.example.net', 'https'), backend: { ...junction('nas.example.net', 'https').backend, certAgent: { id: 'k1' } } };
    data.services = [svc('a', { backends: [withAgent, junction('10.0.0.5', 'http')] })];
    data.features = { ready: true, agent: true };
    const a = renderIt();
    const rows = await screen.findAllByTestId('transit-row');
    expect(rows.map((r) => !!r.querySelector('[data-testid="transit-agent"]'))).toEqual([true, false]);
    a.unmount();
    data.features = { ready: true, agent: false };
    renderIt();
    await screen.findAllByTestId('transit-row');
    expect(screen.queryByTestId('transit-agent')).toBeNull();
  });
});
