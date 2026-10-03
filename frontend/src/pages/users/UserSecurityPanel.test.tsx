// SPDX-License-Identifier: AGPL-3.0-or-later
/** Admin security panel: reset shows the temporary password once, unlock only when locked, no reset on oneself or a Keycloak-only account. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import UserSecurityPanel from './UserSecurityPanel';
import type { User } from '../../types/models';

const api = vi.hoisted(() => ({ resetPassword: vi.fn(), unlock: vi.fn() }));
const providers = vi.hoisted(() => ({ value: { keycloak: true, local: true } }));
vi.mock('../../services/api', () => ({ usersApi: api, authApi: { providers: async () => providers.value } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const base: User = { id: 'bob', email: 'bob@example.test', name: 'Bob', role: 'VIEWER', status: 'ACTIVE', keycloakRoles: [], useKeycloakRole: false, loginCount: 3, createdAt: '', updatedAt: '', hasLocalPassword: true };
const renderPanel = (user: Partial<User>, isSelf = false) =>
  render(<QueryClientProvider client={new QueryClient()}><UserSecurityPanel user={{ ...base, ...user }} isSelf={isSelf} /></QueryClientProvider>);
beforeEach(() => { vi.clearAllMocks(); providers.value = { keycloak: true, local: true }; });

describe('UserSecurityPanel', () => {
  it('local, not locked → reset available, no unlock button', async () => {
    renderPanel({});
    expect(await screen.findByText('users:security.resetPassword')).toBeInTheDocument();
    expect(screen.queryByText('users:security.unlock')).not.toBeInTheDocument();
    expect(screen.getByTestId('auth-provider')).toHaveTextContent('users:security.provider.local');
  });
  it('locked account → unlock button calls the API', async () => {
    api.unlock.mockResolvedValue({ success: true });
    renderPanel({ lockedUntil: new Date(Date.now() + 600_000).toISOString(), failedLoginCount: 5 });
    await userEvent.click(await screen.findByText('users:security.unlock'));
    await waitFor(() => expect(api.unlock).toHaveBeenCalledWith('bob'));
    expect(screen.getByText('5')).toBeInTheDocument();
  });
  it('reset → confirm form → temporary password displayed once with a copy button; a chosen password is sent instead when typed', async () => {
    api.resetPassword.mockResolvedValueOnce({ success: true, temporaryPassword: 'tmp-ABC123xyz_-456789' });
    renderPanel({});
    await userEvent.click(await screen.findByText('users:security.resetPassword'));
    await userEvent.click(screen.getByText('users:security.confirmReset'));
    expect(await screen.findByTestId('temporary-password')).toHaveTextContent('tmp-ABC123xyz_-456789');
    expect(api.resetPassword).toHaveBeenCalledWith('bob', undefined);
    await userEvent.click(screen.getByText('users:security.done'));
    expect(screen.queryByTestId('temporary-password')).not.toBeInTheDocument();

    api.resetPassword.mockResolvedValueOnce({ success: true });
    await userEvent.click(screen.getByText('users:security.resetPassword'));
    await userEvent.type(screen.getByLabelText('users:security.customPassword'), 'chosen-by-admin-xyz');
    await userEvent.click(screen.getByText('users:security.confirmReset'));
    await waitFor(() => expect(api.resetPassword).toHaveBeenLastCalledWith('bob', 'chosen-by-admin-xyz'));
    expect(screen.queryByTestId('temporary-password')).not.toBeInTheDocument();
  });
  it('no reset button for oneself or for a Keycloak-only account', () => {
    renderPanel({}, true);
    expect(screen.queryByText('users:security.resetPassword')).not.toBeInTheDocument();
    renderPanel({ hasLocalPassword: false, authProvider: 'sso' });
    expect(screen.queryByText('users:security.resetPassword')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('auth-provider').slice(-1)[0]).toHaveTextContent('users:security.provider.sso');
  });

  it('shows the derived provider and BOTH roles only when the SSO role differs from the stored one', () => {
    const a = renderPanel({ authProvider: 'linked', role: 'VIEWER', ssoRole: 'ADMIN' });
    expect(screen.getByTestId('auth-provider')).toHaveTextContent('users:security.provider.linked');
    expect(screen.getByTestId('roles-differ')).toHaveTextContent('users:security.rolesDiffer');
    a.unmount();
    renderPanel({ authProvider: 'linked', role: 'ADMIN', ssoRole: 'ADMIN' });
    expect(screen.queryByTestId('roles-differ')).not.toBeInTheDocument();
  });

  it('local auth OFF: no reset nor unlock, a note explains why', async () => {
    providers.value = { keycloak: true, local: false };
    renderPanel({ lockedUntil: new Date(Date.now() + 600_000).toISOString(), failedLoginCount: 5 });
    expect(await screen.findByTestId('local-off-note')).toHaveTextContent('users:access.localOffNote');
    expect(screen.queryByText('users:security.resetPassword')).not.toBeInTheDocument();
    expect(screen.queryByText('users:security.unlock')).not.toBeInTheDocument();
  });

  it('SSO-only account → "Set a password" (initial), explained, temporary password shown once; never for oneself, hidden when local auth is off', async () => {
    api.resetPassword.mockResolvedValueOnce({ success: true, temporaryPassword: 'tmp-INITIALxyz_-45678' });
    const a = renderPanel({ hasLocalPassword: false, authProvider: 'sso' });
    await userEvent.click(await screen.findByText('users:security.setPassword'));
    expect(screen.getByText('users:security.setHint')).toBeInTheDocument();
    await userEvent.click(screen.getByText('users:security.confirmSet'));
    expect(await screen.findByTestId('temporary-password')).toHaveTextContent('tmp-INITIALxyz_-45678');
    expect(api.resetPassword).toHaveBeenCalledWith('bob', undefined);
    a.unmount();
    const b = renderPanel({ hasLocalPassword: false, authProvider: 'sso' }, true);
    await screen.findByTestId('auth-provider');
    expect(screen.queryByText('users:security.setPassword')).not.toBeInTheDocument();
    b.unmount();
    providers.value = { keycloak: true, local: false };
    renderPanel({ hasLocalPassword: false, authProvider: 'sso' });
    expect(await screen.findByTestId('local-off-note')).toBeInTheDocument();
    expect(screen.queryByText('users:security.setPassword')).not.toBeInTheDocument();
  });
  it('pending SSO (never signed in) and none → no password action at all', async () => {
    renderPanel({ hasLocalPassword: false, authProvider: 'pending_sso' });
    await screen.findByTestId('auth-provider');
    expect(screen.queryByText('users:security.setPassword')).not.toBeInTheDocument();
    expect(screen.queryByText('users:security.resetPassword')).not.toBeInTheDocument();
  });
});
