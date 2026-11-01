// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot T1 — the core side of « an agent covers this domain »: the « By domain » card and the Termination tab mount the
 * Pro agent module's read-only marks (through eeModules) ONLY for an admin, the agent module on, the Pro code present —
 * never in the core edition. The termination itself is untouched: the pill still says MASTER / DISPATCHER.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore';
import TlsDomainCard from './TlsDomainCard';
import AxisHost from '../../test/AxisHost';
import type { DomainTls } from '../../lib/tlsHouse';

const st = vi.hoisted(() => ({ ee: true, agent: true }));
vi.mock('../../eeModules', () => ({
  isEeAvailable: () => st.ee,
  eeLazy: (_m: string, name: string) => ({ domainId, domainName, backends }: { domainId: string; domainName?: string; backends?: unknown }) => <span data-testid={`ee-${name}`} data-domain={domainId} data-name={domainName} data-backends={backends ? JSON.stringify(backends) : undefined} />,
}));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, delegation: false, masterHa: false, agent: st.agent }) }));
vi.mock('../../services/api', () => ({
  domainApi: { updateDomain: vi.fn(), analyzeWildcards: async () => ({ data: { routesAnalyzed: 0, missingWildcards: [] } }), syncWildcards: vi.fn(), checkDelegation: vi.fn() },
  routeApi: { getRoutes: async () => ({ data: [] }) },
  settingsApi: { getSettings: async () => ({ data: {} }), getAcmeStatus: async () => ({ data: { dns01Configured: true } }) },
  traefikApi: { getInstances: async () => ({ data: [{ id: 'm', name: 'master', role: 'MASTER', parentId: null }, { id: 'disp', name: 'edge', role: 'DISPATCHER', parentId: 'm', wafEnabled: false }] }) },
  ovhApi: { getCredentials: async () => ({ data: [] }) },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const d = { id: 'd1', name: 'shop.example.net', traefikId: 'disp', certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD', wildcardSans: [], acmeCredentialId: null, tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER' };
const junction = (backendId: string, name: string) => ({ backendId, backend: { id: backendId, name } });
const services = [{ service: { id: 's1', backends: [junction('b1', 'web-1'), junction('b2', 'db-2')] } }, { service: { id: 's2', backends: [junction('b1', 'web-1')] } }];
const v = { domain: d, cert: { tone: 'ok', status: 'OK', notAfter: null, managed: [] }, termination: { wish: 'MASTER', active: 'MASTER', handover: false }, waf: { on: false, mode: null, level: null }, backend: { head: null, services } } as unknown as DomainTls;
const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);
const asRole = (role: string) => useAuthStore.setState({ user: { id: 'u1', username: 'u', role, permissions: ['domains:write', 'settings:write'] } as never, isAuthenticated: true, isLoading: false });

beforeEach(() => { st.ee = true; st.agent = true; asRole('ADMIN'); });

describe('lot T1 — agent coverage marks (core side)', () => {
  it('the card: the mark sits next to the termination pill, for this domain; the pill still says where TLS ends', async () => {
    wrap(<TlsDomainCard v={v} />);
    expect(await screen.findByTestId('ee-AgentCoverageMark')).toHaveAttribute('data-domain', 'd1');
    expect(screen.getByTestId('tls-termination')).toHaveAttribute('data-active', 'MASTER');
  });

  it('the Termination tab: the mark and the coverage / attachment in the termination section, nothing to save', async () => {
    wrap(<AxisHost v={v} />);
    const section = await screen.findByTestId('axis-a-termination');
    expect(section.querySelector('[data-testid="ee-AgentCoverageMark"]')).toHaveAttribute('data-domain', 'd1');
    expect(section.querySelector('[data-testid="ee-DomainAgentCoverage"]')).toHaveAttribute('data-domain', 'd1');
    // lot IA-2b: the agent is Q2's option (« re-encrypted, certificate installed by an agent »), never a Q1 termination
    expect(within(screen.getByTestId('termination-q2-block')).getByTestId('ee-DomainAgentCoverage')).toBeInTheDocument();
    expect(within(screen.getByTestId('termination-q1-block')).queryByTestId('ee-DomainAgentCoverage')).toBeNull();
    // lot T3.2: the attachment gets the domain's name and the backends its services reach, once each
    const attach = section.querySelector('[data-testid="ee-DomainAgentCoverage"]')!;
    expect(attach).toHaveAttribute('data-name', 'shop.example.net');
    expect(JSON.parse(attach.getAttribute('data-backends')!)).toEqual([{ id: 'b1', name: 'web-1' }, { id: 'b2', name: 'db-2' }]);
    expect(screen.queryByTestId('axis-a-bar')).toBeNull(); // nothing to save
  });

  it('lot T6c — an operator: the marks, the attachment and the per-host passthrough are mounted (the server judges each)', async () => {
    asRole('OPERATOR');
    wrap(<AxisHost v={v} />);
    const section = await screen.findByTestId('axis-a-termination');
    for (const name of ['AgentCoverageMark', 'DomainAgentCoverage', 'HostPassthrough']) expect(section.querySelector(`[data-testid="ee-${name}"]`)).toHaveAttribute('data-domain', 'd1');
  });

  it('lot passthrough P4 — « On the backend » per host: in the Termination block, never inside Q1 (never a termination value)', async () => {
    wrap(<AxisHost v={v} />);
    const section = await screen.findByTestId('axis-a-termination');
    expect(section.querySelector('[data-testid="ee-HostPassthrough"]')).toHaveAttribute('data-domain', 'd1');
    expect(within(screen.getByTestId('termination-q1-block')).queryByTestId('ee-HostPassthrough')).toBeNull();
    expect(within(screen.getByTestId('termination-q1')).getAllByRole('radio').map((r) => (r as HTMLInputElement).value)).toEqual(['MASTER', 'DISPATCHER']);
  });

  it.each([
    ['a viewer (lot T6c: an operator sees them, the server filters)', () => asRole('VIEWER')],
    ['the agent module off', () => { st.agent = false; }],
    ['the core edition (no Pro code)', () => { st.ee = false; }],
  ])('%s: no mark, no list', async (_label, setup) => {
    setup();
    wrap(<><TlsDomainCard v={v} /><AxisHost v={v} /></>);
    await screen.findByTestId('axis-a-termination');
    expect(screen.queryByTestId('ee-AgentCoverageMark')).toBeNull();
    expect(screen.queryByTestId('ee-DomainAgentCoverage')).toBeNull();
    expect(screen.queryByTestId('ee-HostPassthrough')).toBeNull(); // lot passthrough P4: admin + module + Pro code
  });
});
