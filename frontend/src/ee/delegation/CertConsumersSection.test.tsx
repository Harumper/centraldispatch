// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot UI-4a — the certificate consumers' screen: listed with their kind, perimeter, custody, state;
 * create returns the secret ONCE (dismissed, never shown again); perimeter edited; revoke confirmed
 * (its channel is cut server side); a Dispatcher's identity read only; the broker's refusals listed;
 * reserved to an administrator (nothing fetched otherwise). Lot IA-3a (D1): the DNS-01 broker's CLIENTS only — a
 * certificate agent (an identity with a backend) is never listed here: its section is the agents' one.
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
const standby = { ...base, id: 'k4', name: 'standby-a', standbyHost: 'standby-a.lan', custody: 'CENTRAL', domains: [] };
const renderIt = () => render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CertConsumersSection /></QueryClientProvider></MemoryRouter>);
const as = (role: string) => useAuthStore.setState({ user: { id: 'u', email: 'a@b.c', role, permissions: ['settings:read', 'settings:write'] } } as never);

describe('CertConsumersSection (lot UI-4a)', () => {
  beforeEach(() => {
    vi.clearAllMocks(); as('ADMIN'); features.agent = true;
    api.list.mockResolvedValue(consumers);
    api.refusals.mockResolvedValue([{ id: 'a1', createdAt: new Date().toISOString(), resourceId: 'k1', resourceName: 'web-01', message: 'cert broker: outside the perimeter: evil.example.org' }]);
  });

  it('lists the broker\'s clients (kind, custody, state, perimeter) and its refusals — never an agent (D1)', async () => {
    renderIt();
    const rows = await screen.findAllByTestId('consumer-row');
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining('dispatcher-alpha'), expect.stringContaining('ci-runner')]);
    expect(rows.some((r) => r.textContent?.includes('web-01'))).toBe(false); // the agent: its own section, not here (the refusals may name it)
    const [dispatcher, client] = rows;
    expect(within(client).getByTestId('consumer-state')).toHaveTextContent('Active');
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

  it('D1: an agent stays out, with or without the agent module; the other kinds keep their actions', async () => {
    for (const on of [true, false]) {
      features.agent = on;
      const { unmount } = renderIt();
      const rows = await screen.findAllByTestId('consumer-row');
      expect(rows).toHaveLength(2);
      expect(rows.some((r) => r.textContent?.includes('web-01'))).toBe(false);
      expect(within(rows[1]).getByRole('button', { name: 'Revoke' })).toBeInTheDocument();
      unmount();
    }
  });

  it('edit the perimeter (narrowing re-scopes, said); revoke only after a confirmation', async () => {
    api.setDomains.mockResolvedValue({ ...consumers[2] });
    api.revoke.mockResolvedValue({ ...consumers[2], revokedAt: new Date().toISOString() });
    renderIt();
    const [, agent] = await screen.findAllByTestId('consumer-row'); // the DNS-01 client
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

  it('lot IA-3b (D2) — « rotate the secret » only for a DNS-01 client: never a standby host (mTLS), never a Dispatcher (CD\'s own)', async () => {
    api.list.mockResolvedValue([...consumers, standby]);
    renderIt();
    const rows = await screen.findAllByTestId('consumer-row');
    const byName = (n: string) => rows.find((r) => r.textContent?.includes(n))!;
    expect(within(byName('ci-runner')).getByRole('button', { name: 'Rotate the secret' })).toBeInTheDocument();
    expect(within(byName('standby-a')).queryByRole('button', { name: 'Rotate the secret' })).toBeNull();
    expect(within(byName('standby-a')).getByRole('button', { name: 'Revoke' })).toBeInTheDocument(); // still revocable
    // D3 (b): its ONE identity action is revocation — no broker perimeter to edit; its topology lives in System › HA
    expect(within(byName('standby-a')).queryByRole('button', { name: 'Edit the perimeter' })).toBeNull();
    expect(within(byName('standby-a')).getByRole('link', { name: /System › HA/ })).toHaveAttribute('href', '/settings/system/ha');
    expect(within(byName('ci-runner')).getByRole('button', { name: 'Edit the perimeter' })).toBeInTheDocument();
    expect(within(byName('dispatcher-alpha')).queryAllByRole('button')).toEqual([]);
  });
});
