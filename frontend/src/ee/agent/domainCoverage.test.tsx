// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lots T1, T3.2 — a domain's agent coverage, in its Termination tab (admin, Pro): the mark next to the termination and
 * the list (agent link, health, backend, names, installed or not) from ONE coverage request; lot T3.2 — the attachment
 * managed there: attach an enrolled agent of the domain's backends (names prefilled, domainId sent), edit or detach the
 * deployment attached HERE (a legacy row stays read-only), never a nested <form> inside the tab's own form; lot T3.3a —
 * a revoked agent's row still holding the domain is said, with « delete it » (confirmed), and blocks « attach ».
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Agent, DomainCoverage } from './agentApi';

const st = vi.hoisted(() => ({ coverage: {} as Record<string, unknown[]>, agents: [] as unknown[], calls: 0, create: vi.fn(async () => ({})), update: vi.fn(async () => ({})), remove: vi.fn(async () => ({})) }));
vi.mock('./agentApi', async (orig) => ({ ...(await orig<typeof import('./agentApi')>()), agentApi: {
  coverage: async () => { st.calls += 1; return st.coverage; }, list: async () => st.agents,
  createDeployment: st.create, updateDeployment: st.update, deleteDeployment: st.remove,
} }));
vi.mock('../../services/api', () => ({ serviceApi: { getServices: async () => ({ data: [] }) } }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('react-i18next', () => ({ initReactI18next: { type: '3rdParty', init: () => {} }, useTranslation: () => ({ t: (k: string, o?: { name?: string }) => (o?.name ? `${k}:${o.name}` : k) }) }));
const { default: AgentCoverageMark } = await import('./AgentCoverageMark');
const { default: DomainAgentCoverage } = await import('./DomainAgentCoverage');

const cov = (over: Partial<DomainCoverage> = {}): DomainCoverage => ({
  deploymentId: 'dep1', names: ['www.d.com'], lastInstalledAt: '2026-10-01T00:00:00Z', lastError: null,
  agent: { id: 'a1', name: 'agent-web', health: 'healthy' }, backend: { id: 'b1', name: 'web-1' }, ...over,
});
const dep = (id: string, domainId: string | null) => ({ id, names: ['www.d.com'], certPath: '/etc/ssl/a.crt', keyPath: '/etc/ssl/a.key', serviceId: null, reloadKind: 'NONE', reloadTarget: null, lastFingerprint: null, lastNotAfter: null, lastInstalledAt: null, lastError: null, domainId });
const agent = (id: string, over: Partial<Agent> = {}) => ({ id, name: `agent-${id}`, backendId: 'b1', revokedAt: null, domains: [{ id: 'd1', name: 'd.com' }], agentDeployments: [], health: 'healthy', ...over }) as unknown as Agent;
const BACKENDS = [{ id: 'b1', name: 'web-1' }];
const renderIt = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);
const section = (backends = BACKENDS) => <DomainAgentCoverage domainId="d1" domainName="d.com" backends={backends} />;

beforeEach(() => { st.coverage = {}; st.agents = []; st.calls = 0; st.create.mockClear(); st.update.mockClear(); st.remove.mockClear(); });

describe('lot T1 — agent coverage of a domain', () => {
  it('covered: the mark and the list (agent link, health, backend, names, installed or not), one request for both', async () => {
    st.coverage = { d1: [cov(), cov({ deploymentId: 'dep2', names: ['api.d.com'], lastInstalledAt: null, agent: { id: 'a2', name: 'agent-api', health: 'offline' }, backend: null })] };
    renderIt(<><AgentCoverageMark domainId="d1" />{section()}</>);
    expect(await screen.findByTestId('tls-termination-agent')).toHaveAttribute('data-count', '2');
    const rows = await screen.findAllByTestId('tls-agent-coverage-row');
    expect(within(rows[0]).getByRole('link', { name: 'agent-web' })).toHaveAttribute('href', '/agents/a1');
    expect(rows[0]).toHaveTextContent('health.healthy'); expect(rows[0]).toHaveTextContent('coverage.backend:web-1');
    expect(rows[0]).toHaveTextContent('www.d.com'); expect(rows[0]).toHaveTextContent('coverage.installed');
    expect(rows[1]).toHaveTextContent('health.offline'); expect(rows[1]).toHaveTextContent('coverage.notInstalled');
    expect(rows[1]).not.toHaveTextContent('coverage.backend');
    expect(screen.getByTestId('tls-agent-coverage')).not.toHaveTextContent('coverage.provisional'); // lot T3.1: read from domainId
    expect(st.calls).toBe(1);
  });

  it('not covered: no mark, no list', async () => {
    st.coverage = { other: [cov()] };
    renderIt(<><AgentCoverageMark domainId="d1" />{section()}</>);
    await screen.findByTestId('tls-agent-attach');
    await waitFor(() => expect(st.calls).toBe(1));
    expect(screen.queryByTestId('tls-termination-agent')).toBeNull();
    expect(screen.queryByTestId('tls-agent-coverage')).toBeNull();
  });
});

describe('lot T3.2 — attach / edit / detach from the domain', () => {
  it('attached HERE: edit and detach offered, no « attach » button; detach asks, then deletes', async () => {
    st.coverage = { d1: [cov()] }; st.agents = [agent('a1', { agentDeployments: [dep('dep1', 'd1')] as never })];
    renderIt(section());
    fireEvent.click(await screen.findByTestId('tls-agent-detach'));
    expect(screen.queryByTestId('tls-agent-attach-open')).toBeNull();
    expect(st.remove).not.toHaveBeenCalled(); // asked first
    fireEvent.click(screen.getByTestId('tls-agent-detach-yes'));
    await waitFor(() => expect(st.remove).toHaveBeenCalledWith('a1', 'dep1'));
    await waitFor(() => expect(st.calls).toBe(2)); // the coverage is refetched
  });

  it('edit: the deployment form, saved with this domain', async () => {
    st.coverage = { d1: [cov()] }; st.agents = [agent('a1', { agentDeployments: [dep('dep1', 'd1')] as never })];
    renderIt(section());
    fireEvent.click(await screen.findByTestId('tls-agent-edit'));
    fireEvent.click(screen.getByText('deployment.save'));
    await waitFor(() => expect(st.update).toHaveBeenCalledWith('a1', 'dep1', expect.objectContaining({ names: ['www.d.com'], domainId: 'd1' })));
  });

  it('a legacy row (no domainId) is read-only, said so; attaching stays offered', async () => {
    st.coverage = { d1: [cov()] }; st.agents = [agent('a1', { agentDeployments: [dep('dep1', null)] as never })];
    renderIt(section());
    expect(await screen.findByTestId('tls-agent-legacy')).toBeInTheDocument();
    expect(screen.queryByTestId('tls-agent-edit')).toBeNull(); expect(screen.queryByTestId('tls-agent-detach')).toBeNull();
    expect(screen.getByTestId('tls-agent-attach-open')).toBeInTheDocument();
  });

  it('attach: the enrolled agents of the domain\'s backends (revoked excluded, out of perimeter disabled), names prefilled, domainId sent', async () => {
    st.agents = [agent('a1'), agent('a2', { domains: [] }), agent('a3', { revokedAt: '2026-10-01T00:00:00Z' } as never), agent('a4', { backendId: 'elsewhere' })];
    renderIt(<form data-testid="outer" onSubmit={(e) => { e.preventDefault(); throw new Error('outer form submitted'); }}>{section()}</form>);
    fireEvent.click(await screen.findByTestId('tls-agent-attach-open'));
    const select = await screen.findByTestId('attach-agent') as HTMLSelectElement;
    const options = [...select.options].filter((o) => o.value).map((o) => [o.value, o.disabled, o.textContent]);
    expect(options).toEqual([['a1', false, 'agent-a1'], ['a2', true, 'coverage.attach.outOfPerimeter:agent-a2']]);
    expect(select.value).toBe('a1');
    expect(screen.getByPlaceholderText('app.example.net')).toHaveValue('d.com');
    expect(screen.getByTestId('outer').querySelector('form')).toBeNull(); // never a nested form
    fireEvent.change(screen.getByPlaceholderText('/etc/ssl/app.crt'), { target: { value: '/etc/ssl/d.crt' } });
    fireEvent.change(screen.getByPlaceholderText('/etc/ssl/app.key'), { target: { value: '/etc/ssl/d.key' } });
    fireEvent.click(screen.getByText('deployment.save'));
    await waitFor(() => expect(st.create).toHaveBeenCalledWith('a1', expect.objectContaining({ names: ['d.com'], certPath: '/etc/ssl/d.crt', domainId: 'd1' })));
  });

  it('no enrolled agent on the domain\'s backends → said, with the backend\'s page; no form', async () => {
    st.agents = [agent('a4', { backendId: 'elsewhere' })];
    renderIt(section());
    fireEvent.click(await screen.findByTestId('tls-agent-attach-open'));
    expect(await screen.findByTestId('attach-no-agent')).toHaveTextContent('coverage.attach.noAgent');
    expect(screen.getByRole('link', { name: 'coverage.attach.openBackend:web-1' })).toHaveAttribute('href', '/backends/b1');
    expect(screen.queryByTestId('deployment-form')).toBeNull();
    fireEvent.click(screen.getByTestId('attach-cancel')); // closes, back to « attach »
    expect(await screen.findByTestId('tls-agent-attach-open')).toBeInTheDocument();
  });

  it('a domain serving no backend → said; no form', async () => {
    st.agents = [agent('a1')];
    renderIt(section([]));
    fireEvent.click(await screen.findByTestId('tls-agent-attach-open'));
    expect(await screen.findByTestId('attach-no-backend')).toBeInTheDocument();
    expect(screen.queryByTestId('deployment-form')).toBeNull();
  });

  it('T3.3a: a revoked agent\'s row holding the domain → said, « attach » hidden; delete it (confirmed) → the row deleted, the domain freed', async () => {
    st.agents = [agent('g', { revokedAt: '2026-10-01T00:00:00Z', agentDeployments: [dep('depG', 'd1')] } as never), agent('h')];
    renderIt(section());
    const held = await screen.findByTestId('tls-agent-revoked-holder');
    expect(held).toHaveTextContent('coverage.attach.held:agent-g');
    expect(screen.queryByTestId('tls-agent-attach-open')).toBeNull();
    fireEvent.click(screen.getByTestId('tls-agent-free'));
    expect(st.remove).not.toHaveBeenCalled(); // asked first
    fireEvent.click(screen.getByTestId('tls-agent-free-yes'));
    await waitFor(() => expect(st.remove).toHaveBeenCalledWith('g', 'depG'));
  });

  it('T3.3a: never offered for an active agent\'s row, nor for a revoked agent holding ANOTHER domain', async () => {
    st.coverage = { d1: [cov()] };
    st.agents = [agent('a1', { agentDeployments: [dep('dep1', 'd1')] as never }), agent('g', { revokedAt: '2026-10-01T00:00:00Z', agentDeployments: [dep('depG', 'other')] } as never)];
    renderIt(section());
    await screen.findByTestId('tls-agent-detach');
    expect(screen.queryByTestId('tls-agent-revoked-holder')).toBeNull();
    expect(screen.queryByTestId('tls-agent-free')).toBeNull();
  });
});
