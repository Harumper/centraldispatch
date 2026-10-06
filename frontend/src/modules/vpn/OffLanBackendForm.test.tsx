// SPDX-License-Identifier: AGPL-3.0-or-later
/** VPN L3 — off-LAN branch of the backend wizard: active machines only, test before create (no ghost backend). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../i18n';
import OffLanBackendForm from './OffLanBackendForm';

const M = (id: string, name: string, status: string, ip: string) => ({ id, name, meshIp: ip, status, certFingerprint: 'f', certExpiresAt: '', platform: 'linux', lastSeenAt: null, revokedAt: null, createdAt: '' });
const api = vi.hoisted(() => ({ machines: { list: vi.fn() }, offlan: { test: vi.fn(), create: vi.fn() } }));
vi.mock('./vpnApi', () => ({ machinesApi: api.machines, offlanApi: api.offlan }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const onCreated = vi.fn();
const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><OffLanBackendForm onCreated={onCreated} onCancel={() => {}} /></MemoryRouter></QueryClientProvider>);
beforeEach(async () => { vi.clearAllMocks(); await i18n.changeLanguage('en'); });

const fill = async (port: string) => {
  await userEvent.selectOptions(await screen.findByLabelText('Machine *'), 'm1');
  await userEvent.type(screen.getByLabelText('Service port on the machine *'), port);
};

describe('OffLanBackendForm', () => {
  it('only ACTIVE machines are offered (pending/revoked hidden)', async () => {
    api.machines.list.mockResolvedValue([M('m1', 'site-b', 'ACTIVE', '10.88.0.2'), M('m2', 'site-c', 'PENDING', '10.88.0.3'), M('m3', 'old', 'REVOKED', '10.88.0.4')]);
    renderIt();
    const options = Array.from((await screen.findByLabelText('Machine *') as HTMLSelectElement).options).map((o) => o.textContent);
    expect(options).toEqual(['Choose an enrolled machine…', 'site-b — 10.88.0.2']);
  });
  it('no active machine: explains it (with the pending count) and links to the enrollment', async () => {
    api.machines.list.mockResolvedValue([M('m2', 'site-c', 'PENDING', '10.88.0.3')]);
    renderIt();
    expect(await screen.findByTestId('offlan-no-machine')).toHaveTextContent('1 machine is waiting to join.');
    expect(screen.getByRole('link', { name: 'Enroll a machine' })).toHaveAttribute('href', '/vpn/new');
  });
  it('test OK (joined + port answers) → create enabled → host set server-side, onCreated(id)', async () => {
    api.machines.list.mockResolvedValue([M('m1', 'site-b', 'ACTIVE', '10.88.0.2')]);
    api.offlan.test.mockResolvedValue({ machine: { name: 'site-b', meshIp: '10.88.0.2', status: 'ACTIVE', joined: true }, port: { number: 8080, responds: true, responseTimeMs: 3 }, reachable: true });
    api.offlan.create.mockResolvedValue({ id: 'b9' });
    renderIt();
    await fill('8080');
    const create = screen.getByRole('button', { name: 'Create the backend' });
    expect(create).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Test the connectivity' }));
    expect(api.offlan.test).toHaveBeenCalledWith('m1', 8080);
    expect(await screen.findByTestId('offlan-test-result')).toHaveTextContent('Port 8080 answers on 10.88.0.2 (3 ms)');
    await userEvent.type(screen.getByLabelText('Backend name *'), 'nas-site-b');
    await userEvent.click(create);
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('b9'));
    expect(api.offlan.create).toHaveBeenCalledWith({ meshNodeId: 'm1', name: 'nas-site-b', description: null });
  });
  it('port silent → « does not answer », creation stays disabled; changing the port drops the old result', async () => {
    api.machines.list.mockResolvedValue([M('m1', 'site-b', 'ACTIVE', '10.88.0.2')]);
    api.offlan.test.mockResolvedValue({ machine: { name: 'site-b', meshIp: '10.88.0.2', status: 'ACTIVE', joined: true }, port: { number: 9999, responds: false, responseTimeMs: null }, reachable: false });
    renderIt();
    await fill('9999');
    await userEvent.type(screen.getByLabelText('Backend name *'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Test the connectivity' }));
    expect(await screen.findByTestId('offlan-test-result')).toHaveTextContent('does not answer');
    expect(screen.getByRole('button', { name: 'Create the backend' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Service port on the machine *'), '1');
    expect(screen.queryByTestId('offlan-test-result')).toBeNull();
  });
  it('the machine already has its backend → link to it', async () => {
    api.machines.list.mockResolvedValue([M('m1', 'site-b', 'ACTIVE', '10.88.0.2')]);
    api.offlan.test.mockResolvedValue({ machine: { name: 'site-b', meshIp: '10.88.0.2', status: 'ACTIVE', joined: true }, port: { number: 80, responds: true, responseTimeMs: 1 }, reachable: true });
    api.offlan.create.mockRejectedValue({ response: { data: { code: 'BACKEND_EXISTS', backendId: 'b1' } } });
    renderIt();
    await fill('80');
    await userEvent.click(screen.getByRole('button', { name: 'Test the connectivity' }));
    await screen.findByTestId('offlan-test-result');
    await userEvent.type(screen.getByLabelText('Backend name *'), 'dup');
    await userEvent.click(screen.getByRole('button', { name: 'Create the backend' }));
    expect(await screen.findByRole('link', { name: 'Open it' })).toHaveAttribute('href', '/backends/b1');
  });
});
