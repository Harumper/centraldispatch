// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot A — the "New user" form offers only the sign-in methods enabled on the server
 * (GET /auth/providers): local account (temporary password shown ONCE) and/or SSO-only
 * pre-approval. PENDING is never offered.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import UserNew from './UserNew';

const api = vi.hoisted(() => ({
  providers: vi.fn(async () => ({ keycloak: true, local: true })),
  create: vi.fn(async (d: Record<string, unknown>) => ({ id: 'u1', email: String(d.email).toLowerCase() } as { id: string; email: string; temporaryPassword?: string })),
}));
vi.mock('../../services/api', () => ({ usersApi: { create: api.create }, authApi: { providers: api.providers } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, delegation: false }) })); // delegation off: historical role list

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={['/users/new']}><Routes>
      <Route path="/users/new" element={<UserNew />} />
      <Route path="/users" element={<div>users-list</div>} />
    </Routes></MemoryRouter>
  </QueryClientProvider>,
);
// the radio's accessible name also contains its hint: pick it by value
const radio = async (v: string) => { await screen.findAllByRole('radio'); return screen.getAllByRole('radio').find(r => (r as HTMLInputElement).value === v)!; };
const submit = async (label: string) => {
  await userEvent.type(screen.getByLabelText(/users:email/), 'New@Ex.com');
  await userEvent.click(screen.getByRole('button', { name: label }));
};

beforeEach(() => { vi.clearAllMocks(); sessionStorage.clear(); api.providers.mockResolvedValue({ keycloak: true, local: true }); });

describe('UserNew — providers', () => {
  it('both enabled → both options; local by default; PENDING never offered', async () => {
    renderPage();
    expect(await radio('local')).toBeChecked();
    expect(await radio('sso')).not.toBeChecked();
    const status = screen.getByLabelText('users:status') as HTMLSelectElement;
    expect(Array.from(status.options).map(o => o.value)).toEqual(['ACTIVE', 'INACTIVE']);
    expect(screen.queryByLabelText('users:form.useKeycloakRole')).not.toBeInTheDocument();
  });
  it('local → posts provider=local (no role-source field), then shows the temporary password ONCE and leaves on Done', async () => {
    api.create.mockResolvedValueOnce({ id: 'u1', email: 'new@ex.com', temporaryPassword: 'Tmp-abcdefghij_123456' });
    renderPage();
    await radio('local');
    await submit('users:form.createUser');
    await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
    expect(api.create.mock.calls[0][0]).toMatchObject({ provider: 'local', email: 'New@Ex.com', status: 'ACTIVE' });
    expect(api.create.mock.calls[0][0]).not.toHaveProperty('useKeycloakRole');
    expect(await screen.findByTestId('new-user-temporary-password')).toHaveTextContent('Tmp-abcdefghij_123456');
    expect(screen.queryByText('users-list')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'users:security.done' }));
    expect(await screen.findByText('users-list')).toBeInTheDocument();
  });
  it('sso → pre-approval banner and button, role-source toggle (default Keycloak), no password shown, back to the list', async () => {
    renderPage();
    await userEvent.click(await radio('sso'));
    expect(screen.getByRole('note')).toHaveTextContent('users:form.keycloakModeTitle');
    expect(screen.getByLabelText('users:form.useKeycloakRole')).toBeChecked();
    await submit('users:form.preapproveUser');
    await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
    expect(api.create.mock.calls[0][0]).toMatchObject({ provider: 'sso', useKeycloakRole: true });
    expect(await screen.findByText('users-list')).toBeInTheDocument();
  });
  it('only one provider enabled → no choice, that one is used', async () => {
    api.providers.mockResolvedValue({ keycloak: true, local: false });
    renderPage();
    expect(await screen.findByTestId('provider-fixed')).toHaveTextContent('users:form.provider.sso');
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    await submit('users:form.preapproveUser');
    await waitFor(() => expect(api.create.mock.calls[0][0]).toMatchObject({ provider: 'sso' }));
  });
  it('no provider enabled → explanation and the submit button is disabled', async () => {
    api.providers.mockResolvedValue({ keycloak: false, local: false });
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('users:form.provider.none');
    expect(screen.getByRole('button', { name: 'users:form.createUser' })).toBeDisabled();
  });
});
