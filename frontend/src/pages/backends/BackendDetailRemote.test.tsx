// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Backend detail — ONE delete, in the bottom danger zone (lot A: no « Advanced » tab), for every backend (local or remote); hard block while
 * a service is attached (the services listed, each opening its page); a remote backend's uninstall
 * commands appear only AFTER the delete succeeded. The VPN tab exists only for a remote backend.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import i18n from '../../i18n';
import { ConfirmProvider } from '../../components/ConfirmModal';
import BackendDetail from './BackendDetail';

const state = vi.hoisted(() => ({ backend: {} as Record<string, unknown>, vpn: true }));
const del = vi.hoisted(() => vi.fn());
vi.mock('../../services/api', () => ({ backendApi: { get: async () => ({ data: state.backend }), update: vi.fn(), check: vi.fn(), delete: del } }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: state.vpn }) }));
vi.mock('../../eeModules', () => ({ eeLazy: () => ({ backendId }: { backendId: string }) => <div>vpn-panel {backendId}</div>, isEeAvailable: () => true }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../components/Gate', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

const base = { id: 'b1', name: 'nas', host: '10.88.0.2', tags: [], reachable: false, lastCheckedAt: null, createdAt: '', updatedAt: '', services: [] };
const remote = { ...base, meshNodeId: 'm1', meshNode: { id: 'm1', name: 'nas', status: 'ACTIVE' } };
const attached = [{ id: 'j1', port: 8080, protocol: 'http', weight: 1, service: { id: 's1', name: 'files' } }, { id: 'j2', port: 9000, protocol: 'http', weight: 1, service: { id: 's2', name: 'wiki' } }];
const UNINSTALL = ['sudo systemctl disable --now nebula', 'sudo rm -rf /etc/nebula /usr/local/bin/nebula /etc/systemd/system/nebula.service', 'sudo systemctl daemon-reload'];
const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ConfirmProvider><MemoryRouter initialEntries={['/backends/b1']}><Routes>
      <Route path="/backends/:id" element={<BackendDetail />} />
      <Route path="/backends" element={<div>backend-list</div>} />
      <Route path="/services/:id" element={<div>service-page</div>} />
    </Routes></MemoryRouter></ConfirmProvider>
  </QueryClientProvider>,
);
/** Lot A: the danger zone is at the bottom of the page, whatever the tab — nothing to open. */
const openAdvanced = async () => { await screen.findByTestId('backend-location'); expect(screen.queryByRole('tab', { name: /Advanced/ })).toBeNull(); };
beforeEach(async () => { vi.clearAllMocks(); await i18n.changeLanguage('en'); state.vpn = true; });

describe('BackendDetail — one delete, in the bottom danger zone', () => {
  it('remote backend with services attached: delete BLOCKED, the services listed by name, each opening its page', async () => {
    state.backend = { ...remote, services: attached };
    renderPage(); await openAdvanced();
    expect(screen.getByRole('button', { name: /Delete backend/ })).toBeDisabled();
    const blocked = screen.getByTestId('delete-blocked');
    expect(blocked).toHaveTextContent('Still used by these 2 services — detach them first:');
    expect(blocked).toHaveTextContent('files (:8080)'); expect(blocked).toHaveTextContent('wiki (:9000)');
    expect(screen.queryByText(/VPN tab/)).toBeNull();
    await userEvent.click(within(blocked).getByRole('button', { name: /files/ }));
    expect(await screen.findByText('service-page')).toBeInTheDocument();
  });
  it('local backend with a service attached: the same block (list by name replaces the old counter)', async () => {
    state.backend = { ...base, host: '10.0.20.5', meshNodeId: null, services: [attached[0]] };
    renderPage(); await openAdvanced();
    expect(screen.getByRole('button', { name: /Delete backend/ })).toBeDisabled();
    expect(screen.getByTestId('delete-blocked')).toHaveTextContent('Still used by this service — detach it first:');
    expect(screen.getByTestId('delete-blocked')).toHaveTextContent('files (:8080)');
  });
  it('remote backend, no service: same button + confirmation; the uninstall commands appear only AFTER the delete succeeded', async () => {
    state.backend = remote;
    let resolve!: (v: unknown) => void;
    del.mockReturnValue(new Promise((r) => { resolve = r; }));
    renderPage(); await openAdvanced();
    await userEvent.click(screen.getByRole('button', { name: /Delete backend/ }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(del).toHaveBeenCalledWith('b1'));
    expect(screen.queryByTestId('commands-dialog')).toBeNull(); // not before the delete answered
    resolve({ data: { message: 'Remote backend deleted', uninstallCommands: UNINSTALL } });
    const dialog = await screen.findByTestId('commands-dialog');
    expect(dialog).toHaveTextContent('To do on the machine');
    expect(screen.getByTestId('commands-dialog-commands').textContent).toBe(UNINSTALL.join('\n'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(await screen.findByText('backend-list')).toBeInTheDocument();
  });
  it('a refused delete (services attached server-side) never shows the commands', async () => {
    state.backend = remote;
    del.mockRejectedValue({ response: { status: 409, data: { error: 'Still used', code: 'HAS_SERVICES' } } });
    renderPage(); await openAdvanced();
    await userEvent.click(screen.getByRole('button', { name: /Delete backend/ }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(del).toHaveBeenCalled());
    expect(screen.queryByTestId('commands-dialog')).toBeNull();
    expect(screen.queryByText('backend-list')).toBeNull();
  });
  it('local backend, no service: deleted, no machine commands, back to the list', async () => {
    state.backend = { ...base, host: '10.0.20.5', meshNodeId: null };
    del.mockResolvedValue({ data: { message: 'Backend deleted' } });
    renderPage(); await openAdvanced();
    await userEvent.click(screen.getByRole('button', { name: /Delete backend/ }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('backend-list')).toBeInTheDocument();
    expect(screen.queryByTestId('commands-dialog')).toBeNull();
  });
  it('VPN tab: only for a remote backend (module on)', async () => {
    state.backend = remote; renderPage();
    await userEvent.click(await screen.findByRole('tab', { name: 'VPN' }));
    expect(await screen.findByText('vpn-panel b1')).toBeInTheDocument();
  });
  it('local backend: no VPN tab (unchanged)', async () => {
    state.backend = { ...base, host: '10.0.20.5', meshNodeId: null };
    renderPage();
    await screen.findByTestId('backend-location');
    expect(screen.queryByRole('tab', { name: 'VPN' })).toBeNull();
  });
});
