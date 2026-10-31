// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lots agent-2, IA-3a — the « Certificate agents (backends) » section of the « Machine identities » tab: every agent
 * (health, version, deployments, what fails or fell out of its perimeter), each row a link to /agents/:id. Who sees the
 * section (admin + agent module + Pro code) is the core shell's rule (pages/certificates/identitiesTab.test.tsx).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Agent } from './agentApi';

const st = vi.hoisted(() => ({ role: 'ADMIN', features: { agent: true, delegation: true }, agents: [] as unknown[], list: vi.fn() }));
vi.mock('./agentApi', async (orig) => ({ ...(await orig<typeof import('./agentApi')>()), agentApi: { list: async () => { st.list(); return st.agents; } } }));
vi.mock('../../stores/authStore', () => ({ useAuthStore: (sel: (s: unknown) => unknown) => sel({ isAdmin: () => st.role === 'ADMIN' }) }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, masterHa: false, ...st.features }) }));
vi.mock('../../eeModules', () => ({ eeLazy: (_m: string, name: string) => () => <div data-testid={`ee-${name}`} /> }));
vi.mock('react-i18next', () => ({ initReactI18next: { type: '3rdParty', init: () => {} }, useTranslation: () => ({ t: (k: string, o?: { count?: number }) => (o?.count !== undefined ? `${k}:${o.count}` : k) }) }));
const { default: AgentsPage } = await import('./AgentIdentities');

const agent = (id: string, over: Partial<Agent> = {}): Agent => ({
  id, name: `agent:${id}`, backendId: 'b', revokedAt: null, lastUsedAt: null, agentVersion: '0.3.0', agentHost: `${id}.lan`, agentPlatform: 'linux-amd64',
  agentTargetVersion: null, agentUpdateError: null, agentCertExpiresAt: null, online: true, health: 'healthy', availableVersion: null,
  backend: { id: 'b', name: `web-${id}`, host: '10.0.0.5' }, domains: [], agentDeployments: [], ...over,
});
const dep = (over: object = {}) => ({ id: 'd', names: ['x'], certPath: '/c', keyPath: '/k', serviceId: null, reloadKind: 'NONE', reloadTarget: null, lastFingerprint: null, lastNotAfter: null, lastInstalledAt: null, lastError: null, ...over });
const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><AgentsPage /></MemoryRouter></QueryClientProvider>);

beforeEach(() => { st.role = 'ADMIN'; st.features = { agent: true, delegation: true }; st.list.mockClear(); });

describe('the agents\' section', () => {
  it('lists every agent: health, version, deployments, failing / out of perimeter — each row links to its page', async () => {
    st.agents = [
      agent('a1', { agentDeployments: [dep(), dep({ id: 'd2', lastError: 'boom' })] as Agent['agentDeployments'] }),
      agent('a2', { health: 'offline', agentVersion: null, agentDeployments: [dep({ outOfPerimeter: true })] as Agent['agentDeployments'] }),
    ];
    renderIt();
    const rows = await screen.findAllByTestId('agent-row');
    expect(rows.map((r) => r.getAttribute('href'))).toEqual(['/agents/a1', '/agents/a2']);
    expect(within(rows[0]).getByTestId('agent-row-health')).toHaveTextContent('health.healthy');
    expect(within(rows[0]).getByTestId('agent-row-health').className).toContain('badge-success');
    expect(within(rows[1]).queryByTestId('agent-row-custody')).toBeNull(); // agents are CENTRAL only: no mode to show
    expect(rows[0]).toHaveTextContent('list.deployments:2');
    expect(rows[0]).toHaveTextContent('list.failing:1');
    expect(rows[1]).toHaveTextContent('list.outside:1');
    expect(rows[1]).toHaveTextContent('unknownVersion');
  });

  it('no agent: says how one registers', async () => {
    st.agents = [];
    renderIt();
    expect(await screen.findByTestId('agents-empty')).toBeInTheDocument();
  });

});
