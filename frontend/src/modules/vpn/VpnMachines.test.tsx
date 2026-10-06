// SPDX-License-Identifier: AGPL-3.0-or-later
/** VPN L2 — machines list: status badges, revoke (confirm → uninstall command), purge only revoked, not-ready notice. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../i18n';
import { ConfirmProvider } from '../../components/ConfirmModal';
import VpnMachines from './VpnMachines';
import type { Machine } from './vpnApi';

const m = (over: Partial<Machine>): Machine => ({ id: 'x', name: 'x', meshIp: '10.88.0.2', status: 'ACTIVE', certFingerprint: 'f', certExpiresAt: '2027-10-07T00:00:00Z',
  platform: 'linux', lastSeenAt: '2026-10-07T08:00:00Z', revokedAt: null, createdAt: '2026-10-07T07:00:00Z', ...over });
const api = vi.hoisted(() => ({ vpn: { get: vi.fn() }, machines: { list: vi.fn(), revoke: vi.fn(), remove: vi.fn() } }));
vi.mock('./vpnApi', () => ({ vpnApi: api.vpn, machinesApi: api.machines }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const ready = { initialized: true, publicEndpoint: 'vpn.example.test:4242' };
const renderIt = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ConfirmProvider><MemoryRouter><VpnMachines /></MemoryRouter></ConfirmProvider>
  </QueryClientProvider>,
);
beforeEach(async () => { vi.clearAllMocks(); await i18n.changeLanguage('fr'); });

describe('VpnMachines', () => {
  it('lists machines with clear FR badges; « Enrôler » shown when the VPN is ready', async () => {
    api.vpn.get.mockResolvedValue(ready);
    api.machines.list.mockResolvedValue([m({ id: 'a', name: 'srv-a' }), m({ id: 'b', name: 'srv-b', meshIp: '10.88.0.3', status: 'PENDING', lastSeenAt: null }), m({ id: 'c', name: 'old', status: 'REVOKED' })]);
    renderIt();
    expect(within(await screen.findByTestId('machine-srv-a')).getByTestId('machine-status')).toHaveTextContent('Active');
    expect(within(screen.getByTestId('machine-srv-b')).getByTestId('machine-status')).toHaveTextContent('En attente');
    expect(within(screen.getByTestId('machine-srv-b')).getByText('Jamais')).toBeInTheDocument();
    expect(within(screen.getByTestId('machine-old')).getByTestId('machine-status')).toHaveTextContent('Révoquée');
    expect(screen.getByRole('link', { name: /Enrôler une machine/ })).toHaveAttribute('href', '/vpn/new');
  });
  it('revoke asks for confirmation, then shows the uninstall command', async () => {
    api.vpn.get.mockResolvedValue(ready);
    api.machines.list.mockResolvedValue([m({ id: 'a', name: 'srv-a' })]);
    api.machines.revoke.mockResolvedValue({ machine: m({ id: 'a', name: 'srv-a', status: 'REVOKED' }), uninstallCommand: 'sudo systemctl disable --now nebula' });
    renderIt();
    await userEvent.click(within(await screen.findByTestId('machine-srv-a')).getByRole('button', { name: 'Révoquer' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Révoquer srv-a ?');
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Révoquer' }));
    await waitFor(() => expect(api.machines.revoke).toHaveBeenCalledWith('a'));
    expect(await screen.findByTestId('uninstall-panel')).toHaveTextContent('sudo systemctl disable --now nebula');
  });
  it('a revoked machine offers « Retirer de la liste », an active one does not', async () => {
    api.vpn.get.mockResolvedValue(ready);
    api.machines.list.mockResolvedValue([m({ id: 'a', name: 'srv-a' }), m({ id: 'c', name: 'old', status: 'REVOKED' })]);
    renderIt();
    expect(within(await screen.findByTestId('machine-srv-a')).queryByRole('button', { name: 'Retirer de la liste' })).toBeNull();
    expect(within(screen.getByTestId('machine-old')).getByRole('button', { name: 'Retirer de la liste' })).toBeInTheDocument();
  });
  it('VPN not activated: notice + link to the settings, no enroll button', async () => {
    api.vpn.get.mockResolvedValue({ initialized: false, publicEndpoint: null });
    api.machines.list.mockResolvedValue([]);
    renderIt();
    expect(await screen.findByRole('note')).toHaveTextContent("Activez d'abord le VPN");
    expect(screen.getByRole('link', { name: /Ouvrir les réglages du VPN/ })).toHaveAttribute('href', '/settings?tab=vpn');
    expect(screen.queryByRole('link', { name: /Enrôler/ })).toBeNull();
    expect(screen.getByTestId('machines-empty')).toBeInTheDocument();
  });
  it('backends column; revoking a machine that serves backends warns that they become unreachable', async () => {
    api.vpn.get.mockResolvedValue(ready);
    api.machines.list.mockResolvedValue([m({ id: 'a', name: 'srv-a', _count: { backends: 1 } } as Partial<Machine>)]);
    renderIt();
    expect(within(await screen.findByTestId('machine-srv-a')).getByTestId('machine-backends')).toHaveTextContent('1');
    await userEvent.click(within(screen.getByTestId('machine-srv-a')).getByRole('button', { name: 'Révoquer' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Cette machine sert 1 backend : il deviendra injoignable.');
  });
});
