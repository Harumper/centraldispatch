// SPDX-License-Identifier: AGPL-3.0-or-later
/** V-clarté — in Keycloak mode the "New user" form says it PRE-APPROVES (banner + button label); dev mode unchanged; PENDING not offered. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import UserNew from './UserNew';

const api = vi.hoisted(() => ({ auth: 'keycloak', create: vi.fn(async (d: Record<string, unknown>) => ({ id: 'u1', ...d })) }));
vi.mock('../../services/api', () => ({
  usersApi: { create: api.create },
  systemApi: { getHealth: async () => ({ data: { status: 'ok', auth: api.auth } }) },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><UserNew /></MemoryRouter></QueryClientProvider>
);

describe('UserNew and the auth mode', () => {
  beforeEach(() => { api.create.mockClear(); sessionStorage.clear(); });

  it('keycloak mode: pre-approval banner, button "Pre-approve", no PENDING status; submit defaults useKeycloakRole=true', async () => {
    api.auth = 'keycloak';
    renderPage();
    expect(await screen.findByRole('note')).toHaveTextContent('users:form.keycloakModeTitle');
    expect(screen.getByRole('button', { name: 'users:form.preapproveUser' })).toBeInTheDocument();
    const status = screen.getByLabelText('users:status') as HTMLSelectElement;
    expect(Array.from(status.options).map(o => o.value)).toEqual(['ACTIVE', 'INACTIVE']);
    await userEvent.type(screen.getByLabelText(/users:email/), 'New@Ex.com');
    await userEvent.click(screen.getByRole('button', { name: 'users:form.preapproveUser' }));
    await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
    expect(api.create.mock.calls[0][0]).toMatchObject({ email: 'New@Ex.com', useKeycloakRole: true, status: 'ACTIVE' });
  });

  it('dev mode: no banner, button "Create User"', async () => {
    api.auth = 'dev-mode';
    renderPage();
    expect(await screen.findByRole('button', { name: 'users:form.createUser' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('note')).toBeNull());
  });
});
