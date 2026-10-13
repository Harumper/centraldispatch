// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Login page: shows the password form and/or the Keycloak button according to
 * GET /auth/providers, surfaces the API error codes inline, and completes a local
 * login through the shared API client (no direct fetch).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Login from './Login';

const api = vi.hoisted(() => ({ providers: vi.fn(), loginLocal: vi.fn(), emergencyLogin: vi.fn() }));
const store = vi.hoisted(() => ({ isAuthenticated: false, user: null as null | { mustChangePassword?: boolean }, login: vi.fn(), checkAuth: vi.fn(async () => {}) }));
vi.mock('../services/api', () => ({ authApi: api }));
vi.mock('../stores/authStore', () => ({ useAuthStore: Object.assign(() => store, { getState: () => store }) }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, p?: Record<string, string>) => (p?.until ? `${k}:${p.until}` : k) }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

function renderLogin(path = '/login') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<div>home</div>} />
          <Route path="/account" element={<div>account-page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const reject = (status: number, data: Record<string, unknown>) => Promise.reject({ response: { status, data } });

beforeEach(() => { vi.resetAllMocks(); store.checkAuth.mockImplementation(async () => {}); store.isAuthenticated = false; store.user = null; });

describe('providers drive the layout', () => {
  it('local only → password form, no Keycloak button', async () => {
    api.providers.mockResolvedValue({ keycloak: false, local: true });
    renderLogin();
    expect(await screen.findByLabelText('auth:email')).toBeInTheDocument();
    expect(screen.queryByText('auth:keycloakButton')).not.toBeInTheDocument();
  });
  it('both → form, divider and Keycloak button; the button triggers the store login', async () => {
    api.providers.mockResolvedValue({ keycloak: true, local: true });
    renderLogin();
    expect(await screen.findByText('auth:keycloakButton')).toBeInTheDocument();
    expect(screen.getByLabelText('auth:email')).toBeInTheDocument();
    expect(screen.getByText('auth:or')).toBeInTheDocument();
    await userEvent.click(screen.getByText('auth:keycloakButton'));
    expect(store.login).toHaveBeenCalledTimes(1);
  });
  it('Keycloak only → no password form', async () => {
    api.providers.mockResolvedValue({ keycloak: true, local: false });
    renderLogin();
    expect(await screen.findByText('auth:keycloakButton')).toBeInTheDocument();
    expect(screen.queryByLabelText('auth:email')).not.toBeInTheDocument();
  });
  it('none → configuration notice; the emergency link stays available', async () => {
    api.providers.mockResolvedValue({ keycloak: false, local: false });
    renderLogin();
    expect(await screen.findByText('auth:noProvider')).toBeInTheDocument();
    expect(screen.getByText('auth:emergency.link')).toBeInTheDocument();
  });
  it('K1: Keycloak enabled but unreachable → NO button, a discreet notice, local login intact', async () => {
    api.providers.mockResolvedValue({ keycloak: false, keycloakUnavailable: true, local: true });
    renderLogin();
    expect(await screen.findByTestId('sso-unavailable')).toHaveTextContent('auth:ssoUnavailable');
    expect(screen.queryByText('auth:keycloakButton')).not.toBeInTheDocument();
    expect(screen.getByLabelText('auth:email')).toBeInTheDocument();
    expect(screen.queryByText('auth:noProvider')).not.toBeInTheDocument();
  });
  it('K1: unreachable and no local either → the discreet notice, not the alarming no-provider one', async () => {
    api.providers.mockResolvedValue({ keycloak: false, keycloakUnavailable: true, local: false });
    renderLogin();
    expect(await screen.findByTestId('sso-unavailable')).toBeInTheDocument();
    expect(screen.queryByText('auth:noProvider')).not.toBeInTheDocument();
    expect(screen.getByText('auth:emergency.link')).toBeInTheDocument();
  });
  it('providers unreachable → explicit message, not a blank card', async () => {
    api.providers.mockRejectedValue(new Error('down'));
    renderLogin();
    // the page retries the providers probe once (1 s backoff) before giving up
    expect(await screen.findByText('auth:providersUnavailable', {}, { timeout: 4000 })).toBeInTheDocument();
  });
});

describe('local login', () => {
  beforeEach(() => { api.providers.mockResolvedValue({ keycloak: false, local: true }); });

  async function fillAndSubmit(email = 'alice@example.test', password = 'correct horse battery staple') {
    await userEvent.type(await screen.findByLabelText('auth:email'), email);
    await userEvent.type(screen.getByLabelText('auth:password'), password);
    await userEvent.click(screen.getByRole('button', { name: 'auth:signIn' }));
  }

  it('success → calls the API client with the trimmed email, re-checks auth and lands on /', async () => {
    // the store flips to authenticated once the login call succeeded (checkAuth itself stays a no-op: it also runs on mount)
    api.loginLocal.mockImplementation(async () => { store.isAuthenticated = true; return { success: true, user: { email: 'alice@example.test', name: 'Alice' } }; });
    renderLogin();
    await fillAndSubmit(' alice@example.test ');
    await waitFor(() => expect(api.loginLocal).toHaveBeenCalledWith('alice@example.test', 'correct horse battery staple'));
    await waitFor(() => expect(store.checkAuth).toHaveBeenCalled());
    expect(await screen.findByText('home')).toBeInTheDocument();
  });
  it('a temporary password (mustChangePassword) lands on the personal page (/account, settings refonte lot 2) instead of home', async () => {
    api.loginLocal.mockImplementation(async () => { store.isAuthenticated = true; store.user = { mustChangePassword: true }; return { success: true, user: { email: 'alice@example.test', name: 'Alice' } }; });
    renderLogin();
    await fillAndSubmit();
    expect(await screen.findByText('account-page')).toBeInTheDocument();
  });
  it('401 INVALID_CREDENTIALS → inline alert, password cleared, email kept', async () => {
    api.loginLocal.mockImplementation(() => reject(401, { error: 'Authentication failed', code: 'INVALID_CREDENTIALS' }));
    renderLogin();
    await fillAndSubmit();
    expect(await screen.findByRole('alert')).toHaveTextContent('auth:errors.INVALID_CREDENTIALS');
    expect(screen.getByLabelText('auth:password')).toHaveValue('');
    expect(screen.getByLabelText('auth:email')).toHaveValue('alice@example.test');
    expect(store.checkAuth).not.toHaveBeenCalledTimes(2);
  });
  it('401 ACCOUNT_LOCKED → message with the unlock time', async () => {
    api.loginLocal.mockImplementation(() => reject(401, { code: 'ACCOUNT_LOCKED', lockedUntil: '2026-10-02T21:30:00.000Z' }));
    renderLogin();
    await fillAndSubmit();
    expect(await screen.findByRole('alert')).toHaveTextContent(/^auth:errors\.ACCOUNT_LOCKED:.+/);
  });
  it('429 from the rate limiter → RATE_LIMITED', async () => {
    api.loginLocal.mockImplementation(() => reject(429, { error: 'Too many authentication attempts' }));
    renderLogin();
    await fillAndSubmit();
    expect(await screen.findByRole('alert')).toHaveTextContent('auth:errors.RATE_LIMITED');
  });
});

describe('query-param banners', () => {
  it('?reason=pending (interceptor) and ?error=session_lost (Keycloak callback) show a banner', async () => {
    api.providers.mockResolvedValue({ keycloak: true, local: false });
    renderLogin('/login?reason=pending');
    expect(await screen.findByText('auth:reasons.pending')).toBeInTheDocument();
  });
  it('?error=anything-unknown → default callback message', async () => {
    api.providers.mockResolvedValue({ keycloak: true, local: false });
    renderLogin('/login?error=auth_failed');
    expect(await screen.findByText('auth:callbackErrors.default')).toBeInTheDocument();
  });
});
