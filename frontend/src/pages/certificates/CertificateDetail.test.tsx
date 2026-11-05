// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-1 — a certificate's detail: the failure in front (lastError, next attempt), fingerprint, history,
 * rate limits; the live probe (serial, issuer) only on demand; cran / custody read only for a non-admin;
 * « Renew » kept (the job, followed); « Revoke » greyed with its reason.
 */
import '../../i18n';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuthStore } from '../../stores/authStore';
import CertificateDetail from './CertificateDetail';
import { aDetail } from './certTestData';

const api = vi.hoisted(() => ({
  certificate: vi.fn(), live: vi.fn(), getJob: vi.fn(),
  renew: vi.fn(async () => ({ id: 'job-1', kind: 'RENEW', status: 'PENDING' })),
  status: { alive: true, state: { active: true }, certificates: [], jobs: [] },
}));
vi.mock('../../services/api', () => ({ certManagerApi: { certificate: api.certificate, live: api.live, getJob: api.getJob, renew: api.renew, getStatus: async () => api.status, inventory: async () => [] }, domainApi: { getDomains: async () => ({ data: [] }) } }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const renderIt = () => render(
  <MemoryRouter initialEntries={['/certificates/c1']}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <Routes><Route path="/certificates/:id" element={<CertificateDetail />} /></Routes>
  </QueryClientProvider></MemoryRouter>,
);
const as = (role: string, permissions = ['settings:read', 'settings:write']) => useAuthStore.setState({ user: { id: 'u', email: 'a@b.c', role, permissions } } as never);

describe('CertificateDetail (lot UI-1)', () => {
  beforeEach(() => { vi.clearAllMocks(); api.certificate.mockResolvedValue(aDetail()); as('ADMIN'); });

  it('on the shared detail shell: back button, wrap-safe title with the names, badges under it, bounded width', async () => {
    renderIt();
    const h1 = await screen.findByRole('heading', { level: 1 });
    expect(h1.className).toContain('[overflow-wrap:anywhere]');
    expect(h1.closest('.max-w-5xl')).not.toBeNull();
    expect(screen.getByRole('button', { name: /Certificates/ })).toBeInTheDocument();
    expect(screen.getByTestId('cert-state-badge')).toBeInTheDocument(); // the other badges stay
    expect(screen.queryByTestId('key-location')).toBeNull(); // no key badge: every certificate is CentralDispatch's
  });

  it('identity, fingerprint, history and the remaining rate limits; no failure panel when healthy', async () => {
    renderIt();
    expect(await screen.findByTestId('cert-fingerprint')).toHaveTextContent('AB:CD:EF');
    expect(screen.getByTestId('cert-history')).toHaveTextContent('urn:acme:error:dns');
    expect(screen.getByTestId('cert-rate-limit')).toHaveTextContent('Certificates this week (example.net)');
    expect(screen.getByTestId('cert-rate-limit')).toHaveTextContent('47 / 50');
    expect(screen.queryByTestId('cert-failure')).toBeNull();
  });

  it('a failing renewal is in front: its error and its next attempt', async () => {
    api.certificate.mockResolvedValue(aDetail({ state: 'FAILING', renewFailures: 3, lastError: 'DNS problem: NXDOMAIN', nextAttemptAt: new Date(Date.now() + 3_600_000).toISOString() }));
    renderIt();
    const failure = await screen.findByTestId('cert-failure');
    expect(failure).toHaveTextContent('Renewal failing (3 attempts)');
    expect(failure).toHaveTextContent('DNS problem: NXDOMAIN');
    expect(failure).toHaveTextContent('Next attempt:');
  });

  it('the live probe (serial, issuer) runs only when asked', async () => {
    api.live.mockResolvedValue({ ok: true, hostname: 'shop.example.net', issuer: 'R11', subject: 'shop.example.net', daysRemaining: 80, serialNumber: '04A1B2' });
    renderIt();
    await userEvent.click(await screen.findByTestId('cert-probe'));
    expect(api.live).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId('live-serial')).toHaveTextContent('04A1B2');
    expect(screen.getByText('R11')).toBeInTheDocument();
  });

  it('an administrator gets the way to change cran / custody; anyone else reads it only', async () => {
    const first = renderIt();
    expect(await screen.findByTestId('cran-edit-link')).toHaveAttribute('href', '/certificates/domain/d1?tab=termination'); // lot IA-0b: the Termination tab
    expect(screen.getByTestId('cert-acme-logs-link')).toHaveAttribute('href', '/certificates/domain/d1?tab=certificate#acme-logs'); // lot IA-0b: the logs unfolded
    first.unmount();
    as('OPERATOR');
    renderIt();
    expect(await screen.findByTestId('cran-admin-only')).toBeInTheDocument();
    expect(screen.queryByTestId('cran-edit-link')).toBeNull();
  });

  it('« Revoke » is greyed with its reason; « Renew » writes the job and says how it ended', async () => {
    api.getJob.mockResolvedValue({ id: 'job-1', kind: 'RENEW', status: 'DONE', error: null });
    renderIt();
    const revoke = await screen.findByTestId('cert-revoke');
    expect(revoke).toBeDisabled();
    expect(screen.getAllByText('Revocation is not supported by the socle.').length).toBeGreaterThan(0);
    await userEvent.click(await screen.findByTestId('cert-renew'));
    expect(api.renew).toHaveBeenCalledWith('c1');
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Certificate renewed'));
    expect(await screen.findByTestId('job-status')).toHaveTextContent('Done'); // lot UI-2a: the job's state stays in view
  });

  it('« Renew »: no « key isolated » blocker any more (every certificate is CentralDispatch\'s); absent for an account that may not write the job', async () => {
    api.certificate.mockResolvedValue(aDetail({ custody: 'ISOLATED' })); // a stale custody field
    const first = renderIt();
    await screen.findByTestId('cert-renew');
    expect(screen.queryByText(/Key isolated on the machine/)).toBeNull();
    first.unmount();
    api.certificate.mockResolvedValue(aDetail());
    as('VIEWER', ['settings:read']);
    renderIt();
    await screen.findByTestId('cran-admin-only');
    expect(screen.queryByTestId('cert-renew')).toBeNull();
  });
});
