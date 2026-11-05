// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS C2 — the certificates block ACTS through the existing routes: « Renew » = the RENEW job of the inventory
 * (POST /cert-manager/jobs via certManagerApi.renew, its blocked reasons kept), the served certificate re-checked live
 * (GET /certificates/domain/:id/live), the ACME logs fetched only when opened. No issuance route is called.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore';
import TlsCertBlock from './TlsCertBlock';
import type { DomainTls } from '../../lib/tlsHouse';

const api = vi.hoisted(() => ({
  renew: vi.fn(async () => ({ id: 'job1', kind: 'RENEW', status: 'PENDING' })), getJob: vi.fn(async () => ({ id: 'job1', kind: 'RENEW', status: 'DONE' })),
  live: vi.fn(async () => ({ data: { ok: true, subject: 'CN=*.example.net', issuer: "Let's Encrypt", daysRemaining: 60 } })),
  logs: vi.fn(async () => ({ data: { lines: [{ type: 'info', message: 'obtained' }] } })),
  status: { alive: true, state: { active: true, summary: { issuer: true } } },
  acmeServer: 'https://acme-v02.api.letsencrypt.org/directory',
}));
vi.mock('../../services/certManagerApi', async (orig) => ({ ...(await orig<object>()), certManagerApi: { getStatus: async () => api.status, renew: api.renew, getJob: api.getJob } }));
vi.mock('../../services/api', () => ({
  certificateApi: { getLiveCertificate: api.live, getAcmeLogs: api.logs },
  settingsApi: { getSettings: async () => ({ data: { acmeServer: api.acmeServer } }) }, // lot IA-4b (C3)
  certManagerApi: { getStatus: async () => api.status, renew: api.renew, getJob: api.getJob },
}));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const cert = (over: Record<string, unknown> = {}) => ({ id: 'c1', names: ['*.example.net'], custody: 'CENTRAL', state: 'VALID', notAfter: '2030-01-01T00:00:00Z', daysLeft: 1000, cran: { domain: null }, owner: { kind: 'CD' }, challenge: 'DNS01', ...over });
const view = (over: Record<string, unknown> = {}, managed = [cert()]) => ({ domain: { id: 'd1', name: 'shop.example.net', certificateType: 'LETSENCRYPT', ...over }, cert: { tone: 'ok', status: 'OK', notAfter: null, managed }, termination: {}, waf: {}, backend: {} }) as unknown as DomainTls;
const renderIt = (v = view(), at = '/') => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={[at]}><TlsCertBlock v={v} /></MemoryRouter></QueryClientProvider>);

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ user: { id: 'u1', username: 'admin', role: 'ADMIN', permissions: ['settings:write'] } as never, isAuthenticated: true, isLoading: false });
});

describe('the certificates block', () => {
  it('« Renew » on a covering inventory certificate = the existing RENEW job (certManagerApi.renew), followed', async () => {
    renderIt();
    const renew = await screen.findByTestId('cert-renew');
    await waitFor(() => expect(renew).not.toBeDisabled());
    fireEvent.click(renew);
    await waitFor(() => expect(api.renew).toHaveBeenCalledWith('c1'));
    expect(screen.getByRole('link', { name: '*.example.net' })).toHaveAttribute('href', '/certificates/c1');
  });

  it('no « isolated » blocker any more (every inventory certificate is CentralDispatch\'s): a stale custody field does not block Renew', async () => {
    renderIt(view({}, [cert({ custody: 'ISOLATED' })]));
    const renew = await screen.findByTestId('cert-renew');
    await waitFor(() => expect(renew).not.toBeDisabled());
    expect(renew).not.toHaveAttribute('title', 'actions.blocked.isolated');
    fireEvent.click(renew);
    await waitFor(() => expect(api.renew).toHaveBeenCalledWith('c1'));
  });

  it('the served certificate is re-checked live through the domain tab\'s route; the ACME logs load only when opened', async () => {
    renderIt();
    await waitFor(() => expect(api.live).toHaveBeenCalledWith('d1'));
    expect(api.logs).not.toHaveBeenCalled();
    const summary = screen.getByText('house.cert.acmeLogs');
    (summary.parentElement as HTMLDetailsElement).open = true;
    fireEvent(summary.parentElement!, new Event('toggle'));
    await waitFor(() => expect(api.logs).toHaveBeenCalledWith('d1'));
  });

  it('lot IA-0b: reached through #acme-logs (the certificate page\'s link) → the ACME logs land UNFOLDED and load', async () => {
    renderIt(view(), '/certificates/domain/d1?tab=certificate#acme-logs');
    expect(await screen.findByTestId('tls-acme-logs')).toHaveProperty('open', true);
    await waitFor(() => expect(api.logs).toHaveBeenCalledWith('d1'));
  });

  it('lot IA-1a (H2): no TLS → no dead end — « change the type below » brings the user to this tab\'s certificate type', () => {
    const select = document.createElement('select'); select.id = 'tls-cert-type'; document.body.appendChild(select); // the form, below in the same tab
    renderIt(view({ certificateType: 'NONE' }, []));
    fireEvent.click(screen.getByTestId('tls-change-type'));
    expect(document.activeElement).toBe(select);
    select.remove();
  });

  it('no TLS (type « none ») → said, nothing fetched', () => {
    renderIt(view({ certificateType: 'NONE' }, []));
    expect(screen.getByTestId('tls-no-tls')).toBeInTheDocument();
    expect(api.live).not.toHaveBeenCalled();
  });

  it('D3: no certificate served (Traefik default, or never checked and none in the inventory) → « automatic issuance ~15 min », no issue button', async () => {
    const { unmount } = renderIt(view({ certCheckStatus: 'DEFAULT_CERT' }, []));
    expect(screen.getByTestId('tls-auto-issuance')).toHaveTextContent('house.cert.autoIssuance');
    expect(screen.queryByRole('button', { name: /issue|émettre/i })).toBeNull();
    unmount();
    const b = renderIt(view({ certCheckStatus: null }, []));
    expect(screen.getByTestId('tls-auto-issuance')).toBeInTheDocument();
    b.unmount();
    renderIt(view({ certCheckStatus: 'OK' }));
    expect(screen.queryByTestId('tls-auto-issuance')).toBeNull(); // a served certificate: no note
  });

  it('lot IA-4b (C3) — the GLOBAL ACME server in staging is said on the domain (untrusted certificates), linked to the common setting; production: nothing', async () => {
    api.acmeServer = 'https://acme-staging-v02.api.letsencrypt.org/directory';
    const { unmount } = renderIt();
    const banner = await screen.findByTestId('tls-staging-banner');
    expect(banner).toHaveTextContent('house.cert.staging');
    expect(banner.querySelector('a')).toHaveAttribute('href', '/settings/certificates/emission');
    unmount();
    api.acmeServer = 'https://acme-v02.api.letsencrypt.org/directory';
    renderIt();
    await waitFor(() => expect(api.live).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('tls-staging-banner')).toBeNull();
  });
});
