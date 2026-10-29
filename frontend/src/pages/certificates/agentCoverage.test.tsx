// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot T1 — the core side of « an agent covers this domain »: the « By domain » card and the Termination tab mount the
 * Pro agent module's read-only marks (through eeModules) ONLY for an admin, the agent module on, the Pro code present —
 * never in the core edition. The termination itself is untouched: the pill still says MASTER / DISPATCHER.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore';
import TlsDomainCard from './TlsDomainCard';
import TlsAxisA from './TlsAxisA';
import type { DomainTls } from '../../lib/tlsHouse';

const st = vi.hoisted(() => ({ ee: true, agent: true }));
vi.mock('../../eeModules', () => ({
  isEeAvailable: () => st.ee,
  eeLazy: (_m: string, name: string) => ({ domainId }: { domainId: string }) => <span data-testid={`ee-${name}`} data-domain={domainId} />,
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
const v = { domain: d, cert: { tone: 'ok', status: 'OK', notAfter: null, managed: [] }, termination: { wish: 'MASTER', active: 'MASTER', handover: false }, waf: { on: false, mode: null, level: null }, backend: { head: null, services: [] } } as unknown as DomainTls;
const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);
const asRole = (role: string) => useAuthStore.setState({ user: { id: 'u1', username: 'u', role, permissions: ['domains:write', 'settings:write'] } as never, isAuthenticated: true, isLoading: false });

beforeEach(() => { st.ee = true; st.agent = true; asRole('ADMIN'); });

describe('lot T1 — agent coverage marks (core side)', () => {
  it('the card: the mark sits next to the termination pill, for this domain; the pill still says where TLS ends', async () => {
    wrap(<TlsDomainCard v={v} />);
    expect(await screen.findByTestId('ee-AgentCoverageMark')).toHaveAttribute('data-domain', 'd1');
    expect(screen.getByTestId('tls-termination')).toHaveAttribute('data-active', 'MASTER');
  });

  it('the Termination tab: the mark and the read-only list in the termination section, nothing else added', async () => {
    wrap(<TlsAxisA v={v} />);
    const section = await screen.findByTestId('axis-a-termination');
    expect(section.querySelector('[data-testid="ee-AgentCoverageMark"]')).toHaveAttribute('data-domain', 'd1');
    expect(section.querySelector('[data-testid="ee-DomainAgentCoverage"]')).toHaveAttribute('data-domain', 'd1');
    expect(screen.queryByTestId('axis-a-bar')).toBeNull(); // nothing to save
  });

  it.each([
    ['a non-admin (delegated or operator)', () => asRole('OPERATOR')],
    ['the agent module off', () => { st.agent = false; }],
    ['the core edition (no Pro code)', () => { st.ee = false; }],
  ])('%s: no mark, no list', async (_label, setup) => {
    setup();
    wrap(<><TlsDomainCard v={v} /><TlsAxisA v={v} /></>);
    await screen.findByTestId('axis-a-termination');
    expect(screen.queryByTestId('ee-AgentCoverageMark')).toBeNull();
    expect(screen.queryByTestId('ee-DomainAgentCoverage')).toBeNull();
  });
});
