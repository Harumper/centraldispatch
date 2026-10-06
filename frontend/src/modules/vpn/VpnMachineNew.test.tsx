// SPDX-License-Identifier: AGPL-3.0-or-later
/** VPN L2 — enrollment page: the one-time command, the warning, then pending → joined (polling check). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import toast from 'react-hot-toast';
import i18n from '../../i18n';
import VpnMachineNew from './VpnMachineNew';

const machine = { id: 'm1', name: 'site-b', meshIp: '10.88.0.2', status: 'PENDING', certFingerprint: 'f', certExpiresAt: '2027-10-07T00:00:00Z', platform: 'linux', lastSeenAt: null, revokedAt: null, createdAt: '' };
const api = vi.hoisted(() => ({ enroll: vi.fn(), check: vi.fn() }));
vi.mock('./vpnApi', () => ({ machinesApi: api }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><VpnMachineNew /></MemoryRouter></QueryClientProvider>);
beforeEach(async () => { vi.clearAllMocks(); await i18n.changeLanguage('en'); });

describe('VpnMachineNew', () => {
  it('generate → the command (once) with the private-key warning, then waits, then « joined »', async () => {
    api.enroll.mockResolvedValue({ machine, command: "echo 'ZWNobyBoaQ==' | base64 -d | sh" });
    api.check.mockResolvedValueOnce(machine).mockResolvedValue({ ...machine, status: 'ACTIVE' });
    renderIt();
    await userEvent.type(screen.getByLabelText('Machine name'), 'site-b');
    await userEvent.click(screen.getByRole('button', { name: 'Generate the command' }));
    expect(api.enroll).toHaveBeenCalledWith('site-b');
    expect(await screen.findByTestId('enroll-command')).toHaveTextContent("echo 'ZWNobyBoaQ==' | base64 -d | sh");
    expect(screen.getByRole('alert')).toHaveTextContent('shown ONCE and never stored');
    expect(screen.getByText(/joins the VPN as 10.88.0.2/)).toBeInTheDocument();
    expect(screen.getByTestId('machine-waiting')).toBeInTheDocument();
    expect(await screen.findByTestId('machine-joined', {}, { timeout: 6000 })).toHaveTextContent('site-b joined the VPN (10.88.0.2).');
  }, 10000);
  it('a server refusal is explained by its code (no endpoint)', async () => {
    api.enroll.mockRejectedValue({ response: { data: { code: 'NO_ENDPOINT' } } });
    renderIt();
    await userEvent.type(screen.getByLabelText('Machine name'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Generate the command' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Set the VPN public endpoint first (Settings → VPN).'));
  });
});
