// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * K3 — admin Keycloak section: on-demand diagnostic (nothing calls Keycloak at page open),
 * per-point results, prefilled copyable guide (exact redirect URI), secret never shown,
 * "add SSO later" wording when disabled, admins only.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import KeycloakSection from './KeycloakSection';
import { useAuthStore } from '../../stores/authStore';

const api = vi.hoisted(() => ({ authApi: { providers: vi.fn() }, keycloakAdminApi: { config: vi.fn(), diagnose: vi.fn() } }));
vi.mock('../../services/api', () => api);
vi.mock('../../services/keycloakAdmin', () => api);
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, p?: Record<string, unknown>) => (p && Object.keys(p).length ? `${k}|${Object.values(p).join('|')}` : k) }) }));

const CONFIG = {
  enabled: true, url: 'https://kc.example', realm: 'corp', clientId: 'centraldispatch', secretSet: true,
  redirectUri: 'https://cd.example/api/auth/callback', redirectUriSource: 'FRONTEND_URL',
  frontendUrl: 'https://cd.example', webOrigin: 'https://cd.example',
};
const CHECKS = [
  { id: 'variables', status: 'ok', detail: 'all present' },
  { id: 'reachable', status: 'ok', detail: 'HTTP 302' },
  { id: 'realm', status: 'ok', detail: 'realm found' },
  { id: 'client', status: 'ok', detail: 'secret accepted (no service account, normal)' },
  { id: 'redirectUri', status: 'warning', detail: 'mismatch is the most common error', value: CONFIG.redirectUri, source: 'VITE_API_URL' },
  { id: 'emailVerified', status: 'ok', detail: 'must be VERIFIED' },
];
const renderSection = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><KeycloakSection /></QueryClientProvider>);

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ user: { id: 'u1', email: 'a@b.c', role: 'ADMIN' } } as never);
  api.keycloakAdminApi.config.mockResolvedValue(CONFIG);
  api.authApi.providers.mockResolvedValue({ keycloak: true, keycloakUnavailable: false, local: true });
  api.keycloakAdminApi.diagnose.mockResolvedValue({ checks: CHECKS });
});

describe('KeycloakSection', () => {
  it('admins only: a non-admin gets « administrators only » (never a blank view) and loads nothing', () => {
    useAuthStore.setState({ user: { id: 'u2', email: 'o@b.c', role: 'OPERATOR' } } as never);
    renderSection();
    expect(screen.getByTestId('keycloak-admin-only')).toHaveTextContent('settings:adminOnly');
    expect(api.keycloakAdminApi.config).not.toHaveBeenCalled();
  });
  it('opens with the status badge and the guide, WITHOUT calling the diagnostic', async () => {
    renderSection();
    expect(await screen.findByTestId('keycloak-status')).toHaveTextContent('settings:keycloak.status.usable');
    expect(screen.getByTestId('keycloak-guide')).toBeInTheDocument();
    expect(api.keycloakAdminApi.diagnose).not.toHaveBeenCalled();
  });
  it('Test button → the six points with their status and detail; the redirect value shown', async () => {
    renderSection();
    await userEvent.click(await screen.findByRole('button', { name: /settings:keycloak.test$/ }));
    const results = await screen.findByTestId('keycloak-results');
    for (const c of CHECKS) expect(screen.getByTestId(`kc-check-${c.id}`)).toHaveAttribute('data-status', c.status);
    expect(results).toHaveTextContent('secret accepted (no service account, normal)');
    expect(screen.getByTestId('kc-check-redirectUri')).toHaveTextContent(CONFIG.redirectUri);
  });
  it('guide: exact redirect URI, web origin and client ID prefilled, copy copies the exact value, secret never in the DOM', async () => {
    const writeText = vi.fn();
    Object.assign(navigator, { clipboard: { writeText } });
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true }); // https: the secure API is used
    const { container } = renderSection();
    const redirect = await screen.findByTestId('copy-redirect-uri');
    expect(redirect).toHaveTextContent(CONFIG.redirectUri);
    expect(screen.getByTestId('copy-web-origin')).toHaveTextContent('https://cd.example');
    expect(screen.getByTestId('copy-client-id')).toHaveTextContent('centraldispatch');
    expect(screen.getByTestId('keycloak-env-block')).toHaveTextContent('KEYCLOAK_URL=https://kc.example');
    expect(screen.getByTestId('keycloak-env-block')).toHaveTextContent('settings:keycloak.guide.envSecretPlaceholder');
    await userEvent.click(redirect.querySelector('button')!);
    expect(writeText).toHaveBeenCalledWith(CONFIG.redirectUri);
    expect(container.innerHTML).not.toMatch(/s3cret|CLIENT_SECRET=ey/);
  });
  it('Keycloak OFF → "add SSO later" intro, placeholders in the env block, test still offered', async () => {
    api.keycloakAdminApi.config.mockResolvedValue({ ...CONFIG, enabled: false, url: null, realm: null, clientId: null, secretSet: false });
    api.authApi.providers.mockResolvedValue({ keycloak: false, keycloakUnavailable: false, local: true });
    renderSection();
    expect(await screen.findByText('settings:keycloak.introDisabled')).toBeInTheDocument();
    expect(screen.getByTestId('keycloak-status')).toHaveTextContent('settings:keycloak.status.disabled');
    expect(screen.getByTestId('keycloak-env-block')).toHaveTextContent('KEYCLOAK_URL=https://keycloak.example.com');
    expect(screen.getByRole('button', { name: /settings:keycloak.test$/ })).toBeEnabled();
  });
  it('enabled but unreachable (K1) → the amber badge', async () => {
    api.authApi.providers.mockResolvedValue({ keycloak: false, keycloakUnavailable: true, local: true });
    renderSection();
    expect(await screen.findByTestId('keycloak-status')).toHaveTextContent('settings:keycloak.status.unavailable');
  });
});
