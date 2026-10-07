// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** VPN F2 + v2 — remote branch of the unified wizard: enrollment as a step, throwaway paste-script (10 min, relaunchable), wait, optional port test. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import toast from 'react-hot-toast';
import i18n from '../../i18n';
import { useAuthStore } from '../../stores/authStore';
import RemoteBackendWizard from './RemoteBackendWizard';

const ready = { initialized: true, publicHost: 'vpn.example.test' };
const api = vi.hoisted(() => ({ vpn: { get: vi.fn() }, remote: { enroll: vi.fn(), check: vi.fn(), test: vi.fn(), throwaway: vi.fn() } }));
vi.mock('./vpnApi', () => ({ vpnApi: api.vpn, remoteApi: api.remote }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
const onDone = vi.fn();
const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><RemoteBackendWizard onDone={onDone} onCancel={() => {}} /></MemoryRouter></QueryClientProvider>);
const st = (state: string, throwaway: object | null = null) => ({ backendId: 'b1', state, meshIp: '10.88.0.2', lastSeenAt: null, certExpiresAt: null, revokedAt: null, enrollment: null, throwaway });
const CMD = "printf '%s' 'AAA' | base64 -d | sudo sh";
const inMin = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
let sid = 0;
const sess = (cmd = CMD, expiresAt = inMin(10)) => ({ sessionId: `s${++sid}`, pendingIp: '10.88.255.254', command: cmd, script: '#!/bin/sh\n# CentralDispatch VPN — enrollment', expiresAt });
beforeEach(async () => { vi.clearAllMocks(); useAuthStore.setState({ user: { id: 'u1', email: 'a@b.c', role: 'ADMIN' } } as never); await i18n.changeLanguage('en'); });

describe('RemoteBackendWizard', () => {
  it('VPN not configured → guidance + link to Settings → VPN (no form)', async () => {
    api.vpn.get.mockResolvedValue({ initialized: false, publicHost: null });
    renderIt();
    expect(await screen.findByTestId('remote-not-configured')).toHaveTextContent('not activated yet');
    expect(screen.getByRole('link', { name: /Open the VPN settings/ })).toHaveAttribute('href', '/settings?tab=vpn');
  });
  it('name → enroll (no public link) → throwaway script generated + countdown + waiting → joined → port test → Done(id)', async () => {
    api.vpn.get.mockResolvedValue(ready);
    api.remote.enroll.mockResolvedValue({ backend: { id: 'b1', name: 'nas-site-b', host: '10.88.0.2' }, enrollment: null });
    api.remote.throwaway.mockResolvedValue(sess());
    api.remote.check.mockResolvedValueOnce(st('PENDING')).mockResolvedValue(st('ACTIVE'));
    api.remote.test.mockResolvedValue({ state: 'ACTIVE', joined: true, port: { number: 8080, responds: true, responseTimeMs: 2 }, reachable: true });
    renderIt();
    await userEvent.type(await screen.findByLabelText('Backend name *'), 'nas-site-b');
    await userEvent.click(screen.getByRole('button', { name: 'Create and get the command' }));
    expect(api.remote.enroll).toHaveBeenCalledWith({ name: 'nas-site-b', description: null, enrollment: 'throwaway' });
    expect(await screen.findByTestId('throwaway-command')).toHaveTextContent(CMD);
    expect(api.remote.throwaway).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('throwaway-status')).toHaveTextContent(/Waiting for the machine — the script expires in (10:00|09:5\d)\./);
    expect(screen.getByTestId('remote-waiting')).toBeInTheDocument();
    expect(await screen.findByTestId('remote-joined', {}, { timeout: 6000 })).toHaveTextContent('nas-site-b joined the VPN (10.88.0.2).');
    await userEvent.type(screen.getByLabelText('Test a service port (optional)'), '8080');
    await userEvent.click(screen.getByRole('button', { name: 'Test' }));
    expect(await screen.findByTestId('remote-port-result')).toHaveTextContent('Port 8080 answers on the VPN address (2 ms)');
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledWith('b1');
  }, 12000);
  it('a non-admin creates the backend but is told an administrator must generate the script', async () => {
    useAuthStore.setState({ user: { id: 'u2', email: 'o@b.c', role: 'OPERATOR' } } as never);
    api.vpn.get.mockResolvedValue(ready);
    api.remote.enroll.mockResolvedValue({ backend: { id: 'b4', name: 'op', host: '10.88.0.5' }, enrollment: null });
    api.remote.check.mockResolvedValue(st('PENDING'));
    renderIt();
    await userEvent.type(await screen.findByLabelText('Backend name *'), 'op');
    await userEvent.click(screen.getByRole('button', { name: 'Create and get the command' }));
    expect(await screen.findByTestId('throwaway-admin-only')).toHaveTextContent('Only an administrator');
    expect(api.remote.throwaway).not.toHaveBeenCalled();
  });
  it('leaving before the machine joins is allowed: « Finish without waiting » ends on the existing backend', async () => {
    api.vpn.get.mockResolvedValue(ready);
    api.remote.enroll.mockResolvedValue({ backend: { id: 'b2', name: 'later', host: '10.88.0.3' }, enrollment: null });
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
  it('an INVALID name says why, under the field (not a bare 400 / generic toast)', async () => {
    api.vpn.get.mockResolvedValue(ready);
    api.remote.enroll.mockRejectedValue({ response: { status: 400, data: { code: 'INVALID_NAME', reason: 'BAD_CHARS' } } });
    renderIt();
    await userEvent.type(await screen.findByLabelText('Backend name *'), 'nas site');
    await userEvent.click(screen.getByRole('button', { name: 'Create and get the command' }));
    expect(await screen.findByTestId('remote-name-error')).toHaveTextContent('Only letters, digits, dot, dash or underscore');
    expect(screen.getByLabelText('Backend name *')).toHaveAttribute('aria-invalid', 'true');
    expect(toast.error).not.toHaveBeenCalled();
  });
  it('« view the script » shows the readable script; expired (server) → relaunch gives a NEW script', async () => {
    api.vpn.get.mockResolvedValue(ready);
    const first = sess(CMD, inMin(10));
    api.remote.enroll.mockResolvedValue({ backend: { id: 'b3', name: 'nas', host: '10.88.0.4' }, enrollment: null });
    api.remote.throwaway.mockResolvedValueOnce(first).mockResolvedValue(sess("printf '%s' 'BBB' | base64 -d | sudo sh"));
    api.remote.check.mockResolvedValue(st('PENDING', { sessionId: first.sessionId, status: 'EXPIRED', expiresAt: first.expiresAt, pendingIp: null }));
    renderIt();
    await userEvent.type(await screen.findByLabelText('Backend name *'), 'nas');
    await userEvent.click(screen.getByRole('button', { name: 'Create and get the command' }));
    expect(await screen.findByText('The script expired without being used. Relaunch to get a new one.')).toBeInTheDocument();
    expect(screen.queryByTestId('throwaway-command')).toBeNull(); // an expired script is not offered any more
    await userEvent.click(screen.getByRole('button', { name: 'Relaunch (new script)' }));
    expect(api.remote.throwaway).toHaveBeenCalledTimes(2);
    expect(await screen.findByTestId('throwaway-command')).toHaveTextContent('BBB');
    await userEvent.click(screen.getByText('View the script'));
    expect(screen.getByTestId('throwaway-script-body')).toHaveTextContent('# CentralDispatch VPN — enrollment');
  });
});
