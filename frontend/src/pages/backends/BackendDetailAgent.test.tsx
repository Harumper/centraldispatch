// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot T4′ — the backend page has NO « Certificate agent » tab any more (an agent enrolls from a domain's Termination
 * tab, lot T7). Its General tab carries a read-only note (the Pro `BackendAgentNote`) only for an admin, with the agent
 * module on and the Pro code present; nothing otherwise (pure core: nothing at all).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import i18n from '../../i18n';
import { ConfirmProvider } from '../../components/ConfirmModal';
import { useAuthStore } from '../../stores/authStore';
import BackendDetail from './BackendDetail';

const state = vi.hoisted(() => ({ agent: true, ee: true }));
const base = { id: 'b1', name: 'nas', host: '10.0.20.5', tags: [], reachable: true, lastCheckedAt: null, createdAt: '', updatedAt: '', services: [], meshNodeId: null };
vi.mock('../../services/api', () => ({ backendApi: { get: async () => ({ data: base }), update: vi.fn(), check: vi.fn(), delete: vi.fn() } }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, agent: state.agent }) }));
vi.mock('../../eeModules', () => ({
  eeLazy: (_m: string, name: string) => ({ backendId }: { backendId: string }) => <div data-testid={`ee-${name}`}>{backendId}</div>,
  isEeAvailable: () => state.ee,
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../components/Gate', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ConfirmProvider><MemoryRouter initialEntries={['/backends/b1']}><Routes>
      <Route path="/backends/:id" element={<BackendDetail />} />
    </Routes></MemoryRouter></ConfirmProvider>
  </QueryClientProvider>,
);
const asRole = (role: string) => useAuthStore.setState({ user: { id: 'u', email: 'a@b.c', role } } as never);
beforeEach(async () => { await i18n.changeLanguage('en'); state.agent = true; state.ee = true; asRole('ADMIN'); });

describe('BackendDetail — lot T4′: no agent tab, a read-only note', () => {
  it('admin + module + Pro code: the tabs carry no agent tab; the General tab shows the note for THIS backend', async () => {
    renderPage();
    await screen.findByRole('tab', { name: 'General' });
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['General', 'Usage', 'Health', 'Danger zone']);
    expect(screen.queryByRole('tab', { name: /agent/i })).toBeNull();
    expect(await screen.findByTestId('ee-BackendAgentNote')).toHaveTextContent('b1');
    expect(screen.queryByTestId('ee-AgentPanel')).toBeNull();
  });
  it('lot T6c — an operator: the note too (the server filters a scoped one\'s agents)', async () => {
    asRole('OPERATOR');
    renderPage();
    expect(await screen.findByTestId('ee-BackendAgentNote')).toHaveTextContent('b1');
  });
  it.each([
    ['a viewer', () => asRole('VIEWER')],
    ['the agent module off', () => { state.agent = false; }],
    ['no Pro code (pure core)', () => { state.ee = false; }],
  ])('%s: no note, no agent tab', async (_l, setup) => {
    setup();
    renderPage();
    await screen.findByRole('tab', { name: 'General' });
    expect(screen.queryByTestId('ee-BackendAgentNote')).toBeNull();
    expect(screen.queryByRole('tab', { name: /agent/i })).toBeNull();
  });
});
