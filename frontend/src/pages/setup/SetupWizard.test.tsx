// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Setup wizard: admin step posts the install token and opens the session; token / password
 * errors are explicit; Keycloak-only shows the SSO button instead of the form; network, ACME
 * and Master steps call the existing routes; completion posts /setup/complete and leaves;
 * one click on Next never triggers the following step's action (useStepSettle).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SetupWizard from './SetupWizard';
import { useAuthStore } from '../../stores/authStore';

const ADMIN = { id: 'u1', username: 'owner', role: 'ADMIN' };
const signedIn = (role = 'ADMIN') => useAuthStore.setState({ isAuthenticated: true, isLoading: false, user: { ...ADMIN, role } } as never);

const api = vi.hoisted(() => ({
  setupApi: { status: vi.fn(), createAdmin: vi.fn(), complete: vi.fn(), claim: vi.fn() },
  settingsApi: { getSettings: vi.fn(), updateSettings: vi.fn() },
  traefikApi: { createInstance: vi.fn() },
}));
vi.mock('../../services/api', () => api);
// REACTIVE store (real zustand): a sign-in re-renders the wizard exactly like in the app.
// The previous inert mock is why the "advance skipped a step" / "no resume" defects went unseen.
vi.mock('../../stores/authStore', async () => {
  const { create } = await import('zustand');
  const useAuthStore = create<AuthLike>(() => ({ isAuthenticated: false, isLoading: false, user: null, login: () => {}, checkAuth: async () => {} }));
  return { useAuthStore };
});
interface AuthLike { isAuthenticated: boolean; isLoading: boolean; user: { id: string; username: string; role: string } | null; login: () => void; checkAuth: () => Promise<void> }
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, p?: Record<string, string>) => (p?.name ? `${k}:${p.name}` : k) }), initReactI18next: { type: '3rdParty', init: () => {} } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../hooks/useStepSettle', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../hooks/useStepSettle')>();
  return { ...actual, useStepSettle: (step: string | number) => actual.useStepSettle(step, settleMs.value) };
});
const settleMs = vi.hoisted(() => ({ value: 0 }));

function renderWizard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/setup']}>
        <Routes>
          <Route path="/setup" element={<SetupWizard />} />
          <Route path="/" element={<div>dashboard</div>} />
          <Route path="/domains/new" element={<div>domain-new</div>} />
          <Route path="/login" element={<div>login-page</div>} />
          <Route path="/notifications" element={<div>notifications-page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const reject = (status: number, data: Record<string, unknown>) => Promise.reject({ response: { status, data } });
const TOKEN = 'tok_abcdefghijklmnopqrstuvwxyz0123';

async function fillAdmin(password = 'correct horse battery staple', confirm = password, token = TOKEN) {
  await userEvent.type(await screen.findByLabelText('setup:admin.email'), 'owner@example.test');
  await userEvent.type(screen.getByLabelText('setup:admin.name'), 'Owner');
  await userEvent.type(screen.getByLabelText('setup:admin.password'), password);
  await userEvent.type(screen.getByLabelText('setup:admin.confirm'), confirm);
  if (token) await userEvent.type(screen.getByLabelText('setup:admin.token'), token);
  await userEvent.click(screen.getByRole('button', { name: 'setup:actions.admin' }));
}

beforeEach(() => {
  vi.clearAllMocks(); settleMs.value = 0;
  useAuthStore.setState({ isAuthenticated: false, isLoading: false, user: null, login: vi.fn(),
    // like the real store: the session check flips the store and re-renders every subscriber
    checkAuth: async () => { useAuthStore.setState({ isAuthenticated: true, user: ADMIN } as never); } } as never);
  api.setupApi.status.mockResolvedValue({ needsSetup: true, setupCompleted: false, auth: { keycloak: false, local: true } });
  api.settingsApi.getSettings.mockResolvedValue({ data: { lanRanges: ['10.0.0.0/8'], acmeServer: 'https://acme-v02.api.letsencrypt.org/directory' } });
  api.settingsApi.updateSettings.mockResolvedValue({ data: {} });
  api.traefikApi.createInstance.mockResolvedValue({ data: { id: 'i1' } });
  api.setupApi.complete.mockResolvedValue({ success: true, setupCompletedAt: 'now' });
});

describe('admin step', () => {
  it('posts email/name/password/token, re-checks auth and moves to the network step', async () => {
    api.setupApi.createAdmin.mockResolvedValue({ success: true, user: { email: 'owner@example.test', name: 'Owner' } });
    renderWizard();
    await fillAdmin();
    await waitFor(() => expect(api.setupApi.createAdmin).toHaveBeenCalledWith({ email: 'owner@example.test', name: 'Owner', password: 'correct horse battery staple', token: TOKEN }));
    // with a reactive store the sign-in re-renders mid-action: the wizard must land on NETWORK, not skip to ACME
    expect(await screen.findByLabelText('setup:network.scrapeHost')).toBeInTheDocument();
    expect(screen.queryByLabelText('setup:acme.email')).not.toBeInTheDocument();
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
  });
  it('wrong token → explicit error; missing token → client-side error, nothing sent', async () => {
    api.setupApi.createAdmin.mockImplementation(() => reject(403, { code: 'INVALID_TOKEN' }));
    renderWizard();
    await fillAdmin();
    expect(await screen.findByRole('alert')).toHaveTextContent('setup:admin.errors.INVALID_TOKEN');
    await userEvent.clear(screen.getByLabelText('setup:admin.token'));
    api.setupApi.createAdmin.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'setup:actions.admin' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('setup:admin.errors.tokenRequired');
    expect(api.setupApi.createAdmin).not.toHaveBeenCalled();
  });
  it('weak password and mismatch are refused before any call', async () => {
    renderWizard();
    await fillAdmin('password2026!', 'password2026!');
    expect(await screen.findByRole('alert')).toHaveTextContent('setup:admin.errors.weak');
    expect(api.setupApi.createAdmin).not.toHaveBeenCalled();
  });
  it('Keycloak only → no form, SSO button calls the store login', async () => {
    api.setupApi.status.mockResolvedValue({ needsSetup: true, setupCompleted: false, auth: { keycloak: true, local: false } });
    const login = vi.fn(); useAuthStore.setState({ login } as never);
    renderWizard();
    const btn = await screen.findByText('setup:admin.keycloakButton');
    expect(screen.queryByLabelText('setup:admin.email')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'setup:actions.admin' })).not.toBeInTheDocument();
    await userEvent.click(btn);
    expect(login).toHaveBeenCalled();
  });
  it('Keycloak return on a fresh install (Lot S): the pending account is asked for the install token, claim → network step', async () => {
    api.setupApi.status.mockResolvedValue({ needsSetup: true, setupCompleted: false, claim: { email: 'realm.user@x.test' }, auth: { keycloak: true, local: false } });
    api.setupApi.claim.mockResolvedValue({ success: true, user: { email: 'realm.user@x.test' } });
    renderWizard();
    expect(await screen.findByText('setup:admin.claimTitle')).toBeInTheDocument();
    expect(screen.queryByText('setup:admin.keycloakButton')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'setup:actions.claim' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('setup:admin.errors.tokenRequired');
    expect(api.setupApi.claim).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('setup:admin.token'), TOKEN);
    await userEvent.click(screen.getByRole('button', { name: 'setup:actions.claim' }));
    await waitFor(() => expect(api.setupApi.claim).toHaveBeenCalledWith(TOKEN));
    expect(await screen.findByLabelText('setup:network.scrapeHost')).toBeInTheDocument();
  });
  it('claim refused (wrong token) → explicit error, still on the claim step', async () => {
    api.setupApi.status.mockResolvedValue({ needsSetup: true, setupCompleted: false, claim: { email: 'realm.user@x.test' }, auth: { keycloak: true, local: false } });
    api.setupApi.claim.mockImplementation(() => reject(403, { code: 'INVALID_TOKEN' }));
    renderWizard();
    await userEvent.type(await screen.findByLabelText('setup:admin.token'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'setup:actions.claim' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('setup:admin.errors.INVALID_TOKEN');
  });
  it('RESUME after a reload: admin exists (needsSetup false), setup not complete, admin signed in → network step', async () => {
    api.setupApi.status.mockResolvedValue({ needsSetup: false, setupCompleted: false, auth: { keycloak: false, local: true } });
    signedIn();
    renderWizard();
    expect(await screen.findByLabelText('setup:network.scrapeHost')).toBeInTheDocument();
    expect(screen.queryByText('dashboard')).not.toBeInTheDocument();
  });
  it('RESUME on return from Keycloak: the session arrives after the page → still network, not dashboard', async () => {
    api.setupApi.status.mockResolvedValue({ needsSetup: false, setupCompleted: false, auth: { keycloak: true, local: false } });
    useAuthStore.setState({ isLoading: true } as never);
    renderWizard();
    useAuthStore.setState({ isLoading: false, isAuthenticated: true, user: ADMIN } as never);
    expect(await screen.findByLabelText('setup:network.scrapeHost')).toBeInTheDocument();
  });
  it('setup marked complete → leaves the wizard', async () => {
    api.setupApi.status.mockResolvedValue({ needsSetup: false, setupCompleted: true, auth: { keycloak: false, local: true } });
    signedIn();
    renderWizard();
    expect(await screen.findByText('dashboard')).toBeInTheDocument();
  });
  it('not complete but this visitor cannot run it: anonymous → /login, non-admin → /', async () => {
    api.setupApi.status.mockResolvedValue({ needsSetup: false, setupCompleted: false, auth: { keycloak: false, local: true } });
    const { unmount } = renderWizard();
    expect(await screen.findByText('login-page')).toBeInTheDocument();
    unmount();
    signedIn('VIEWER');
    renderWizard();
    expect(await screen.findByText('dashboard')).toBeInTheDocument();
  });
});

describe('network → ACME → Master → done', () => {
  beforeEach(() => { signedIn(); });

  it('saves the network values through PUT /settings (lanRanges parsed, empties → null) and continues', async () => {
    renderWizard();
    const host = await screen.findByLabelText('setup:network.scrapeHost');
    await userEvent.type(host, '192.168.1.10');
    await userEvent.clear(screen.getByLabelText('setup:network.lanRanges'));
    await userEvent.type(screen.getByLabelText('setup:network.lanRanges'), '10.0.0.0/8, 192.168.0.0/16');
    await userEvent.click(screen.getByRole('button', { name: 'setup:actions.network' }));
    await waitFor(() => expect(api.settingsApi.updateSettings).toHaveBeenCalledWith({ metricsScrapeHost: '192.168.1.10', localDnsTargetIp: null, lanRanges: ['10.0.0.0/8', '192.168.0.0/16'] }));
    expect(await screen.findByLabelText('setup:acme.email')).toBeInTheDocument();
  });
  it('"configure later" skips without saving; ACME requires an email, saves staging URL; Master posts role MASTER; done completes and routes home', async () => {
    renderWizard();
    await screen.findByLabelText('setup:network.scrapeHost');
    await userEvent.click(screen.getByText('setup:common.later'));
    expect(api.settingsApi.updateSettings).not.toHaveBeenCalled();

    await userEvent.clear(await screen.findByLabelText('setup:acme.email'));
    await userEvent.click(screen.getByRole('button', { name: 'setup:actions.acme' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('setup:acme.errors.emailRequired');
    await userEvent.type(screen.getByLabelText('setup:acme.email'), 'ops@example.test');
    await userEvent.click(screen.getByLabelText(/setup:acme.staging/));
    await userEvent.click(screen.getByRole('button', { name: 'setup:actions.acme' }));
    await waitFor(() => expect(api.settingsApi.updateSettings).toHaveBeenCalledWith({ acmeEmail: 'ops@example.test', acmeServer: 'https://acme-staging-v02.api.letsencrypt.org/directory' }));

    await screen.findByLabelText('setup:master.name');
    await userEvent.clear(screen.getByLabelText('setup:master.name'));
    await userEvent.type(screen.getByLabelText('setup:master.name'), 'edge');
    await userEvent.click(screen.getByRole('button', { name: 'setup:actions.master' }));
    await waitFor(() => expect(api.traefikApi.createInstance).toHaveBeenCalledWith({ name: 'edge', role: 'MASTER', parentId: null, httpPort: 80, httpsPort: 443, dockerEnabled: false }));

    expect(await screen.findByText('setup:done.masterCreated:edge')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'setup:actions.done' }));
    await waitFor(() => expect(api.setupApi.complete).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('dashboard')).toBeInTheDocument();
  });
  it('final step: deferred items are links that complete the setup first, then navigate', async () => {
    renderWizard();
    for (const label of ['setup:common.later', 'setup:common.later']) { await screen.findByRole('button', { name: label }); await userEvent.click(screen.getByText(label)); }
    expect(await screen.findByText('setup:master.networkNote')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'setup:actions.master' }));
    await userEvent.click(await screen.findByText('setup:done.laterNotifications'));
    await waitFor(() => expect(api.setupApi.complete).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('notifications-page')).toBeInTheDocument();
  });
  it('Master step refuses a bad name or equal ports before calling the API', async () => {
    renderWizard();
    await screen.findByLabelText('setup:network.scrapeHost');
    await userEvent.click(screen.getByText('setup:common.later'));
    await screen.findByLabelText('setup:acme.email');
    await userEvent.click(screen.getByText('setup:common.later'));
    const name = await screen.findByLabelText('setup:master.name');
    await userEvent.clear(name); await userEvent.type(name, 'bad name!');
    await userEvent.click(screen.getByRole('button', { name: 'setup:actions.master' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('setup:master.errors.nameInvalid');
    expect(api.traefikApi.createInstance).not.toHaveBeenCalled();
  });
  it('settle guard: right after reaching a step, its action button is disabled and a click does nothing', async () => {
    settleMs.value = 600;
    renderWizard();
    await screen.findByLabelText('setup:network.scrapeHost');
    // the jump from the (skipped) admin step counts as a step change: wait for it to settle first
    await waitFor(() => expect(screen.getByRole('button', { name: 'setup:actions.network' })).toBeEnabled(), { timeout: 2000 });
    await userEvent.click(screen.getByText('setup:common.later'));
    const acmeButton = await screen.findByRole('button', { name: 'setup:actions.acme' });
    expect(acmeButton).toBeDisabled();
    await userEvent.type(screen.getByLabelText('setup:acme.email'), 'ops@example.test');
    await userEvent.click(acmeButton);
    expect(api.settingsApi.updateSettings).not.toHaveBeenCalled();
    await waitFor(() => expect(acmeButton).toBeEnabled(), { timeout: 2000 });
  });
});
