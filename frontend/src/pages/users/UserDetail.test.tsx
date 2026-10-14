// SPDX-License-Identifier: AGPL-3.0-or-later
/** Layout contract of the user detail page on DetailLayout in its atypical form: avatar icon node, no tabs, max-w-3xl, own cards. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ConfirmProvider } from '../../components/ConfirmModal';
import UserDetail from './UserDetail';

const state = vi.hoisted(() => ({
  user: {} as Record<string, unknown>,
  updateUser: vi.fn(async () => ({ data: {} })),
}));
vi.mock('../../services/api', () => ({
  usersApi: {
    get: async () => state.user, // usersApi.get resolves the user itself (no axios envelope)
    update: state.updateUser, delete: vi.fn(async () => ({ data: {} })),
    approve: vi.fn(async () => ({ data: {} })), reject: vi.fn(async () => ({ data: {} })),
  },
  authApi: { providers: async () => ({ keycloak: true, local: true }) },
}));
vi.mock('../../stores/authStore', () => ({ useAuthStore: () => ({ user: { email: 'me@example.fr' } }) }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }),
  initReactI18next: { type: '3rdParty', init: () => {} },
  Trans: ({ children }: { children?: React.ReactNode }) => children,
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, delegation: false }) })); // delegation off: historical role list

const base = { id: 'u1', name: 'Nicolas', email: 'nicolas@example.fr', role: 'OPERATOR', status: 'ACTIVE', useKeycloakRole: false, loginCount: 3, lastLoginAt: null, notes: '' };
const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ConfirmProvider><MemoryRouter initialEntries={['/users/u1']}>
      <Routes><Route path="/users/:id" element={<UserDetail />} /><Route path="/users" element={<div data-testid="list" />} /></Routes>
    </MemoryRouter></ConfirmProvider>
  </QueryClientProvider>
);

describe('UserDetail layout contract', () => {
  beforeEach(() => { state.user = { ...base }; state.updateUser.mockClear(); });

  it('narrow container, avatar node instead of the icon square, email subtitle, role/status badges, no tablist, own cards, back "Back"', async () => {
    const { container } = renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Nicolas' })).toBeInTheDocument();
    expect(container.firstElementChild!.className).toBe('p-4 sm:p-8 max-w-3xl mx-auto');
    expect(screen.getByTestId('user-avatar')).toHaveClass('rounded-full');
    expect(screen.getByTestId('user-avatar')).toHaveTextContent('N');
    expect(container.querySelector('.p-3.rounded-xl')).toBeNull();
    // The email is also a field of the read view: check the header subtitle (a <p>).
    expect(screen.getAllByText(/nicolas@example\.fr/).some(e => e.tagName === 'P')).toBe(true);
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(container.querySelectorAll('.rounded-full.text-xs.font-medium')).toHaveLength(2); // role + status badges
    expect(container.querySelector('.bg-surface-secondary.rounded-xl.border.border-border.p-8')).not.toBeNull(); // info card, page-owned
    expect(container.querySelector('.border-danger-border')).not.toBeNull(); // danger zone (not self)
    expect(screen.getByRole('button', { name: /common:back/ }).textContent!.trim()).toBe('common:back');
  });

  it('pending user shows the approval banner below the header; self has no danger zone; edit → save still PUTs', async () => {
    state.user = { ...base, status: 'PENDING', email: 'me@example.fr' };
    const { container } = renderPage();
    await screen.findByRole('heading', { level: 1, name: 'Nicolas' });
    expect(screen.getByText('users:detail.pendingTitle')).toBeInTheDocument();
    expect(screen.getByText(/users:detail\.you/)).toBeInTheDocument();
    expect(container.querySelector('.border-danger-border')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'common:edit' }));
    await userEvent.click(screen.getByRole('button', { name: 'common:save' }));
    await waitFor(() => expect(state.updateUser).toHaveBeenCalled());
  });
});
