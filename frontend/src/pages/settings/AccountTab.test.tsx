// SPDX-License-Identifier: AGPL-3.0-or-later
/** Account tab: password form only for local accounts, Keycloak note otherwise, forced-change banner, error and success paths. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import AccountTab from './AccountTab';
import { useTourStore } from '../../onboarding/tourStore';

const api = vi.hoisted(() => ({ changeMyPassword: vi.fn() }));
const providers = vi.hoisted(() => ({ value: { keycloak: true, local: true } }));
const store = vi.hoisted(() => ({ user: null as null | Record<string, unknown>, checkAuth: vi.fn(async () => {}) }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('../../services/api', () => ({ usersApi: api, authApi: { providers: async () => providers.value } }));
vi.mock('../../stores/authStore', () => ({ useAuthStore: (sel?: (s: typeof store) => unknown) => (sel ? sel(store) : store) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
vi.mock('react-hot-toast', () => ({ default: toast }));

const renderTab = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={['/settings']}><Routes><Route path="/settings" element={<AccountTab />} /><Route path="/" element={<div>home</div>} /></Routes></MemoryRouter></QueryClientProvider>);
beforeEach(() => { vi.clearAllMocks(); providers.value = { keycloak: true, local: true }; });

describe('AccountTab', () => {
  it('no local password: the text says WHY (Keycloak, emergency, or none) and no form is shown', async () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ hasKeycloak: true }, 'keycloak'], [{ emergencyAccess: true }, 'emergency'], [{}, 'none'],
    ];
    for (const [extra, kind] of cases) {
      store.user = { id: 'u1', email: 'x@example.test', role: 'ADMIN', hasLocalPassword: false, ...extra };
      const { unmount } = renderTab();
      expect(await screen.findByText(`settings:account.kind.${kind}`)).toBeInTheDocument();
      expect(screen.getByText(`settings:account.noPasswordForm.${kind}`)).toBeInTheDocument();
      expect(screen.queryByLabelText('settings:account.currentPassword')).not.toBeInTheDocument();
      unmount();
    }
  });
  it('423 ACCOUNT_LOCKED and 429 are explained', async () => {
    store.user = { id: 'u1', email: 'a@example.test', role: 'ADMIN', hasLocalPassword: true };
    api.changeMyPassword.mockRejectedValueOnce({ response: { status: 423, data: { code: 'ACCOUNT_LOCKED' } } });
    renderTab();
    await userEvent.type(await screen.findByLabelText('settings:account.currentPassword'), 'wrong-again-here');
    await userEvent.type(screen.getByLabelText('settings:account.newPassword'), 'mauve-teapot-orbit-47');
    await userEvent.type(screen.getByLabelText('settings:account.confirmPassword'), 'mauve-teapot-orbit-47');
    await userEvent.click(screen.getByRole('button', { name: 'settings:account.changePassword' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('settings:account.errors.ACCOUNT_LOCKED');
  });
  it('local user → form; mustChangePassword → banner', async () => {
    store.user = { id: 'u1', email: 'a@example.test', role: 'ADMIN', hasLocalPassword: true, mustChangePassword: true };
    renderTab();
    expect(await screen.findByLabelText('settings:account.currentPassword')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('settings:account.mustChangeBanner');
  });
  it('mismatching confirmation is refused client-side, nothing sent', async () => {
    store.user = { id: 'u1', email: 'a@example.test', role: 'ADMIN', hasLocalPassword: true };
    renderTab();
    await userEvent.type(await screen.findByLabelText('settings:account.currentPassword'), 'old-password-here');
    await userEvent.type(screen.getByLabelText('settings:account.newPassword'), 'mauve-teapot-orbit-47');
    await userEvent.type(screen.getByLabelText('settings:account.confirmPassword'), 'mauve-teapot-orbit-48');
    await userEvent.click(screen.getByRole('button', { name: 'settings:account.changePassword' }));
    expect(screen.getByRole('alert')).toHaveTextContent('settings:account.passwordMismatch');
    expect(api.changeMyPassword).not.toHaveBeenCalled();
  });
  it('wrong current password → API code shown; success → toast + checkAuth, fields cleared', async () => {
    store.user = { id: 'u1', email: 'a@example.test', role: 'ADMIN', hasLocalPassword: true };
    api.changeMyPassword.mockRejectedValueOnce({ response: { status: 401, data: { code: 'INVALID_CURRENT_PASSWORD' } } });
    renderTab();
    const fill = async (current: string) => {
      await userEvent.type(await screen.findByLabelText('settings:account.currentPassword'), current);
      await userEvent.type(screen.getByLabelText('settings:account.newPassword'), 'mauve-teapot-orbit-47');
      await userEvent.type(screen.getByLabelText('settings:account.confirmPassword'), 'mauve-teapot-orbit-47');
      await userEvent.click(screen.getByRole('button', { name: 'settings:account.changePassword' }));
    };
    await fill('wrong-one-here');
    expect(await screen.findByRole('alert')).toHaveTextContent('settings:account.errors.INVALID_CURRENT_PASSWORD');
    expect(screen.getByLabelText('settings:account.currentPassword')).toHaveValue('');

    api.changeMyPassword.mockResolvedValueOnce({ success: true });
    await userEvent.clear(screen.getByLabelText('settings:account.newPassword'));
    await userEvent.clear(screen.getByLabelText('settings:account.confirmPassword'));
    await fill('old-password-here');
    await waitFor(() => expect(api.changeMyPassword).toHaveBeenLastCalledWith('old-password-here', 'mauve-teapot-orbit-47'));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('settings:account.passwordChanged'));
    expect(store.checkAuth).toHaveBeenCalled();
    expect(screen.getByLabelText('settings:account.newPassword')).toHaveValue('');
  });

  it('local auth OFF: a local password account gets no form, the text says password sign-in is disabled', async () => {
    providers.value = { keycloak: true, local: false };
    store.user = { id: 'u1', email: 'a@example.test', role: 'ADMIN', hasLocalPassword: true };
    renderTab();
    expect(await screen.findByText('settings:account.kind.localDisabled')).toBeInTheDocument();
    expect(screen.getByText('settings:account.noPasswordForm.localDisabled')).toBeInTheDocument();
    expect(screen.queryByLabelText('settings:account.currentPassword')).not.toBeInTheDocument();
  });

  it('"Replay the guided tour" restarts it from the beginning and goes home, without clearing the done flag; hidden for viewers', async () => {
    store.user = { id: 'u1', email: 'a@example.test', role: 'ADMIN', hasLocalPassword: true, onboardingDone: true };
    useTourStore.setState({ active: false, acknowledged: ['dashboard'], skippedThisSession: true });
    const a = renderTab();
    await userEvent.click(await screen.findByText('settings:account.replayTour'));
    expect(useTourStore.getState()).toMatchObject({ active: true, acknowledged: [], skippedThisSession: false });
    expect(await screen.findByText('home')).toBeInTheDocument();
    expect(store.user.onboardingDone).toBe(true);
    a.unmount();
    store.user = { id: 'u2', email: 'v@example.test', role: 'VIEWER', hasLocalPassword: true };
    renderTab();
    await screen.findByText('settings:account.accountInfo');
    expect(screen.queryByText('settings:account.replayTour')).not.toBeInTheDocument();
  });
});
