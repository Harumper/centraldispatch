// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Delegation — the perimeter section appears only for an ADMIN viewer, with the module on, on a
 * CLIENT (its delegated containers) or a VIEWER / OPERATOR account (its perimeter) — never on an ADMIN account.
 */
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
// one stand-in per ee export: the perimeter section and (P1 v2-c) an operator's backend grants
vi.mock('../../eeModules', () => ({
  eeLazy: (_module: string, name: string) => ({ userId, role }: { userId: string; role?: string }) =>
    <div data-testid={name === 'ScopeSection' ? 'scope-section' : `ee-${name}`}>{userId}:{role}</div>,
  isEeAvailable: () => true,
}));
const { default: UserDetail } = await import('./UserDetail');

const client = { id: 'c1', name: 'Client', email: 'client@example.fr', role: 'CLIENT', status: 'ACTIVE', useKeycloakRole: false, loginCount: 0, lastLoginAt: null, notes: '' };
const renderPage = async () => {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ConfirmProvider><MemoryRouter initialEntries={['/users/c1']}>
    <Routes><Route path="/users/:id" element={<UserDetail />} /></Routes></MemoryRouter></ConfirmProvider></QueryClientProvider>);
  await screen.findByTestId('user-avatar');
};
beforeEach(() => { state.user = client; state.me = { email: 'admin@example.fr', role: 'ADMIN' }; state.delegation = true; });

describe('perimeter section', () => {
  it.each(['CLIENT', 'VIEWER', 'OPERATOR'])('ADMIN + module on + %s account → shown, with that role', async (role) => {
    state.user = { ...client, role };
    await renderPage();
    expect(await screen.findByTestId('scope-section')).toHaveTextContent(`c1:${role}`);
  });
  it('P1 v2-c: an OPERATOR account also gets its backend grants; a VIEWER / CLIENT does not', async () => {
    state.user = { ...client, role: 'OPERATOR' };
    await renderPage();
    expect(await screen.findByTestId('ee-BackendGrantsSection')).toHaveTextContent('c1');
  });
  it.each(['CLIENT', 'VIEWER'])('%s account → no backend grants section', async (role) => {
    state.user = { ...client, role };
    await renderPage();
    await screen.findByTestId('scope-section');
    expect(screen.queryByTestId('ee-BackendGrantsSection')).toBeNull();
  });
  it('module off → hidden', async () => {
    state.delegation = false;
    await renderPage();
    expect(screen.queryByTestId('scope-section')).toBeNull();
  });
  it('an ADMIN account → hidden (full access by definition)', async () => {
    state.user = { ...client, role: 'ADMIN' };
    await renderPage();
    expect(screen.queryByTestId('scope-section')).toBeNull();
  });
  it('viewer is not an ADMIN → hidden', async () => {
    state.me = { email: 'op@example.fr', role: 'OPERATOR' };
    await renderPage();
    expect(screen.queryByTestId('scope-section')).toBeNull();
  });
});
