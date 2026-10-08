// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** VPN tab of a remote backend: live state, throwaway enrollment while pending, cut access (confirm) — its only destructive action (delete lives in « Avancé »). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import toast from 'react-hot-toast';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n from '../../i18n';
import { useAuthStore } from '../../stores/authStore';
import { ConfirmProvider } from '../../components/ConfirmModal';
import RemoteBackendPanel from './RemoteBackendPanel';

const api = vi.hoisted(() => ({ state: vi.fn(), check: vi.fn(), cut: vi.fn(), throwaway: vi.fn() }));
vi.mock('./vpnApi', () => ({ remoteApi: api }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../components/Gate', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
const st = (state: string, extra = {}) => ({ backendId: 'b1', state, meshIp: '10.88.0.2', lastSeenAt: '2026-10-09T08:00:00Z', certExpiresAt: '2027-10-09T00:00:00Z', revokedAt: null, ...extra });
const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ConfirmProvider><RemoteBackendPanel backendId="b1" /></ConfirmProvider></QueryClientProvider>);
beforeEach(async () => { vi.clearAllMocks(); useAuthStore.setState({ user: { id: 'u1', email: 'a@b.c', role: 'ADMIN' } } as never); await i18n.changeLanguage('fr'); });

describe('RemoteBackendPanel', () => {
  it('a machine that has not joined: cert « Pas encore émis », and a throwaway script on demand (ADMIN)', async () => {
    api.state.mockResolvedValue(st('PENDING', { certExpiresAt: null, throwaway: null }));
    api.throwaway.mockResolvedValue({ sessionId: 's', pendingIp: '10.88.255.254', command: "printf '%s' 'NEW' | base64 -d | sudo sh", script: '#!/bin/sh', fileName: 'enroll-nas.sh', blocks: '', expiresAt: new Date(Date.now() + 600_000).toISOString() });
    renderIt();
    expect(await screen.findByText('Pas encore émis')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: "Générer le script d'enrôlement" }));
    expect(api.throwaway).toHaveBeenCalledWith('b1');
    expect(await screen.findByTestId('throwaway-command')).toHaveTextContent('NEW');
    expect(screen.getByTestId('throwaway-status')).toHaveTextContent(/le script expire dans (10:00|09:5\d)/);
  });
  it('reopened later: the live session state shows without the script (shown once) — expired, used', async () => {
    api.state.mockResolvedValueOnce(st('PENDING', { certExpiresAt: null, throwaway: { sessionId: 's0', status: 'PENDING', expiresAt: new Date(Date.now() - 1000).toISOString(), pendingIp: '10.88.255.254' } }));
    renderIt();
    expect(await screen.findByTestId('throwaway-status')).toHaveTextContent('Le script a expiré sans être utilisé.');
    expect(screen.queryByTestId('throwaway-command')).toBeNull();
    expect(screen.getByRole('button', { name: 'Relancer (nouveau script)' })).toBeInTheDocument();
  });
  it('a used session says the machine enrolled with its own key (no relaunch offered)', async () => {
    api.state.mockResolvedValue(st('PENDING', { certExpiresAt: null, throwaway: { sessionId: 's0', status: 'USED', expiresAt: new Date().toISOString(), pendingIp: null } }));
    renderIt();
    expect(await screen.findByTestId('throwaway-status')).toHaveTextContent('Machine enrôlée avec sa propre clé');
    expect(screen.queryByRole('button', { name: 'Relancer (nouveau script)' })).toBeNull();
  });
  it('a connected machine is not offered a new enrollment', async () => {
    api.state.mockResolvedValue(st('ACTIVE'));
    renderIt();
    await screen.findByTestId('remote-state');
    expect(screen.queryByTestId('remote-enroll-again')).toBeNull();
  });
  it('shows the live VPN state and the address', async () => {
    api.state.mockResolvedValue(st('ACTIVE'));
    renderIt();
    expect(await screen.findByTestId('remote-state')).toHaveTextContent('Connecté');
    expect(screen.getByText('10.88.0.2')).toBeInTheDocument();
  });
  it('cut access: confirmation, then « Accès coupé »; the button is disabled once cut', async () => {
    api.state.mockResolvedValueOnce(st('ACTIVE')).mockResolvedValue(st('REVOKED', { revokedAt: '2026-10-09T09:00:00Z' }));
    api.cut.mockResolvedValue(st('REVOKED'));
    renderIt();
    await userEvent.click(await screen.findByRole('button', { name: "Couper l'accès VPN" }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: "Couper l'accès VPN" }));
    await waitFor(() => expect(api.cut).toHaveBeenCalledWith('b1'));
    expect(await screen.findByText('Accès coupé', { selector: '[data-testid="remote-state"]' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: "Couper l'accès VPN" })).toBeDisabled();
  });
  it('its ONLY destructive action is « Couper l\'accès VPN » — deleting the backend lives in « Avancé »', async () => {
    api.state.mockResolvedValue(st('ACTIVE'));
    renderIt();
    expect(await screen.findByRole('button', { name: "Couper l'accès VPN" })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Supprimer/ })).toBeNull();
    expect(screen.queryByText(/systemctl/)).toBeNull(); // no uninstall command shown here, ever
  });
  it('« Vérifier maintenant » that fails says so (toast) instead of failing silently', async () => {
    api.state.mockResolvedValue(st('ACTIVE'));
    api.check.mockRejectedValue(new Error('network'));
    renderIt();
    await userEvent.click(await screen.findByRole('button', { name: 'Vérifier maintenant' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("L'opération a échoué."));
  });
  it('the values and the check button carry a theme text token (nothing falls back to the browser black)', async () => {
    api.state.mockResolvedValue(st('ACTIVE'));
    renderIt();
    const values = [await screen.findByText('10.88.0.2'), ...screen.getAllByText(/^\d{2}\/\d{2}\/\d{4}/, { selector: 'span' })];
    expect(values).toHaveLength(3); // address, last seen, certificate expiry
    for (const v of values) expect(v).toHaveClass('text-content-primary');
    expect(screen.getByRole('button', { name: 'Vérifier maintenant' })).toHaveClass('text-content-primary');
    expect(screen.getByText(/^Urgence/)).toHaveClass('text-content-primary');
  });
});
