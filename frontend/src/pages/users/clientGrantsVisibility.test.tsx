// SPDX-License-Identifier: AGPL-3.0-or-later
/** Delegation D5 — the « delegated containers » section appears only for an ADMIN, with the module on, on a CLIENT account. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ConfirmProvider } from '../../components/ConfirmModal';

const state = vi.hoisted(() => ({ user: {} as Record<string, unknown>, me: { email: 'admin@example.fr', role: 'ADMIN' }, delegation: true }));
vi.mock('../../services/api', () => ({
  usersApi: { get: async () => state.user, update: vi.fn(), delete: vi.fn(), approve: vi.fn(), reject: vi.fn() },
  authApi: { providers: async () => ({ keycloak: false, local: true }) },
}));
vi.mock('../../stores/authStore', () => ({ useAuthStore: () => ({ user: state.me }) }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }),
  initReactI18next: { type: '3rdParty', init: () => {} },
  Trans: ({ children }: { children?: React.ReactNode }) => children,
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, delegation: state.delegation }) }));
vi.mock('../../eeModules', () => ({ eeLazy: () => ({ userId }: { userId: string }) => <div data-testid="client-grants">{userId}</div>, isEeAvailable: () => true }));
const { default: UserDetail } = await import('./UserDetail');

const client = { id: 'c1', name: 'Client', email: 'client@example.fr', role: 'CLIENT', status: 'ACTIVE', useKeycloakRole: false, loginCount: 0, lastLoginAt: null, notes: '' };
const renderPage = async () => {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ConfirmProvider><MemoryRouter initialEntries={['/users/c1']}>
    <Routes><Route path="/users/:id" element={<UserDetail />} /></Routes></MemoryRouter></ConfirmProvider></QueryClientProvider>);
  await screen.findByTestId('user-avatar');
};
beforeEach(() => { state.user = client; state.me = { email: 'admin@example.fr', role: 'ADMIN' }; state.delegation = true; });

describe('delegated containers section', () => {
  it('ADMIN + module on + CLIENT account → shown', async () => {
    await renderPage();
    expect(await screen.findByTestId('client-grants')).toHaveTextContent('c1');
  });
  it('module off → hidden', async () => {
    state.delegation = false;
    await renderPage();
    expect(screen.queryByTestId('client-grants')).toBeNull();
  });
  it('not a CLIENT account → hidden', async () => {
    state.user = { ...client, role: 'OPERATOR' };
    await renderPage();
    expect(screen.queryByTestId('client-grants')).toBeNull();
  });
  it('viewer is not an ADMIN → hidden', async () => {
    state.me = { email: 'op@example.fr', role: 'OPERATOR' };
    await renderPage();
    expect(screen.queryByTestId('client-grants')).toBeNull();
  });
});
