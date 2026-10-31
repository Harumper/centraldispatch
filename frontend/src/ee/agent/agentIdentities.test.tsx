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
vi.mock('../../services/api', () => ({ domainApi: { getDomains: async () => ({ data: [{ id: 'dom1', name: 'nas.example.net' }, { id: 'dom2', name: 'files.example.net' }] }) } }));
vi.mock('../../stores/authStore', () => ({ useAuthStore: (sel: (s: unknown) => unknown) => sel({ isAdmin: () => st.role === 'ADMIN' }) }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, masterHa: false, ...st.features }) }));
vi.mock('../../eeModules', () => ({ eeLazy: (_m: string, name: string) => () => <div data-testid={`ee-${name}`} /> }));
vi.mock('react-i18next', () => ({ initReactI18next: { type: '3rdParty', init: () => {} }, useTranslation: () => ({ t: (k: string, o?: { count?: number; at?: string }) => (o?.count !== undefined ? `${k}:${o.count}` : o?.at ? `${k}:${o.at}` : k) }) }));
const { default: AgentsPage } = await import('./AgentIdentities');
vi.mock('../../utils/formatDate', () => ({ formatDateTime: (d: string) => `at:${d}` }));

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
    expect((await screen.findAllByTestId('agent-row')).map((r) => r.getAttribute('href'))).toEqual(['/agents/a1', '/agents/a2']); // the name → its page
    const rows = screen.getAllByTestId('agent-row-item'); // lot IA-3b: the row holds the name link and the domain links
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


  it('lot IA-3b (T5) — supervision: connection, version, the domains it serves as links to their Termination tab; no attachment created here', async () => {
    st.agents = [
      agent('a1', { online: true, agentDeployments: [dep({ id: 'x1', domainId: 'dom1' }), dep({ id: 'x2', domainId: 'dom2' })] as Agent['agentDeployments'] }),
      agent('a2', { online: false, lastUsedAt: '2026-10-30T10:00:00Z', agentVersion: null, agentDeployments: [] }),
    ];
    renderIt();
    const items = await screen.findAllByTestId('agent-row-item');
    expect(within(items[0]).getByTestId('agent-row-seen')).toHaveTextContent('list.connected');
    expect(within(items[0]).getByTestId('agent-row-version')).toHaveTextContent('v0.3.0');
    expect(await within(items[0]).findByRole('link', { name: 'nas.example.net' })).toHaveAttribute('href', '/certificates/domain/dom1?tab=termination');
    expect(within(items[0]).getByRole('link', { name: 'files.example.net' })).toHaveAttribute('href', '/certificates/domain/dom2?tab=termination');
    expect(within(items[1]).getByTestId('agent-row-seen')).toHaveTextContent('list.lastSeen:at:2026-10-30T10:00:00Z');
    expect(within(items[1]).getByTestId('agent-row-domains')).toHaveTextContent('list.noDomain');
    expect(screen.queryAllByRole('button')).toEqual([]); // no attach / create here (the domain's Termination tab does it)
  });
});
