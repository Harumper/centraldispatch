// SPDX-License-Identifier: AGPL-3.0-or-later
/** VPN F2 — VPN tab of a remote backend: live state, cut access (confirm), delete with HAS_SERVICES names + « (archived) ». */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n from '../../i18n';
import { ConfirmProvider } from '../../components/ConfirmModal';
import RemoteBackendPanel from './RemoteBackendPanel';

const api = vi.hoisted(() => ({ state: vi.fn(), check: vi.fn(), cut: vi.fn(), remove: vi.fn() }));
vi.mock('./vpnApi', () => ({ remoteApi: api }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../components/Gate', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
const onDeleted = vi.fn();
const st = (state: string, extra = {}) => ({ backendId: 'b1', state, meshIp: '10.88.0.2', lastSeenAt: '2026-10-09T08:00:00Z', certExpiresAt: '2027-10-09T00:00:00Z', revokedAt: null, ...extra });
const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ConfirmProvider><RemoteBackendPanel backendId="b1" onDeleted={onDeleted} /></ConfirmProvider></QueryClientProvider>);
beforeEach(async () => { vi.clearAllMocks(); await i18n.changeLanguage('fr'); });

describe('RemoteBackendPanel', () => {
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
  it('delete blocked: lists the services and flags an archived one, with the archived hint', async () => {
    api.state.mockResolvedValue(st('ACTIVE'));
    api.remove.mockRejectedValue({ response: { data: { code: 'HAS_SERVICES', services: [{ id: 's1', name: 'files (:8080)', archived: false }, { id: 's2', name: 'old (:9000)', archived: true }] } } });
    renderIt();
    await userEvent.click(await screen.findByRole('button', { name: 'Supprimer le backend' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer' }));
    const box = await screen.findByTestId('remote-blocking');
    expect(box).toHaveTextContent('files (:8080)');
    expect(box).toHaveTextContent('old (:9000) (archivé)');
    expect(box).toHaveTextContent('Services → archivés');
    expect(onDeleted).not.toHaveBeenCalled();
  });
  it('delete OK → onDeleted', async () => {
    api.state.mockResolvedValue(st('PENDING'));
    api.remove.mockResolvedValue(undefined);
    renderIt();
    await userEvent.click(await screen.findByRole('button', { name: 'Supprimer le backend' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
  });
});
