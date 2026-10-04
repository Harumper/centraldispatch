// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Setup wizard (Lot A1): 4 steps (admin → certificates → Master → done). The admin step creates
 * the account with the install token (or claims it after Keycloak); the ACME email is mandatory
 * and prefilled with the admin's; going back never creates a second Master; starting the Master
 * is optional; completion leaves the wizard. A REACTIVE auth store (real zustand) is used, so a
 * sign-in re-renders mid-action exactly like in the app.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SetupWizard from './SetupWizard';
import { useAuthStore } from '../../stores/authStore';
import { useTourStore } from '../../onboarding/tourStore';

const ADMIN = { id: 'u1', username: 'owner', role: 'ADMIN', email: 'owner@example.test' };
const signedIn = (role = 'ADMIN') => useAuthStore.setState({ isAuthenticated: true, isLoading: false, user: { ...ADMIN, role } } as never);

const api = vi.hoisted(() => ({
  setupApi: { status: vi.fn(), createAdmin: vi.fn(), complete: vi.fn(), claim: vi.fn() },
  settingsApi: { getSettings: vi.fn(), updateSettings: vi.fn() },
  traefikApi: { createInstance: vi.fn(), getInstances: vi.fn(), deploy: vi.fn(), getHostPorts: vi.fn() },
}));
vi.mock('../../services/api', () => api);
vi.mock('../../stores/authStore', async () => {
  const { create } = await import('zustand');
  const useAuthStore = create<AuthLike>(() => ({ isAuthenticated: false, isLoading: false, user: null, login: () => {}, checkAuth: async () => {} }));
  return { useAuthStore };
});
interface AuthLike { isAuthenticated: boolean; isLoading: boolean; user: { id: string; username: string; role: string; email?: string } | null; login: () => void; checkAuth: () => Promise<void> }
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, p?: Record<string, string>) => (p?.name ? `${k}:${p.name}` : p?.message ? `${k}:${p.message}` : k) }), initReactI18next: { type: '3rdParty', init: () => {} } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
const settleMs = vi.hoisted(() => ({ value: 0 }));
vi.mock('../../hooks/useStepSettle', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../hooks/useStepSettle')>();
  return { ...actual, useStepSettle: (step: string | number) => actual.useStepSettle(step, settleMs.value) };
});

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
const next = (name: string) => userEvent.click(screen.getByRole('button', { name }));

async function fillAdmin(password = 'correct horse battery staple', confirm = password, token = TOKEN) {
  await userEvent.type(await screen.findByLabelText('setup:admin.email'), 'Owner@Example.test');
  await userEvent.type(screen.getByLabelText('setup:admin.name'), 'Owner');
  await userEvent.type(screen.getByLabelText('setup:admin.password'), password);
  await userEvent.type(screen.getByLabelText('setup:admin.confirm'), confirm);
  if (token) await userEvent.type(screen.getByLabelText('setup:admin.token'), token);
  await next('setup:actions.admin');
}

beforeEach(() => {
  vi.clearAllMocks(); settleMs.value = 0;
  useTourStore.setState({ active: false, acknowledged: [], skippedThisSession: false });
  useAuthStore.setState({ isAuthenticated: false, isLoading: false, user: null, login: vi.fn(),
    checkAuth: async () => { useAuthStore.setState({ isAuthenticated: true, user: ADMIN } as never); } } as never);
  api.setupApi.status.mockResolvedValue({ needsSetup: true, setupCompleted: false, claim: null, auth: { keycloak: false, local: true } });
  api.settingsApi.getSettings.mockResolvedValue({ data: { acmeEmail: null, acmeServer: 'https://acme-v02.api.letsencrypt.org/directory' } });
  api.settingsApi.updateSettings.mockResolvedValue({ data: {} });
  api.traefikApi.getInstances.mockResolvedValue({ data: [] });
  api.traefikApi.createInstance.mockResolvedValue({ data: { id: 'm1' } });
  api.traefikApi.deploy.mockResolvedValue({ data: {} });
  api.traefikApi.getHostPorts.mockResolvedValue({ data: { ports: [] } });
  api.setupApi.complete.mockResolvedValue({ success: true, setupCompletedAt: 'now' });
});

describe('structure', () => {
  it('4 steps, no network step', async () => {
    renderWizard();
    await screen.findByLabelText('setup:admin.email');
    const steps = screen.getByRole('list', { name: 'steps' });
    expect(steps).toHaveTextContent('setup:steps.admin');
    expect(steps).toHaveTextContent('setup:steps.acme');
    expect(steps).toHaveTextContent('setup:steps.master');
    expect(steps).toHaveTextContent('setup:steps.done');
    expect(steps).not.toHaveTextContent('network');
  });
});

describe('admin step', () => {
  it('creates the admin with the token, lands on CERTIFICATES (not skipped by the re-render), ACME email prefilled with the admin email', async () => {
    api.setupApi.createAdmin.mockResolvedValue({ success: true, user: { email: 'owner@example.test', name: 'Owner' } });
    renderWizard();
    await fillAdmin();
    await waitFor(() => expect(api.setupApi.createAdmin).toHaveBeenCalledWith({ email: 'Owner@Example.test', name: 'Owner', password: 'correct horse battery staple', token: TOKEN }));
    expect(await screen.findByLabelText('setup:acme.email *')).toHaveValue('owner@example.test');
    expect(screen.queryByLabelText('setup:master.name')).not.toBeInTheDocument();
  });
  it('wrong token / weak password are explained', async () => {
    api.setupApi.createAdmin.mockImplementation(() => reject(403, { code: 'INVALID_TOKEN' }));
    renderWizard();
    await fillAdmin();
    expect(await screen.findByRole('alert')).toHaveTextContent('setup:admin.errors.INVALID_TOKEN');
  });
  it('Keycloak return (claim): token → claim, ACME email prefilled with the claimed account', async () => {
    api.setupApi.status.mockResolvedValue({ needsSetup: true, setupCompleted: false, claim: { email: 'realm.user@x.test' }, auth: { keycloak: true, local: false } });
    api.setupApi.claim.mockResolvedValue({ success: true, user: { email: 'realm.user@x.test' } });
    useAuthStore.setState({ checkAuth: async () => { useAuthStore.setState({ isAuthenticated: true, user: { ...ADMIN, email: 'realm.user@x.test' } } as never); } } as never);
    renderWizard();
    await userEvent.type(await screen.findByLabelText('setup:admin.token'), TOKEN);
    await next('setup:actions.claim');
    await waitFor(() => expect(api.setupApi.claim).toHaveBeenCalledWith(TOKEN));
    expect(await screen.findByLabelText('setup:acme.email *')).toHaveValue('realm.user@x.test');
  });
});

describe('certificates step: ACME email mandatory', () => {
  beforeEach(() => { signedIn(); });
  it('no skip button; an empty or invalid email is refused, nothing saved', async () => {
    api.settingsApi.getSettings.mockResolvedValue({ data: { acmeEmail: null, acmeServer: '' } });
    useAuthStore.setState({ user: { ...ADMIN, email: '' } } as never);
    renderWizard();
    const email = await screen.findByLabelText('setup:acme.email *');
    expect(screen.queryByText('setup:common.later')).not.toBeInTheDocument();
    await next('setup:actions.acme');
    expect(await screen.findByRole('alert')).toHaveTextContent('setup:acme.errors.emailRequired');
    await userEvent.type(email, 'not-an-email');
    await next('setup:actions.acme');
    expect(api.settingsApi.updateSettings).not.toHaveBeenCalled();
  });
  it('saves email + staging URL and moves to the Master', async () => {
    renderWizard();
    const email = await screen.findByLabelText('setup:acme.email *');
    await waitFor(() => expect(email).toHaveValue('owner@example.test')); // resume: prefilled from the session user
    await userEvent.click(screen.getByLabelText(/setup:acme.staging/));
    await next('setup:actions.acme');
    await waitFor(() => expect(api.settingsApi.updateSettings).toHaveBeenCalledWith({ acmeEmail: 'owner@example.test', acmeServer: 'https://acme-staging-v02.api.letsencrypt.org/directory' }));
    expect(await screen.findByLabelText('setup:master.name')).toBeInTheDocument();
  });
});

describe('Master step, back-navigation, start option, completion', () => {
  beforeEach(() => { signedIn(); });
  const toMaster = async () => { await screen.findByLabelText('setup:acme.email *'); await next('setup:actions.acme'); await screen.findByLabelText('setup:master.name'); };

  it('start ticked (default) → created then deployed; done shows "started"; "take the tour" completes, starts the tour and goes home', async () => {
    renderWizard(); await toMaster();
    await next('setup:actions.master');
    await waitFor(() => expect(api.traefikApi.createInstance).toHaveBeenCalledWith({ name: 'master', role: 'MASTER', parentId: null, httpPort: 80, httpsPort: 443, dockerEnabled: false }));
    expect(api.traefikApi.deploy).toHaveBeenCalledWith('m1');
    expect(await screen.findByTestId('start-result')).toHaveTextContent('setup:done.start.started');
    expect(useTourStore.getState().active).toBe(false);
    await next('setup:done.takeTour');
    await waitFor(() => expect(api.setupApi.complete).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('dashboard')).toBeInTheDocument();
    expect(useTourStore.getState().active).toBe(true);
  });
  it('"explore on my own" completes the setup without starting the tour', async () => {
    renderWizard(); await toMaster();
    await next('setup:actions.master');
    await screen.findByTestId('start-result');
    await next('setup:done.exploreAlone');
    await waitFor(() => expect(api.setupApi.complete).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('dashboard')).toBeInTheDocument();
    expect(useTourStore.getState().active).toBe(false);
  });
  it('start unticked → created, NOT deployed, done says to start it from Containers', async () => {
    renderWizard(); await toMaster();
    await userEvent.click(screen.getByLabelText(/setup:master.startNow/));
    await next('setup:actions.master');
    expect(await screen.findByTestId('start-result')).toHaveTextContent('setup:done.start.notRequested');
    expect(api.traefikApi.deploy).not.toHaveBeenCalled();
  });
  it('a failed start never blocks the setup: done explains the failure', async () => {
    api.traefikApi.deploy.mockImplementation(() => reject(500, { error: 'docker down' }));
    renderWizard(); await toMaster();
    await next('setup:actions.master');
    expect(await screen.findByTestId('start-result')).toHaveTextContent(/setup:done.start.failed:/);
  });
  it('a port held by another container: warned on the step, start ticked → refused before creating; unticked → created', async () => {
    api.traefikApi.getHostPorts.mockResolvedValue({ data: { ports: [{ port: 80, proto: 'tcp', container: 'other-proxy', instance: null }] } });
    renderWizard(); await toMaster();
    expect(await screen.findByTestId('host-port-warning')).toBeInTheDocument();
    await next('setup:actions.master');
    expect(await screen.findByText('setup:master.errors.portsTaken')).toBeInTheDocument();
    expect(api.traefikApi.createInstance).not.toHaveBeenCalled();
    await userEvent.click(screen.getByLabelText(/setup:master.startNow/));
    await next('setup:actions.master');
    expect(await screen.findByTestId('start-result')).toHaveTextContent('setup:done.start.notRequested');
    expect(api.traefikApi.createInstance).toHaveBeenCalledTimes(1);
  });
  it('back from done → Master shows the created one, "Continue" never creates a second; back → certificates keeps the email', async () => {
    renderWizard(); await toMaster();
    await next('setup:actions.master');
    await screen.findByTestId('start-result');
    await next('setup:common.previous');
    expect(await screen.findByTestId('master-created')).toHaveTextContent('setup:master.created:master');
    await next('setup:common.previous');
    expect(await screen.findByLabelText('setup:acme.email *')).toHaveValue('owner@example.test');
    expect(screen.queryByRole('button', { name: 'setup:common.previous' })).not.toBeInTheDocument(); // admin step is not revisitable
    await next('setup:actions.acme');
    await next('setup:actions.continue');
    expect(await screen.findByTestId('start-result')).toBeInTheDocument();
    expect(api.traefikApi.createInstance).toHaveBeenCalledTimes(1);
  });
  it('resume after a reload with a Master already created → reused, not duplicated', async () => {
    api.traefikApi.getInstances.mockResolvedValue({ data: [{ id: 'm0', name: 'edge', role: 'MASTER' }] });
    renderWizard(); await screen.findByLabelText('setup:acme.email *'); await next('setup:actions.acme');
    expect(await screen.findByTestId('master-created')).toHaveTextContent('setup:master.created:edge');
    await next('setup:actions.continue');
    await screen.findByText('setup:done.title');
    expect(api.traefikApi.createInstance).not.toHaveBeenCalled();
  });
  it('deferred items are links that complete first (network now among them); completion refused → error shown, still in the wizard', async () => {
    api.setupApi.complete.mockImplementationOnce(() => reject(409, { error: 'No administrator can sign in', code: 'NO_USABLE_ADMIN' }));
    renderWizard(); await toMaster();
    await next('setup:actions.master');
    await screen.findByTestId('start-result');
    expect(screen.getByText('setup:done.laterNetwork')).toBeInTheDocument();
    await userEvent.click(screen.getByText('setup:done.laterNotifications'));
    expect(await screen.findByRole('alert')).toHaveTextContent('No administrator can sign in');
    await userEvent.click(screen.getByText('setup:done.laterNotifications'));
    expect(await screen.findByText('notifications-page')).toBeInTheDocument();
  });
  it('settle guard: right after reaching a step, its action is disabled and a click does nothing', async () => {
    // Deterministic on a loaded CI: a realistic 600 ms window can elapse between the step
    // change and the assertion (observed red in CI at 600 ms). What this test proves is the
    // WIRING (fresh step → button disabled, a click triggers nothing), so the window is made
    // un-missably large. The release after the window is the hook's own test
    // (useStepSettle.test.tsx, fake timers); the real-browser race is not reproducible in
    // jsdom anyway — see the node-identity note in ServiceNew.
    settleMs.value = 0; // mount + auto-advance to CERTIFICATES: no window to wait out
    renderWizard();
    const email = await screen.findByLabelText('setup:acme.email *');
    await waitFor(() => expect(screen.getByRole('button', { name: 'setup:actions.acme' })).toBeEnabled(), { timeout: 2000 });
    await waitFor(() => expect(email).toHaveValue('owner@example.test'));
    settleMs.value = 60_000; // the step change we are about to trigger opens THE window under test
    await next('setup:actions.acme');
    const masterBtn = await screen.findByRole('button', { name: 'setup:actions.master' });
    expect(masterBtn).toBeDisabled();
    await userEvent.click(masterBtn);
    expect(api.traefikApi.createInstance).not.toHaveBeenCalled();
    expect(masterBtn).toBeDisabled(); // still guarded after the click
  });
});

describe('leaving the wizard', () => {
  it('setup completed → dashboard; anonymous with an admin existing → login; non-admin → dashboard', async () => {
    api.setupApi.status.mockResolvedValue({ needsSetup: false, setupCompleted: true, claim: null, auth: { keycloak: false, local: true } });
    signedIn();
    const a = renderWizard(); expect(await screen.findByText('dashboard')).toBeInTheDocument(); a.unmount();
    api.setupApi.status.mockResolvedValue({ needsSetup: false, setupCompleted: false, claim: null, auth: { keycloak: false, local: true } });
    useAuthStore.setState({ isAuthenticated: false, user: null } as never);
    const b = renderWizard(); expect(await screen.findByText('login-page')).toBeInTheDocument(); b.unmount();
    signedIn('VIEWER');
    renderWizard(); expect(await screen.findByText('dashboard')).toBeInTheDocument();
  });
});
