// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Vue transit TLS — the connected flow renders what transitPath computes (folded by transitGraph): the shared prefix
 * once, the six states on the edges, the axis B hole ringed and counted, the edge certificate's real state, the
 * handover, the edge cases. jsdom draws no full React Flow: TransitFlow is replaced by its REAL hop cards and pills.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactFlowProvider, type NodeProps } from 'reactflow';
import TransitTlsSection from './TransitTlsSection';
import TransitHopNode, { type HopData } from './TransitHopNode';
import TransitSegmentPill from './TransitSegmentPill';
import type { TransitGraph } from '../../../lib/transitGraph';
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
  domainApi: { getDomains: async () => ({ data: [] }) },
}));
vi.mock('./TransitFlow', () => ({ default: ({ graph, showAgent }: { graph: TransitGraph; showAgent: boolean }) => (
  <ReactFlowProvider><div data-testid="transit-flow">
    {graph.nodes.map((n) => <TransitHopNode key={n.id} {...({ id: n.id, data: { node: n.node, showAgent } } as unknown as NodeProps<HopData>)} />)}
    {graph.edges.map((e) => <TransitSegmentPill key={e.id} edge={e} />)}
  </div></ReactFlowProvider>
) }));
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
  const flow = async () => screen.findByTestId('transit-flow');

  it('ONE connected flow, the shared prefix drawn once: Internet ─🔒✔─ Master ─🔓─ WAF ─🔓─ Dispatcher ─🔓─ backends; the clear hops after termination ringed and counted', async () => {
    data.services = [svc('a'), svc('b', { backends: [junction('10.0.0.6', 'http')] })];
    renderIt();
    const f = await flow();
    expect(within(f).getAllByTestId(/^transit-node-/).map((n) => n.dataset.testid)).toEqual(['transit-node-internet', 'transit-node-master', 'transit-node-waf', 'transit-node-dispatcher', 'transit-node-backend', 'transit-node-backend']);
    expect(within(f).getByTestId('transit-node-master')).toHaveTextContent('transit.terminates' + 'transit.owner.CD' + 'transit.mode.DNS_WILDCARD' + 'transit.custody.CENTRAL');
    expect(within(f).getByTestId('transit-node-dispatcher')).toHaveTextContent('transit.crossed');
    expect(within(f).getAllByTestId('transit-seg-verified')).toHaveLength(1); // Internet → Master, once for both services
    expect(within(f).getAllByTestId('transit-seg-clear').every((x) => x.dataset.gap === 'true')).toBe(true);
    expect(screen.getByTestId('transit-gap-summary')).toHaveTextContent('transit.gaps:6');
  });

  it('the six states are each drawn where they occur; 🔒⚠ and 🔒❓ are ringed; a VPN backend reads « remote (VPN) »; the WAF bypass said once', async () => {
    data.services = [
      svc('v', { backends: [junction('nas.example.net', 'https')] }),
      svc('u', { insecureSkipVerify: true, backends: [junction('nas.example.net', 'https')] }),
      svc('i', { backends: [junction('10.0.0.9', 'https')] }),
      svc('t', { backends: [junction('100.64.0.2', 'http', 'n1')] }),
    ];
    renderIt(domain({ tlsTerminationActive: 'DISPATCHER', tlsTermination: 'DISPATCHER' }));
    await flow();
    for (const st of ['verified', 'unverified', 'unverifiable', 'passthrough', 'tunnel']) expect(screen.getAllByTestId(`transit-seg-${st}`).length).toBeGreaterThan(0);
    expect(screen.getByTestId('transit-seg-unverified').dataset.gap).toBe('true');
    expect(screen.getByTestId('transit-seg-unverifiable').dataset.gap).toBe('true');
    expect(screen.getAllByTestId('transit-node-backend').some((n) => n.textContent?.includes('transit.location.vpn'))).toBe(true);
    expect(screen.getAllByTestId('transit-waf-bypassed')).toHaveLength(1); // one banner naming the services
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

  it('edge cases: no backend (edge part drawn, listed), UDP and TCP on an internal Dispatcher (listed, not drawn), no instance (reason)', async () => {
    data.services = [svc('n', { backends: [] }), svc('udp', { routes: [{ domainId: 'dom', type: 'UDP' }] }), svc('tcp', { routes: [{ domainId: 'dom', type: 'TCP', tlsEnabled: true, serviceUrl: 'db:5432' }] })];
    const a = renderIt();
    const listed = await screen.findAllByTestId('transit-listed-path');
    expect(listed.map((r) => within(r).getByTestId('transit-unsupported').textContent)).toEqual(['transit.unsupported.noBackend', 'transit.unsupported.UDP', 'transit.unsupported.tcpNotExposed']);
    expect(within(await flow()).getAllByTestId(/^transit-node-/)).toHaveLength(4); // the edge part is still drawn
    a.unmount();
    renderIt(domain({ traefikId: null }));
    expect(await screen.findByTestId('transit-reason')).toHaveTextContent('transit.reason.noInstance');
  });

  it('the cert agent is mentioned only when the edition carries it (Pro) — never in the core', async () => {
    data.services = [svc('a')];
    renderIt();
    await flow();
    expect(screen.queryByTestId('transit-agent')).toBeNull();
  });

  it('T5 — agents on: a backend whose junction carries certAgent reads « certificate agent »; agents off: never, even if sent', async () => {
    const withAgent = { ...junction('nas.example.net', 'https'), backend: { ...junction('nas.example.net', 'https').backend, certAgent: { id: 'k1' } } };
    data.services = [svc('a', { backends: [withAgent, junction('10.0.0.5', 'http')] })];
    data.features = { ready: true, agent: true };
    const a = renderIt();
    const backends = within(await flow()).getAllByTestId('transit-node-backend');
    expect(backends.map((r) => !!r.querySelector('[data-testid="transit-agent"]'))).toEqual([true, false]);
    a.unmount();
    data.features = { ready: true, agent: false };
    renderIt();
    await flow();
    expect(screen.queryByTestId('transit-agent')).toBeNull();
  });
});
