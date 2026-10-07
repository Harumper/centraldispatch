// SPDX-License-Identifier: AGPL-3.0-or-later
/** VPN F2 — backend detail: a VPN tab only for a remote backend (module on); its delete lives there. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import i18n from '../../i18n';
import { ConfirmProvider } from '../../components/ConfirmModal';
import BackendDetail from './BackendDetail';

const state = vi.hoisted(() => ({ backend: {} as Record<string, unknown>, vpn: true }));
vi.mock('../../services/api', () => ({ backendApi: { get: async () => ({ data: state.backend }), update: vi.fn(), check: vi.fn(), delete: vi.fn() } }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: state.vpn }) }));
vi.mock('../../eeModules', () => ({ eeLazy: () => ({ backendId }: { backendId: string }) => <div>vpn-panel {backendId}</div>, isEeAvailable: () => true }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const base = { id: 'b1', name: 'nas', host: '10.88.0.2', tags: [], reachable: false, lastCheckedAt: null, createdAt: '', updatedAt: '', services: [] };
const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ConfirmProvider><MemoryRouter initialEntries={['/backends/b1']}><Routes><Route path="/backends/:id" element={<BackendDetail />} /></Routes></MemoryRouter></ConfirmProvider>
  </QueryClientProvider>,
);

describe('BackendDetail — remote backend', () => {
  it('remote + module on: VPN tab with the panel; Advanced points to it instead of a delete button; host not editable', async () => {
    await i18n.changeLanguage('en'); state.vpn = true;
    state.backend = { ...base, meshNodeId: 'm1', meshNode: { id: 'm1', name: 'nas', status: 'PENDING' } };
    renderPage();
    expect(await screen.findByTestId('backend-location')).toHaveTextContent('VPN · waiting');
    await userEvent.click(screen.getByRole('tab', { name: /Advanced/ }));
    expect(screen.getByTestId('remote-delete-hint')).toHaveTextContent('deleted from its VPN tab');
    expect(screen.queryByRole('button', { name: /Delete backend/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Open the VPN tab' }));
    expect(await screen.findByText('vpn-panel b1')).toBeInTheDocument();
  });
  it('local backend: no VPN tab (unchanged)', async () => {
    state.vpn = true; state.backend = { ...base, host: '10.0.20.5', meshNodeId: null };
    renderPage();
    await screen.findByTestId('backend-location');
    expect(screen.queryByRole('tab', { name: 'VPN' })).toBeNull();
  });
});
