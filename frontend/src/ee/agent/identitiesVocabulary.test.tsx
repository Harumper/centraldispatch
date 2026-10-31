// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lots IA-1, IA-3a — « Machine identities »: a core shell, TWO distinct sections each its own Pro module — the certificate
 * agents, the DNS-01 broker's clients; « consumer » left the UI (it stays the code's word — and OVH's « consumer key »).
 * Real FR / EN texts: the section titles in order, the empty states per module set, the only creation button; an agent
 * is listed ONCE (its section), never among the broker's clients (D1).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n from '../../i18n';

const st = vi.hoisted(() => ({ features: { agent: true, delegation: true }, code: { agent: true, delegation: true } as Record<string, boolean>, consumers: [] as unknown[], agents: [] as unknown[] }));
vi.mock('./agentApi', async (orig) => ({ ...(await orig<typeof import('./agentApi')>()), agentApi: { list: async () => st.agents } }));
vi.mock('../delegation/delegationApi', async (orig) => ({ ...(await orig<typeof import('../delegation/delegationApi')>()), certConsumersApi: { list: async () => st.consumers, refusals: async () => [] } }));
vi.mock('../../services/api', async (orig) => ({ ...(await orig<typeof import('../../services/api')>()), domainApi: { getDomains: async () => ({ data: [] }) } }));
vi.mock('../../stores/authStore', () => ({ useAuthStore: (sel: (s: unknown) => unknown) => sel({ isAdmin: () => true, user: { role: 'ADMIN' } }) }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, masterHa: false, ...st.features }) }));
vi.mock('../../eeModules', async () => {
  const sections: Record<string, unknown> = { CertConsumersSection: (await import('../delegation/CertConsumersSection')).default, AgentIdentities: (await import('./AgentIdentities')).default };
  return { isEeAvailable: (m: string) => st.code[m], eeLazy: (_m: string, name: string) => sections[name] ?? (() => null) };
});
const { default: AgentsPage } = await import('../../pages/certificates/MachineIdentities'); // the core shell, real sections

const JSONS = import.meta.glob(['/src/i18n/*/*.json', '/src/ee/*/i18n/*.json', '!/src/i18n/*/ovh.json'], { import: 'default', eager: true }) as Record<string, unknown>;
const values = (o: unknown): string[] => (typeof o === 'string' ? [o] : o && typeof o === 'object' ? Object.values(o).flatMap(values) : []);
const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><AgentsPage /></MemoryRouter></QueryClientProvider>);
const headings = () => screen.getAllByRole('heading').map((h) => h.textContent?.trim());

describe('machine identities — one umbrella, the agent is one kind', () => {
  beforeEach(() => { st.features = { agent: true, delegation: true }; st.code = { agent: true, delegation: true }; st.consumers = []; st.agents = []; });

  it('« consumer » appears in no UI text, FR nor EN (OVH\'s consumer key apart)', () => {
    const hits = Object.entries(JSONS).flatMap(([f, d]) => values(d).filter((v) => /consommat|\bconsumers?\b/i.test(v)).map((v) => `${f}: ${v}`));
    expect(hits).toEqual([]);
  });

  for (const lng of ['fr', 'en'] as const) {
    const T = lng === 'fr'
      ? { title: 'Identités machine', agents: 'Agents de certificats (backends)', broker: 'Clients du brokeur DNS-01', noAgent: 'Aucun agent enrôlé.', none: 'Aucune identité machine.', create: 'Nouveau client DNS-01…' }
      : { title: 'Machine identities', agents: 'Certificate agents (backends)', broker: 'DNS-01 broker clients', noAgent: 'No agent enrolled.', none: 'No machine identity.', create: 'New DNS-01 client…' };

    it(`${lng}: both modules — the title, then the agents, then every broker identity; their empty states; the one creation button`, async () => {
      await i18n.changeLanguage(lng);
      renderIt();
      expect(await screen.findByText(T.none)).toBeInTheDocument();
      expect(screen.getByText(new RegExp(`^${T.noAgent.replace('.', '\\.')}`))).toBeInTheDocument();
      expect(headings().filter((h) => [T.agents, T.broker].includes(h!))).toEqual([T.agents, T.broker]); // the title is the TLS tab's (NAV-1)
      expect(i18n.t('certificates:house.view.identities')).toBe(T.title);
      expect(screen.getByRole('button', { name: T.create })).toBeInTheDocument();
    });

    it(`${lng}: one module at a time — never a title promising what the page does not show`, async () => {
      await i18n.changeLanguage(lng);
      st.features = { agent: false, delegation: true };
      const { unmount } = renderIt();
      expect(await screen.findByText(T.none)).toBeInTheDocument();
      expect(headings()).not.toContain(T.agents);
      expect(headings()[0]).toBe(T.broker);
      unmount();
      st.features = { agent: true, delegation: false };
      renderIt();
      expect(await screen.findByText(new RegExp(`^${T.noAgent.replace('.', '\\.')}`))).toBeInTheDocument();
      expect(headings()).not.toContain(T.broker);
    });
  }
});

describe('NAV-3-bis, IA-3a — the tab intro (core) and the broker section help say different things', () => {
  for (const lng of ['fr', 'en'] as const) {
    it(`${lng}: the help no longer repeats the intro nor its « perimeter » idea; the intro names both sections`, async () => {
      await i18n.changeLanguage(lng);
      const intro = i18n.t('certificates:identities.subtitle'); const help = i18n.t('delegation:consumers.help');
      expect(intro).toMatch(lng === 'fr' ? /agents de certificats.*clients du brokeur DNS-01/ : /certificate agents.*DNS-01 broker clients/i);
      expect(help).not.toMatch(lng === 'fr' ? /périmètre/ : /perimeter/);
      expect(help).not.toBe(intro);
    });
  }
});

describe('IA-3a — D1: an agent listed ONCE; client delegation alone shows its section without the agent\'s code', () => {
  beforeEach(() => { st.features = { agent: true, delegation: true }; st.code = { agent: true, delegation: true }; st.consumers = []; st.agents = []; });
  it('an agent identity (with a backend) is in the agents\' section only, never among the broker\'s clients', async () => {
    await i18n.changeLanguage('en');
    st.agents = [{ id: 'a1', name: 'agent:nas-01', backendId: 'b1', revokedAt: null, agentVersion: '0.4.0', health: 'healthy', backend: { id: 'b1', name: 'nas-01', host: 'x' }, domains: [], agentDeployments: [], online: true, availableVersion: null }];
    st.consumers = [
      { id: 'a1', name: 'agent:nas-01', custody: 'CENTRAL', backendId: 'b1', instanceId: null, standbyHost: null, revokedAt: null, lastUsedAt: null, domains: [] },
      { id: 'c1', name: 'ci-runner', custody: 'ISOLATED', backendId: null, instanceId: null, standbyHost: null, revokedAt: null, lastUsedAt: null, domains: [] },
    ];
    renderIt();
    expect(await screen.findByText('ci-runner')).toBeInTheDocument();
    expect(await screen.findAllByText('agent:nas-01')).toHaveLength(1); // once, in the agents' section
    expect(screen.getAllByTestId('consumer-row')).toHaveLength(1);
  });

  it('client delegation alone, no agent code: the broker section shows, no agents\' section', async () => {
    await i18n.changeLanguage('en');
    st.features = { agent: false, delegation: true }; st.code = { agent: false, delegation: true };
    renderIt();
    expect(await screen.findByTestId('cert-consumers')).toBeInTheDocument();
    expect(screen.queryByTestId('agents-section')).toBeNull();
  });
});
