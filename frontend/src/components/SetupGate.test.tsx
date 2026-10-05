// SPDX-License-Identifier: AGPL-3.0-or-later
/** First-run gate: needsSetup → every path goes to /setup; otherwise the app renders; an unreachable API never blocks. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SetupGate from './SetupGate';

const api = vi.hoisted(() => ({ status: vi.fn() }));
vi.mock('../services/api', () => ({ setupApi: api }));
vi.mock('../stores/authStore', async () => {
  const { create } = await import('zustand');
  return { useAuthStore: create(() => ({ isAuthenticated: false, user: null as null | { role: string; mustChangePassword?: boolean } })) };
});
import { useAuthStore } from '../stores/authStore';

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <SetupGate>
          <Routes>
            <Route path="/setup" element={<div>wizard</div>} />
            <Route path="/login" element={<div>login</div>} />
            <Route path="/" element={<div>home</div>} />
          </Routes>
        </SetupGate>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => { vi.clearAllMocks(); useAuthStore.setState({ isAuthenticated: false, user: null } as never); });

describe('SetupGate', () => {
  it('needsSetup=true → /login lands on the wizard', async () => {
    api.status.mockResolvedValue({ needsSetup: true, setupCompleted: false, auth: { keycloak: false, local: true } });
    renderAt('/login');
    expect(await screen.findByText('wizard')).toBeInTheDocument();
  });
  it('needsSetup=false → no redirection', async () => {
    api.status.mockResolvedValue({ needsSetup: false, setupCompleted: true, auth: { keycloak: false, local: true } });
    renderAt('/login');
    expect(await screen.findByText('login')).toBeInTheDocument();
  });
  it('status unreachable → the app still renders', async () => {
    api.status.mockRejectedValue(new Error('down'));
    renderAt('/');
    // one retry (1 s backoff) before the gate gives up blocking
    expect(await screen.findByText('home', {}, { timeout: 4000 })).toBeInTheDocument();
  });

  it('FIRST BOOT RACE: status fails first (API still booting), then succeeds → /login redirects to the wizard', async () => {
    // nginx is up before the API: the initial fetch and its retry both fail…
    api.status.mockRejectedValueOnce(new Error('ECONNREFUSED')).mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValue({ needsSetup: true, setupCompleted: false, auth: { keycloak: false, local: true } });
    renderAt('/login');
    // …the app renders (never blocked by an unknown status)…
    expect(await screen.findByText('login', {}, { timeout: 4000 })).toBeInTheDocument();
    // …and the background self-heal (4 s refetchInterval on error) ends up on the wizard.
    expect(await screen.findByText('wizard', {}, { timeout: 9000 })).toBeInTheDocument();
  }, 15000);

  it('RESUME: admin signed in, setup not complete → /setup; after completion → stays', async () => {
    api.status.mockResolvedValue({ needsSetup: false, setupCompleted: false, auth: { keycloak: true, local: false } });
    useAuthStore.setState({ isAuthenticated: true, user: { role: 'ADMIN' } } as never);
    const { unmount } = renderAt('/');
    expect(await screen.findByText('wizard')).toBeInTheDocument();
    unmount();
    api.status.mockResolvedValue({ needsSetup: false, setupCompleted: true, auth: { keycloak: true, local: false } });
    renderAt('/');
    expect(await screen.findByText('home')).toBeInTheDocument();
  });
  it('no resume for a non-admin, an anonymous visitor (login page) or an admin with a temporary password', async () => {
    api.status.mockResolvedValue({ needsSetup: false, setupCompleted: false, auth: { keycloak: false, local: true } });
    const a = renderAt('/login');
    expect(await screen.findByText('login')).toBeInTheDocument(); a.unmount();
    useAuthStore.setState({ isAuthenticated: true, user: { role: 'VIEWER' } } as never);
    const b = renderAt('/'); expect(await screen.findByText('home')).toBeInTheDocument(); b.unmount();
    useAuthStore.setState({ isAuthenticated: true, user: { role: 'ADMIN', mustChangePassword: true } } as never);
    renderAt('/'); expect(await screen.findByText('home')).toBeInTheDocument();
  });
  it('the auth store becoming authenticated later (Keycloak return) triggers the redirect', async () => {
    api.status.mockResolvedValue({ needsSetup: false, setupCompleted: false, auth: { keycloak: true, local: false } });
    renderAt('/');
    expect(await screen.findByText('home')).toBeInTheDocument();
    useAuthStore.setState({ isAuthenticated: true, user: { role: 'ADMIN' } } as never);
    expect(await screen.findByText('wizard')).toBeInTheDocument();
  });
});
