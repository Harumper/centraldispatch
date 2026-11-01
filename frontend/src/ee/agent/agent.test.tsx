// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot 6b UI: the agent page orders a PRECISE signed version above the running one (never a
 * downgrade, nothing to order when none is newer); the service page is read-only (link, no update
 * button); lot T4′: re-enrolling an existing agent lives on ITS page (the backend's tab is gone), and the backend's
 * page only carries a read-only note.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Agent, Release } from './agentApi';

const api = vi.hoisted(() => ({
  agent: null as unknown as Agent, releases: [] as Release[],
  update: vi.fn(async () => ({})), register: vi.fn(async () => ({ consumerId: 'a1', url: 'https://cd:4245', command: 'sudo cd-agent register --url https://cd:4245 --ca X --token T', expiresAt: '' })),
  forService: vi.fn(async () => [{ deploymentId: 'd1', names: ['app.example.net'], lastNotAfter: null, agent: { id: 'a1', name: 'agent:web-1', version: '0.2.0', health: 'healthy' } }]),
}));
vi.mock('./agentApi', async (orig) => ({
  ...(await orig<typeof import('./agentApi')>()),
  agentApi: {
    get: async () => api.agent, list: async () => [api.agent], releases: async () => api.releases, update: api.update, register: api.register,
    revoke: vi.fn(async () => ({})), forService: api.forService,
  },
}));
vi.mock('react-i18next', () => ({ initReactI18next: { type: '3rdParty', init: () => {} }, useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o?.version ? `${k}:${o.version}` : k) }) }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../../hooks/useConfirm', () => ({ useConfirm: () => async () => true }));

const { useAuthStore } = await import('../../stores/authStore');
const { default: AgentPage } = await import('./AgentPage');
const { default: ServiceAgents } = await import('./ServiceAgents');
const { default: BackendAgentNote } = await import('./BackendAgentNote');

const agent = (over: Partial<Agent> = {}): Agent => ({
  id: 'a1', name: 'agent:web-1', backendId: 'b1', revokedAt: null, lastUsedAt: new Date().toISOString(),
  agentVersion: '0.2.0', agentHost: 'web-1', agentPlatform: 'linux-amd64', agentTargetVersion: null, agentUpdateError: null, agentCertExpiresAt: null,
  online: true, health: 'healthy', availableVersion: '0.4.0', backend: { id: 'b1', name: 'web-1', host: '10.0.0.5' }, domains: [{ id: 'd', name: 'example.net' }], agentDeployments: [], ...over,
});
const rel = (version: string, platform = 'linux-amd64'): Release => ({ version, platform, sha256: 'x', minVersion: null, size: 1 });
/**
 * C5-ter: `loaded` seeds the query cache (the agent, its releases) so the page renders its LOADED state at once.
 * Otherwise the update box only appears after a waterfall — the agent's query, then the box mounts and only then
 * fetches the releases — two round trips and two page renders that outlasted the 1 s wait under load.
 */
const wrap = (ui: React.ReactNode, path = '/', loaded?: { agent: Agent; releases: Release[] }) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (loaded) { qc.setQueryData(['agent', loaded.agent.id], loaded.agent); qc.setQueryData(['agent-releases'], loaded.releases); }
  return render(<QueryClientProvider client={qc}>
    <MemoryRouter initialEntries={[path]}><Routes><Route path="/agents/:id" element={ui} /><Route path="*" element={ui} /></Routes></MemoryRouter>
  </QueryClientProvider>);
};

describe('agent UI', () => {
  beforeEach(() => { api.update.mockClear(); api.register.mockClear(); useAuthStore.setState({ user: { id: 'u', email: 'a@b.c', role: 'ADMIN' } } as never); }); // lot UI-4b: the agent's actions are an admin's

  it('agent page: only signed versions ABOVE the running one, for its platform; the button orders that precise version', async () => {
    api.agent = agent();
    api.releases = [rel('0.4.0'), rel('0.3.0'), rel('0.2.0'), rel('0.1.0'), rel('0.9.0', 'linux-arm64')];
    wrap(<AgentPage />, '/agents/a1', { agent: api.agent, releases: api.releases });
    const select = screen.getByLabelText('agent:update.version'); // loaded state: there at once, queried once
    expect([...(select as HTMLSelectElement).options].map((o) => o.value)).toEqual(['0.4.0', '0.3.0']);
    await userEvent.selectOptions(select, '0.3.0');
    await userEvent.click(screen.getByRole('button', { name: 'agent:update.button:0.3.0' }));
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('a1', '0.3.0'));
    expect(screen.getByTestId('agent-health').textContent).toBe('agent:health.healthy');
  });

  it('agent page: nothing newer → no update button; a refused update (no local consent) is shown', async () => {
    api.agent = agent({ agentUpdateError: 'remote updates are not allowed on this machine' });
    api.releases = [rel('0.2.0'), rel('0.1.0')];
    wrap(<AgentPage />, '/agents/a1', { agent: api.agent, releases: api.releases });
    expect(screen.getByText('agent:update.upToDate')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /agent:update.button/ })).toBeNull();
    expect(screen.getByTestId('agent-update-error').textContent).toMatch(/not allowed/);
  });

  it('agent page: the custody is CENTRAL, stated — no choice, no ISOLATED option (the mode was removed)', () => {
    api.agent = agent(); api.releases = [];
    wrap(<AgentPage />, '/agents/a1', { agent: api.agent, releases: api.releases });
    expect(screen.getByTestId('agent-custody').textContent).toBe('agent:custody.CENTRAL');
    expect(screen.queryByRole('combobox', { name: 'agent:custody.title' })).toBeNull();
    expect(screen.queryByText(/ISOLATED/)).toBeNull();
  });

  it('service page: read-only « served by » with a link to the agent, no update button', async () => {
    wrap(<ServiceAgents serviceId="s1" />);
    const link = await screen.findByRole('link', { name: 'agent:web-1' });
    expect(link.getAttribute('href')).toBe('/agents/a1');
    expect(screen.getByTestId('service-agents').textContent).toMatch(/v0\.2\.0/);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('lot T4′ — agent page: an admin re-enrolls an active agent there (its backend\'s registration route), the command shown once', async () => {
    api.agent = agent();
    wrap(<AgentPage />, '/agents/a1', { agent: api.agent, releases: [] });
    expect(screen.getByTestId('agent-reregister')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'agent:panel.reRegisterButton' }));
    expect((await screen.findByTestId('agent-registration')).textContent).toMatch(/cd-agent register --url https:\/\/cd:4245/);
    expect(api.register).toHaveBeenCalledWith('b1');
  });

  it.each([
    ['a revoked agent', () => { api.agent = agent({ revokedAt: '2026-10-01T00:00:00Z' }); }],
    ['a non-admin', () => { api.agent = agent(); useAuthStore.setState({ user: { id: 'u', email: 'a@b.c', role: 'VIEWER' } } as never); }],
  ])('lot T4′ — agent page: no re-enroll block for %s', (_l, setup) => {
    setup();
    wrap(<AgentPage />, '/agents/a1', { agent: api.agent, releases: [] });
    expect(screen.getByText('agent:web-1')).toBeInTheDocument();
    expect(screen.queryByTestId('agent-reregister')).toBeNull();
  });

  it('lot T4′ — backend note: its live agent, linked to its page; read only (no button)', async () => {
    api.agent = agent({ agentCertExpiresAt: '2027-01-01T00:00:00Z' });
    wrap(<BackendAgentNote backendId="b1" />);
    expect(await screen.findByTestId('backend-agent-link')).toHaveAttribute('href', '/agents/a1');
    expect(screen.getByTestId('backend-agent-note')).toHaveTextContent('agent:backendNote.has');
    expect(screen.getByTestId('backend-agent-note')).toHaveTextContent('agent:health.healthy');
    expect(screen.queryByText('agent:backendNote.pending')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each([
    ['no agent on this backend', () => agent({ backendId: 'other' })],
    ['its agent revoked', () => agent({ revokedAt: '2026-10-01T00:00:00Z' })],
  ])('lot T4′ — backend note, %s: the hint pointing at a domain\'s Termination tab, no link', async (_l, make) => {
    api.agent = make();
    wrap(<BackendAgentNote backendId="b1" />);
    expect(await screen.findByTestId('backend-agent-hint')).toHaveTextContent('agent:backendNote.none');
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
