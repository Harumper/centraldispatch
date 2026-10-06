// SPDX-License-Identifier: AGPL-3.0-or-later
/** Delegation D0 — the CLIENT role in the users UI: a badge (no crash), offered only when the module is on and for a local account. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ROLE_BADGES } from './userBadges';

const features = vi.hoisted(() => ({ delegation: false }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, delegation: features.delegation }) }));
vi.mock('../../services/api', () => ({ usersApi: { create: vi.fn() }, authApi: { providers: async () => ({ local: true, keycloak: true }) } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
const { default: UserNew } = await import('./UserNew');

const renderNew = () => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><UserNew /></MemoryRouter></QueryClientProvider>);
const roleOptions = () => Array.from((screen.getByLabelText('users:role') as HTMLSelectElement).options).map((o) => o.value);

describe('CLIENT role in the users UI', () => {
  beforeEach(() => sessionStorage.clear()); // UserNew persists its draft
  it('has its own badge (a CLIENT in the list never crashes the table)', () => {
    expect(ROLE_BADGES.CLIENT).toMatchObject({ label: 'users:badges.client' });
  });
  it('module off → never offered', async () => {
    features.delegation = false;
    renderNew();
    await screen.findByLabelText('users:role');
    expect(roleOptions()).not.toContain('CLIENT');
  });
  it('module on → offered for a LOCAL account only, not for an SSO pre-approval', async () => {
    features.delegation = true;
    renderNew();
    await screen.findByLabelText('users:role');
    await waitFor(() => expect(roleOptions()).toContain('CLIENT')); // local becomes the default once providers load
    await userEvent.click(screen.getAllByRole('radio').find((r) => (r as HTMLInputElement).value === 'sso')!);
    expect(roleOptions()).not.toContain('CLIENT');
  });
  it('switching a CLIENT draft to SSO falls back to VIEWER (never submits a CLIENT SSO account)', async () => {
    features.delegation = true;
    renderNew();
    await waitFor(() => expect(roleOptions()).toContain('CLIENT'));
    await userEvent.selectOptions(screen.getByLabelText('users:role'), 'CLIENT');
    await userEvent.click(screen.getAllByRole('radio').find((r) => (r as HTMLInputElement).value === 'sso')!);
    expect((screen.getByLabelText('users:role') as HTMLSelectElement).value).toBe('VIEWER');
  });
});
