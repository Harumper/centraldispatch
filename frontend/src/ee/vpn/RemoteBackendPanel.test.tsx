// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** VPN F2 + v2 — VPN tab of a remote backend: live state, throwaway enrollment while pending, cut access (confirm), delete IN PLACE with the uninstall commands, HAS_SERVICES names + « (archived) ». */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n from '../../i18n';
import { useAuthStore } from '../../stores/authStore';
import { ConfirmProvider } from '../../components/ConfirmModal';
import RemoteBackendPanel from './RemoteBackendPanel';

const api = vi.hoisted(() => ({ state: vi.fn(), check: vi.fn(), cut: vi.fn(), remove: vi.fn(), throwaway: vi.fn() }));
vi.mock('./vpnApi', () => ({ remoteApi: api }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../components/Gate', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
const onDeleted = vi.fn();
/** As served by the API (backend enrollCommand.ts UNINSTALL_COMMANDS) — the panel renders them, it defines none. */
const UNINSTALL = ['sudo systemctl disable --now nebula', 'sudo rm -rf /etc/nebula /usr/local/bin/nebula /etc/systemd/system/nebula.service', 'sudo systemctl daemon-reload'];
const st = (state: string, extra = {}) => ({ backendId: 'b1', state, meshIp: '10.88.0.2', lastSeenAt: '2026-10-09T08:00:00Z', certExpiresAt: '2027-10-09T00:00:00Z', revokedAt: null, uninstallCommands: UNINSTALL, ...extra });
const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ConfirmProvider><RemoteBackendPanel backendId="b1" onDeleted={onDeleted} /></ConfirmProvider></QueryClientProvider>);
beforeEach(async () => { vi.clearAllMocks(); useAuthStore.setState({ user: { id: 'u1', email: 'a@b.c', role: 'ADMIN' } } as never); await i18n.changeLanguage('fr'); });

describe('RemoteBackendPanel', () => {
  it('a machine that has not joined: cert « pas encore émis », and a throwaway script on demand (ADMIN)', async () => {
    api.state.mockResolvedValue(st('PENDING', { certExpiresAt: null, throwaway: null }));
    api.throwaway.mockResolvedValue({ sessionId: 's', pendingIp: '10.88.255.254', command: "printf '%s' 'NEW' | base64 -d | sudo sh", script: '#!/bin/sh', fileName: 'enroll-nas.sh', blocks: '', expiresAt: new Date(Date.now() + 600_000).toISOString() });
    renderIt();
    expect(await screen.findByText('pas encore émis')).toBeInTheDocument();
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
  it('delete: the section changes IN PLACE (no modal) to the uninstall commands + confirmation; Cancel goes back', async () => {
    api.state.mockResolvedValue(st('ACTIVE'));
    renderIt();
    await userEvent.click(await screen.findByRole('button', { name: 'Supprimer le backend' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const confirmBox = screen.getByTestId('remote-delete-confirm');
    expect(screen.getByTestId('remote-uninstall-commands').textContent).toBe(
      'sudo systemctl disable --now nebula\nsudo rm -rf /etc/nebula /usr/local/bin/nebula /etc/systemd/system/nebula.service\nsudo systemctl daemon-reload');
    expect(confirmBox).toHaveTextContent('retente en boucle');
    expect(api.remove).not.toHaveBeenCalled();
    await userEvent.click(within(confirmBox).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByTestId('remote-delete-confirm')).toBeNull();
    expect(screen.getByRole('button', { name: 'Supprimer le backend' })).toBeInTheDocument();
  });
  it('the copy button copies the three commands', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    api.state.mockResolvedValue(st('ACTIVE'));
    renderIt();
    await userEvent.click(await screen.findByRole('button', { name: 'Supprimer le backend' }));
    await userEvent.click(within(screen.getByTestId('remote-delete-confirm')).getByRole('button', { name: 'Copier' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining('sudo systemctl daemon-reload')));
  });
  it('delete blocked: lists the services and flags an archived one, with the archived hint; back to normal', async () => {
    api.state.mockResolvedValue(st('ACTIVE'));
    api.remove.mockRejectedValue({ response: { data: { code: 'HAS_SERVICES', services: [{ id: 's1', name: 'files (:8080)', archived: false }, { id: 's2', name: 'old (:9000)', archived: true }] } } });
    renderIt();
    await userEvent.click(await screen.findByRole('button', { name: 'Supprimer le backend' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmer la suppression' }));
    const box = await screen.findByTestId('remote-blocking');
    expect(box).toHaveTextContent('files (:8080)');
    expect(box).toHaveTextContent('old (:9000) (archivé)');
    expect(box).toHaveTextContent('Services → archivés');
    expect(screen.queryByTestId('remote-delete-confirm')).toBeNull();
    expect(onDeleted).not.toHaveBeenCalled();
  });
  it('confirm → DELETE (revoke + delete) → onDeleted', async () => {
    api.state.mockResolvedValue(st('PENDING'));
    api.remove.mockResolvedValue(undefined);
    renderIt();
    await userEvent.click(await screen.findByRole('button', { name: 'Supprimer le backend' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmer la suppression' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('b1'));
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
  });
});
