// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot C — lockout banner (who cannot sign in now) and transition warnings (what turning a method off would cut). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import UserAccessAlerts from './UserAccessAlerts';
import UserListItem from './UserListItem';
import type { User } from '../../types/models';

const providers = vi.hoisted(() => ({ value: { keycloak: true, local: true } }));
vi.mock('../../services/api', () => ({ authApi: { providers: async () => providers.value } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, p?: Record<string, number>) => (p ? `${k}|${p.count}|${p.admins}` : k) }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const u = (id: string, authProvider: User['authProvider'], extra: Partial<User> = {}): User => ({ id, email: `${id}@x.test`, role: 'VIEWER', status: 'ACTIVE', keycloakRoles: [], useKeycloakRole: false, loginCount: 0, createdAt: '', updatedAt: '', authProvider, hasAccess: true, ...extra });
const renderAlerts = (users: User[]) => render(<QueryClientProvider client={new QueryClient()}><UserAccessAlerts users={users} /></QueryClientProvider>);
beforeEach(() => { providers.value = { keycloak: true, local: true }; });

describe('UserAccessAlerts', () => {
  it('lockout banner counts active locked-out accounts and admins among them (emergency and inactive ignored)', async () => {
    renderAlerts([u('a', 'sso', { hasAccess: false, role: 'ADMIN' }), u('b', 'local', { hasAccess: false }), u('c', 'local'), u('d', 'none', { hasAccess: false, status: 'INACTIVE' }), u('e', 'emergency', { hasAccess: true })]);
    expect(await screen.findByTestId('lockout-banner')).toHaveTextContent('users:access.lockedOut|2|1');
  });
  it('no locked-out account → no banner', async () => {
    renderAlerts([u('a', 'local')]);
    await screen.findByTestId('transition-warnings');
    expect(screen.queryByTestId('lockout-banner')).not.toBeInTheDocument();
  });
  it('transition warnings: what turning each ENABLED method off would cut', async () => {
    renderAlerts([u('a', 'sso', { role: 'ADMIN' }), u('b', 'pending_sso'), u('c', 'local'), u('d', 'linked', { role: 'ADMIN' })]);
    const box = await screen.findByTestId('transition-warnings');
    expect(box).toHaveTextContent('users:access.ifKeycloakOff|2|1');
    expect(box).toHaveTextContent('users:access.ifLocalOff|1|0');
    expect(box).toHaveTextContent('users:access.restartNote');
  });
  it('a method already off gets no "turning it off" line', async () => {
    providers.value = { keycloak: false, local: true };
    renderAlerts([u('a', 'sso', { hasAccess: false }), u('c', 'local')]);
    const box = await screen.findByTestId('transition-warnings');
    expect(box).not.toHaveTextContent('ifKeycloakOff');
    expect(box).toHaveTextContent('users:access.ifLocalOff|1|0');
  });
});

describe('no-access badge', () => {
  it('shown only when hasAccess is false', () => {
    const a = render(<MemoryRouter><UserListItem user={u('x', 'sso', { hasAccess: false })} /></MemoryRouter>);
    expect(screen.getByText('users:access.none')).toBeInTheDocument();
    a.unmount();
    render(<MemoryRouter><UserListItem user={u('y', 'sso')} /></MemoryRouter>);
    expect(screen.queryByText('users:access.none')).not.toBeInTheDocument();
  });
});
