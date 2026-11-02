// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lots IA-1, IA-3a, R4 — « Machine identities »: a core shell and the certificate agents' section (lot R4: the DNS-01
 * broker's clients are gone with the broker); « consumer » left the UI (it stays the code's word — and OVH's « consumer
 * key »). Real FR / EN texts: the agents' title, its empty state, no broker title nor creation button.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n from '../../i18n';

const st = vi.hoisted(() => ({ features: { agent: true, delegation: true }, code: { agent: true, delegation: true } as Record<string, boolean>, agents: [] as unknown[] }));
vi.mock('./agentApi', async (orig) => ({ ...(await orig<typeof import('./agentApi')>()), agentApi: { list: async () => st.agents } }));
vi.mock('../../services/api', async (orig) => ({ ...(await orig<typeof import('../../services/api')>()), domainApi: { getDomains: async () => ({ data: [] }) } }));
vi.mock('../../stores/authStore', () => ({ useAuthStore: (sel: (s: unknown) => unknown) => sel({ isAdmin: () => true, user: { role: 'ADMIN' } }) }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, masterHa: false, ...st.features }) }));
vi.mock('../../eeModules', async () => {
  const sections: Record<string, unknown> = { AgentIdentities: (await import('./AgentIdentities')).default };
  return { isEeAvailable: (m: string) => st.code[m], eeLazy: (_m: string, name: string) => sections[name] ?? (() => null) };
});
const { default: AgentsPage } = await import('../../pages/certificates/MachineIdentities'); // the core shell, real sections

const JSONS = import.meta.glob(['/src/i18n/*/*.json', '/src/ee/*/i18n/*.json', '!/src/i18n/*/ovh.json'], { import: 'default', eager: true }) as Record<string, unknown>;
const values = (o: unknown): string[] => (typeof o === 'string' ? [o] : o && typeof o === 'object' ? Object.values(o).flatMap(values) : []);
const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><AgentsPage /></MemoryRouter></QueryClientProvider>);
const headings = () => screen.getAllByRole('heading').map((h) => h.textContent?.trim());

describe('machine identities — one umbrella, the agent is one kind', () => {
  beforeEach(() => { st.features = { agent: true, delegation: true }; st.code = { agent: true, delegation: true }; st.agents = []; });

  it('« consumer » appears in no UI text, FR nor EN (OVH\'s consumer key apart)', () => {
    const hits = Object.entries(JSONS).flatMap(([f, d]) => values(d).filter((v) => /consommat|\bconsumers?\b/i.test(v)).map((v) => `${f}: ${v}`));
    expect(hits).toEqual([]);
  });

  for (const lng of ['fr', 'en'] as const) {
    const T = lng === 'fr'
      ? { title: 'Identités machine', agents: 'Agents de certificats (backends)', noAgent: 'Aucun agent enrôlé.', broker: /brokeur/i, create: /client DNS-01/i }
      : { title: 'Machine identities', agents: 'Certificate agents (backends)', noAgent: 'No agent enrolled.', broker: /broker/i, create: /DNS-01 client/i };

    it(`${lng}: the agents' section, its empty state — no broker title, no « new DNS-01 client » button (lot R4)`, async () => {
      await i18n.changeLanguage(lng);
      renderIt();
      expect(await screen.findByText(new RegExp(`^${T.noAgent.replace('.', '\\.')}`))).toBeInTheDocument();
      expect(headings()).toContain(T.agents);
      expect(headings().filter((h) => T.broker.test(h ?? ''))).toEqual([]);
      expect(i18n.t('certificates:house.view.identities')).toBe(T.title);
      expect(screen.queryByRole('button', { name: T.create })).toBeNull();
      expect(i18n.t('certificates:identities.subtitle')).not.toMatch(T.broker); // the intro no longer promises the broker
    });
  }
});
