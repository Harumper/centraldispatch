// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot IA-1 — « Machine identities »: ONE umbrella (the broker's machine identities, CertConsumer in the code), the agent
 * is ONE kind; « consumer » left the UI (it stays the code's word — and OVH's « consumer key », another thing). Real
 * FR / EN texts: the title (the TLS tab's since NAV-1), the section titles in order, the empty states per module set,
 * the only creation button.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n from '../../i18n';

const st = vi.hoisted(() => ({ features: { agent: true, delegation: true } }));
vi.mock('./agentApi', async (orig) => ({ ...(await orig<typeof import('./agentApi')>()), agentApi: { list: async () => [] } }));
vi.mock('../delegation/delegationApi', async (orig) => ({ ...(await orig<typeof import('../delegation/delegationApi')>()), certConsumersApi: { list: async () => [], refusals: async () => [] } }));
vi.mock('../../services/api', async (orig) => ({ ...(await orig<typeof import('../../services/api')>()), domainApi: { getDomains: async () => ({ data: [] }) } }));
vi.mock('../../stores/authStore', () => ({ useAuthStore: (sel: (s: unknown) => unknown) => sel({ isAdmin: () => true, user: { role: 'ADMIN' } }) }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, masterHa: false, ...st.features }) }));
vi.mock('../../eeModules', async () => {
  const consumers = (await import('../delegation/CertConsumersSection')).default;
  return { eeLazy: (_m: string, name: string) => (name === 'CertConsumersSection' ? consumers : () => null) };
});
const { default: AgentsPage } = await import('./IdentitiesView');

const JSONS = import.meta.glob(['/src/i18n/*/*.json', '/src/ee/*/i18n/*.json', '!/src/i18n/*/ovh.json'], { import: 'default', eager: true }) as Record<string, unknown>;
const values = (o: unknown): string[] => (typeof o === 'string' ? [o] : o && typeof o === 'object' ? Object.values(o).flatMap(values) : []);
const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><AgentsPage /></MemoryRouter></QueryClientProvider>);
const headings = () => screen.getAllByRole('heading').map((h) => h.textContent?.trim());

describe('machine identities — one umbrella, the agent is one kind', () => {
  beforeEach(() => { st.features = { agent: true, delegation: true }; });

  it('« consumer » appears in no UI text, FR nor EN (OVH\'s consumer key apart)', () => {
    const hits = Object.entries(JSONS).flatMap(([f, d]) => values(d).filter((v) => /consommat|\bconsumers?\b/i.test(v)).map((v) => `${f}: ${v}`));
    expect(hits).toEqual([]);
  });

  for (const lng of ['fr', 'en'] as const) {
    const T = lng === 'fr'
      ? { title: 'Identités machine', agents: 'Agents de certificats', broker: 'Identités du brokeur DNS-01', noAgent: 'Aucun agent enrôlé.', none: 'Aucune identité machine.', create: 'Nouveau client DNS-01…' }
      : { title: 'Machine identities', agents: 'Certificate agents', broker: 'DNS-01 broker identities', noAgent: 'No agent enrolled.', none: 'No machine identity.', create: 'New DNS-01 client…' };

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

describe('NAV-3-bis — the tab intro and the broker section help no longer say the same thing', () => {
  for (const lng of ['fr', 'en'] as const) {
    it(`${lng}: the section help no longer repeats the intro's list of kinds nor its « perimeter » idea`, async () => {
      await i18n.changeLanguage(lng);
      const intro = i18n.t('agent:list.subtitle'); const help = i18n.t('delegation:consumers.help');
      const kinds = lng === 'fr' ? 'agents backend, Dispatchers, hôtes de secours, clients DNS-01' : 'backend agents, Dispatchers, standby hosts, DNS-01 clients';
      expect(intro).toContain(kinds); // the intro keeps the hierarchy (kept as is)
      expect(help).not.toContain(kinds);
      expect(help).not.toMatch(lng === 'fr' ? /périmètre/ : /perimeter/);
      expect(help).not.toBe(intro);
    });
  }
});
