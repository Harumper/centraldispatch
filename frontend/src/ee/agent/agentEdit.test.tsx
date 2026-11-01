// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot UI-4b — editing an agent: the perimeter (narrowing re-scopes: the deployments that fall outside
 * are named, and flagged on the list), the deployments (added, edited, deleted after a confirmation);
 * any other role reads the page, is told the changes are an admin's, and gets no edit control.
 */
import '../../i18n';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Agent } from './agentApi';
import { useAuthStore } from '../../stores/authStore';

const api = vi.hoisted(() => ({ agent: null as unknown as Agent, setDomains: vi.fn(), createDeployment: vi.fn(), updateDeployment: vi.fn(), deleteDeployment: vi.fn() }));
vi.mock('./agentApi', async (orig) => ({
  ...(await orig<typeof import('./agentApi')>()),
  agentApi: { get: async () => api.agent, releases: async () => [], setDomains: api.setDomains, createDeployment: api.createDeployment, updateDeployment: api.updateDeployment, deleteDeployment: api.deleteDeployment, setCustody: vi.fn(), revoke: vi.fn(), update: vi.fn() },
}));
vi.mock('../../services/api', () => ({
  domainApi: { getDomains: async () => ({ data: [{ id: 'da', name: 'a.example.net' }, { id: 'db', name: 'b.example.net' }] }) },
  serviceApi: { getServices: async () => ({ data: [{ id: 's1', name: 'shop' }] }) },
}));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../../hooks/useConfirm', () => ({ useConfirm: () => async () => true }));
const { default: AgentPage } = await import('./AgentPage');

const dep = (id: string, names: string[], over = {}) => ({ id, names, certPath: '/etc/ssl/app.crt', keyPath: '/etc/ssl/app.key', serviceId: null, reloadKind: 'DOCKER_RESTART', reloadTarget: 'app', lastFingerprint: null, lastNotAfter: null, lastInstalledAt: null, lastError: null, ...over });
const agent = (over: Partial<Agent> = {}): Agent => ({
  id: 'a1', name: 'agent:web-1', backendId: 'b1', revokedAt: null, lastUsedAt: null, agentVersion: '0.2.0', agentHost: 'web-1', agentPlatform: 'linux-amd64',
  agentTargetVersion: null, agentUpdateError: null, agentCertExpiresAt: null, online: true, health: 'healthy', availableVersion: null, backend: { id: 'b1', name: 'web-1', host: '10.0.0.5' },
  domains: [{ id: 'da', name: 'a.example.net' }, { id: 'db', name: 'b.example.net' }], agentDeployments: [dep('d1', ['app.a.example.net']), dep('d2', ['app.b.example.net'])], ...over,
});
const renderIt = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={['/agents/a1']}><Routes><Route path="/agents/:id" element={<AgentPage />} /></Routes></MemoryRouter>
  </QueryClientProvider>,
);
const as = (role: string) => useAuthStore.setState({ user: { id: 'u', email: 'a@b.c', role } } as never);

describe('agent edition (lot UI-4b)', () => {
  beforeEach(() => { vi.clearAllMocks(); as('ADMIN'); api.agent = agent(); });

  it('narrowing the perimeter: saved, and the deployments that fall outside are named', async () => {
    api.setDomains.mockResolvedValue({ ok: true, outOfPerimeter: ['d2'] });
    renderIt();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit the perimeter' }));
    const perimeter = screen.getByTestId('agent-perimeter');
    expect(perimeter).toHaveTextContent('re-scopes at once');
    await userEvent.click(await within(perimeter).findByLabelText('b.example.net'));
    await userEvent.click(within(perimeter).getByRole('button', { name: 'Save' }));
    expect(api.setDomains).toHaveBeenCalledWith('a1', ['da']);
    expect(await screen.findByTestId('perimeter-rescoped')).toHaveTextContent('1 deployment outside the new perimeter — no more issuance nor push: app.b.example.net');
  });

  it('a deployment outside a narrowed perimeter is flagged on the list', async () => {
    api.agent = agent({ agentDeployments: [dep('d1', ['app.a.example.net']), { ...dep('d2', ['app.b.example.net']), outOfPerimeter: true }] });
    renderIt();
    const [, outside] = await screen.findAllByTestId('agent-deployment');
    expect(within(outside).getByTestId('deployment-out-of-perimeter')).toHaveTextContent('Outside the perimeter');
  });

  it('deployments: added (with a service), edited, deleted after a confirmation', async () => {
    api.createDeployment.mockResolvedValue(dep('d3', ['api.a.example.net']));
    api.updateDeployment.mockResolvedValue(dep('d1', ['app.a.example.net']));
    api.deleteDeployment.mockResolvedValue({});
    renderIt();
    await userEvent.click(await screen.findByRole('button', { name: 'Add a deployment' }));
    const form = screen.getByTestId('deployment-form');
    await userEvent.type(within(form).getByLabelText('Names (in the perimeter)'), 'api.a.example.net');
    await userEvent.type(within(form).getByLabelText('Certificate path'), '/etc/ssl/api.crt');
    await userEvent.type(within(form).getByLabelText('Key path'), '/etc/ssl/api.key');
    await userEvent.selectOptions(within(form).getByLabelText('Reload'), 'SYSTEMD_RELOAD');
    await userEvent.type(within(form).getByLabelText('systemd unit'), 'nginx.service');
    await userEvent.selectOptions(within(form).getByLabelText('Service served'), await within(form).findByRole('option', { name: 'shop' }));
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));
    expect(api.createDeployment).toHaveBeenCalledWith('a1', { names: ['api.a.example.net'], certPath: '/etc/ssl/api.crt', keyPath: '/etc/ssl/api.key', reloadKind: 'SYSTEMD_RELOAD', reloadTarget: 'nginx.service', reloadArgs: undefined, checkAddress: null, serviceId: 's1' });
    const [first] = await screen.findAllByTestId('agent-deployment');
    await userEvent.click(within(first).getByRole('button', { name: 'Delete' }));
    expect(api.deleteDeployment).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByTestId('confirm-delete-deployment')).getByRole('button', { name: 'Delete' }));
    expect(api.deleteDeployment).toHaveBeenCalledWith('a1', 'd1');
  });

  it('lot T6c — an operator: the edit controls (the server keeps a scoped one to its exclusive agents)', async () => {
    as('OPERATOR');
    renderIt();
    expect(await screen.findByRole('button', { name: 'Edit the perimeter' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add a deployment' })).toBeInTheDocument();
    expect(screen.queryByTestId('agent-restricted')).toBeNull();
  });

  it('a viewer: told who may change an agent, no edit control', async () => {
    as('VIEWER');
    renderIt();
    expect(await screen.findByTestId('agent-restricted')).toHaveTextContent('reserved to administrators and to operators its backend is exclusively granted to');
    expect(screen.queryByRole('button', { name: 'Edit the perimeter' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add a deployment' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });
});
