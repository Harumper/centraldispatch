// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot UI-4a — the certificate consumers' screen: listed with their kind, perimeter, custody, state;
 * create returns the secret ONCE (dismissed, never shown again); perimeter edited; revoke confirmed
 * (its channel is cut server side); a Dispatcher's identity read only; the broker's refusals listed;
 * reserved to an administrator (nothing fetched otherwise). Lot IA-2: a certificate agent's row links to its page
 * (/agents/:id) and offers no action of its own — unless the agent module is off (no such page: the actions stay).
 */
import '../../i18n';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore';
import CertConsumersSection from './CertConsumersSection';

const api = vi.hoisted(() => ({ list: vi.fn(), refusals: vi.fn(), create: vi.fn(), setDomains: vi.fn(), rotate: vi.fn(), revoke: vi.fn() }));
vi.mock('./delegationApi', () => ({ certConsumersApi: api }));
vi.mock('../../services/api', () => ({ domainApi: { getDomains: async () => ({ data: [{ id: 'd1', name: 'shop.example.net' }, { id: 'd2', name: 'api.example.net' }] }) } }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
const features = vi.hoisted(() => ({ agent: true }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, delegation: true, masterHa: false, agent: features.agent }) }));

const base = { custody: 'ISOLATED', instanceId: null, backendId: null, standbyHost: null, revokedAt: null, lastUsedAt: null, createdAt: '', agentVersion: null, agentHost: null, lastAuthFailureAt: null, lastAuthFailure: null };
const consumers = [
  { ...base, id: 'k1', name: 'web-01', backendId: 'b1', custody: 'CENTRAL', agentVersion: '1.4.0', agentHost: 'web-01.lan', domains: [{ id: 'd1', name: 'shop.example.net' }] },
  { ...base, id: 'k2', name: 'dispatcher-alpha', instanceId: 'i1', domains: [{ id: 'd2', name: 'api.example.net' }] },
  { ...base, id: 'k3', name: 'ci-runner', domains: [{ id: 'd1', name: 'shop.example.net' }] }, // a DNS-01 client
];
const renderIt = () => render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CertConsumersSection /></QueryClientProvider></MemoryRouter>);
const as = (role: string) => useAuthStore.setState({ user: { id: 'u', email: 'a@b.c', role, permissions: ['settings:read', 'settings:write'] } } as never);

describe('CertConsumersSection (lot UI-4a)', () => {
  beforeEach(() => {
    vi.clearAllMocks(); as('ADMIN'); features.agent = true;
    api.list.mockResolvedValue(consumers);
    api.refusals.mockResolvedValue([{ id: 'a1', createdAt: new Date().toISOString(), resourceId: 'k1', resourceName: 'web-01', message: 'cert broker: outside the perimeter: evil.example.org' }]);
  });

  it('lists the consumers (kind, custody, state, perimeter, agent version) and the broker\'s refusals', async () => {
    renderIt();
    const [agent, dispatcher] = await screen.findAllByTestId('consumer-row');
    expect(agent).toHaveTextContent('Backend agent');
    expect(agent).toHaveTextContent('Central key (held by CentralDispatch)');
    expect(agent).toHaveTextContent('agent 1.4.0 on web-01.lan');
    expect(within(agent).getByTestId('consumer-state')).toHaveTextContent('Active');
    expect(dispatcher).toHaveTextContent('managed by CentralDispatch');
    expect(within(dispatcher).queryByRole('button', { name: 'Revoke' })).toBeNull(); // CD's own identity: read only
    expect(await screen.findByTestId('broker-refusals')).toHaveTextContent('outside the perimeter: evil.example.org');
  });

  it('create → the secret shown ONCE, gone once dismissed', async () => {
    api.create.mockResolvedValue({ consumer: { ...base, id: 'k3' }, username: 'k3', password: 'S3cr3t-shown-once-ABCDEFGHIJ' });
    renderIt();
    await userEvent.click(await screen.findByRole('button', { name: 'New DNS-01 client…' }));
    const form = screen.getByTestId('create-consumer');
    await userEvent.type(within(form).getByLabelText('Name'), 'ci-runner');
    await userEvent.click(await within(form).findByLabelText('shop.example.net'));
    await userEvent.click(within(form).getByRole('button', { name: 'Create' }));
    expect(api.create).toHaveBeenCalledWith({ name: 'ci-runner', domainIds: ['d1'], custody: 'ISOLATED' });
    expect(await screen.findByTestId('consumer-secret-value')).toHaveTextContent('S3cr3t-shown-once-ABCDEFGHIJ');
    await userEvent.click(screen.getByRole('button', { name: 'I copied the secret' }));
    expect(screen.queryByText('S3cr3t-shown-once-ABCDEFGHIJ')).toBeNull();
  });

  it('IA-2: a certificate agent is managed on its page — its row links there, no perimeter / secret / revoke of its own', async () => {
    renderIt();
    const [agent, , client] = await screen.findAllByTestId('consumer-row');
    expect(within(agent).getByRole('link', { name: "Open the agent's page" })).toHaveAttribute('href', '/agents/k1');
    expect(within(agent).queryAllByRole('button')).toEqual([]);
    expect(within(client).getByRole('button', { name: 'Rotate the secret' })).toBeInTheDocument(); // the other kinds keep theirs
    expect(within(client).queryByRole('link')).toBeNull();
  });

  it('IA-2: without the agent module (no agent page), the agent row keeps its actions', async () => {
    features.agent = false;
    renderIt();
    const [agent] = await screen.findAllByTestId('consumer-row');
    expect(within(agent).queryByTestId('consumer-agent-home')).toBeNull();
    expect(within(agent).getByRole('button', { name: 'Revoke' })).toBeInTheDocument();
  });

  it('edit the perimeter (narrowing re-scopes, said); revoke only after a confirmation', async () => {
    api.setDomains.mockResolvedValue({ ...consumers[2] });
    api.revoke.mockResolvedValue({ ...consumers[2], revokedAt: new Date().toISOString() });
    renderIt();
    const [, , agent] = await screen.findAllByTestId('consumer-row'); // a DNS-01 client (an agent is edited on its page)
    await userEvent.click(within(agent).getByRole('button', { name: 'Edit the perimeter' }));
    expect(agent).toHaveTextContent('re-scopes at once');
    await userEvent.click(within(agent).getByLabelText('api.example.net'));
    await userEvent.click(within(agent).getByRole('button', { name: 'Save' }));
    expect(api.setDomains).toHaveBeenCalledWith('k3', ['d1', 'd2']);
    await waitFor(() => expect(within(agent).getByRole('button', { name: 'Revoke' })).toBeInTheDocument());
    await userEvent.click(within(agent).getByRole('button', { name: 'Revoke' }));
    expect(api.revoke).not.toHaveBeenCalled();
    expect(within(agent).getByTestId('confirm-revoke')).toHaveTextContent('live channel cut');
    await userEvent.click(within(within(agent).getByTestId('confirm-revoke')).getByRole('button', { name: 'Revoke' }));
    expect(api.revoke).toHaveBeenCalledWith('k3');
  });

  it('a non-admin is told it is reserved — nothing fetched', () => {
    as('OPERATOR');
    renderIt();
    expect(screen.getByTestId('consumers-admin-only')).toHaveTextContent('reserved to administrators');
    expect([api.list.mock.calls.length, api.refusals.mock.calls.length]).toEqual([0, 0]);
  });
});
