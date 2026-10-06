// SPDX-License-Identifier: AGPL-3.0-or-later
/** VPN F2 — remote branch of the unified wizard: enrollment as a step, copy-once command, wait, optional port test. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import toast from 'react-hot-toast';
import i18n from '../../i18n';
import RemoteBackendWizard from './RemoteBackendWizard';

const ready = { initialized: true, publicEndpoint: 'vpn.example.test:4242' };
const api = vi.hoisted(() => ({ vpn: { get: vi.fn() }, remote: { enroll: vi.fn(), check: vi.fn(), test: vi.fn() } }));
vi.mock('./vpnApi', () => ({ vpnApi: api.vpn, remoteApi: api.remote }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
const onDone = vi.fn();
const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><RemoteBackendWizard onDone={onDone} onCancel={() => {}} /></MemoryRouter></QueryClientProvider>);
const st = (state: string) => ({ backendId: 'b1', state, meshIp: '10.88.0.2', lastSeenAt: null, certExpiresAt: '', revokedAt: null });
beforeEach(async () => { vi.clearAllMocks(); await i18n.changeLanguage('en'); });

describe('RemoteBackendWizard', () => {
  it('VPN not configured → guidance + link to Settings → VPN (no form)', async () => {
    api.vpn.get.mockResolvedValue({ initialized: false, publicEndpoint: null });
    renderIt();
    expect(await screen.findByTestId('remote-not-configured')).toHaveTextContent('not activated yet');
    expect(screen.getByRole('link', { name: /Open the VPN settings/ })).toHaveAttribute('href', '/settings?tab=vpn');
  });
  it('name → enroll → copy-once command + waiting → joined → optional port test → Done(id)', async () => {
    api.vpn.get.mockResolvedValue(ready);
    api.remote.enroll.mockResolvedValue({ backend: { id: 'b1', name: 'nas-site-b', host: '10.88.0.2' }, command: "echo 'ZQ==' | base64 -d | sh" });
    api.remote.check.mockResolvedValueOnce(st('PENDING')).mockResolvedValue(st('ACTIVE'));
    api.remote.test.mockResolvedValue({ state: 'ACTIVE', joined: true, port: { number: 8080, responds: true, responseTimeMs: 2 }, reachable: true });
    renderIt();
    await userEvent.type(await screen.findByLabelText('Backend name *'), 'nas-site-b');
    await userEvent.click(screen.getByRole('button', { name: 'Create and get the command' }));
    expect(api.remote.enroll).toHaveBeenCalledWith({ name: 'nas-site-b', description: null });
    expect(await screen.findByTestId('remote-command')).toHaveTextContent("echo 'ZQ==' | base64 -d | sh");
    expect(screen.getByRole('alert')).toHaveTextContent('shown ONCE and never stored');
    expect(screen.getByTestId('remote-waiting')).toBeInTheDocument();
    expect(await screen.findByTestId('remote-joined', {}, { timeout: 6000 })).toHaveTextContent('nas-site-b joined the VPN (10.88.0.2).');
    await userEvent.type(screen.getByLabelText('Test a service port (optional)'), '8080');
    await userEvent.click(screen.getByRole('button', { name: 'Test' }));
    expect(await screen.findByTestId('remote-port-result')).toHaveTextContent('Port 8080 answers on the VPN address (2 ms)');
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledWith('b1');
  }, 12000);
  it('leaving before the machine joins is allowed: « Finish without waiting » ends on the existing backend', async () => {
    api.vpn.get.mockResolvedValue(ready);
    api.remote.enroll.mockResolvedValue({ backend: { id: 'b2', name: 'later', host: '10.88.0.3' }, command: 'echo x' });
    api.remote.check.mockResolvedValue(st('PENDING'));
    renderIt();
    await userEvent.type(await screen.findByLabelText('Backend name *'), 'later');
    await userEvent.click(screen.getByRole('button', { name: 'Create and get the command' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Finish without waiting' }));
    expect(onDone).toHaveBeenCalledWith('b2');
  });
  it('a refused name is explained by its code', async () => {
    api.vpn.get.mockResolvedValue(ready);
    api.remote.enroll.mockRejectedValue({ response: { data: { code: 'NAME_TAKEN' } } });
    renderIt();
    await userEvent.type(await screen.findByLabelText('Backend name *'), 'dup');
    await userEvent.click(screen.getByRole('button', { name: 'Create and get the command' }));
    expect(toast.error).toHaveBeenCalledWith('A backend with this name already exists.');
  });
});
