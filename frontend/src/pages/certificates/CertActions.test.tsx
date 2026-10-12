// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-2a — the inventory's actions: each one the right job, its state followed in view (requested →
 * running → done / failed); a refusal (staging where production is expected, names outside CD's
 * domains) shown with the server's reason; blocked with its reason while the cert-manager is down;
 * absent for an account that may not write jobs. The re-check runs the probe sweep and shows its count.
 */
import '../../i18n';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '../../stores/authStore';
import CertActions from './CertActions';
import type { CertManagerStatus } from '../../services/certManagerApi';

const api = vi.hoisted(() => ({ issue: vi.fn(), issueMissing: vi.fn(), getJob: vi.fn(), check: vi.fn() }));
vi.mock('../../services/api', () => ({ certManagerApi: api }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const up = { alive: true, state: { active: true }, certificates: [], jobs: [] } as unknown as CertManagerStatus;
const renderIt = (status: CertManagerStatus | undefined = up) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CertActions status={status} /></QueryClientProvider>);
const as = (permissions: string[]) => useAuthStore.setState({ user: { id: 'u', email: 'a@b.c', role: 'OPERATOR', permissions } } as never);
const refusal = (error: string) => Object.assign(new Error('409'), { response: { status: 409, data: { error } } });

describe('CertActions (lot UI-2a)', () => {
  beforeEach(() => { vi.clearAllMocks(); as(['settings:read', 'settings:write']); });

  it('« Issue the missing ones » → an ISSUE_MISSING job, followed: requested → running → done', async () => {
    api.issueMissing.mockResolvedValue({ id: 'j1', kind: 'ISSUE_MISSING', status: 'PENDING' });
    api.getJob.mockResolvedValueOnce({ id: 'j1', kind: 'ISSUE_MISSING', status: 'RUNNING' }).mockResolvedValue({ id: 'j1', kind: 'ISSUE_MISSING', status: 'DONE' });
    renderIt();
    await userEvent.click(screen.getByRole('button', { name: /Issue the missing ones/ }));
    expect(api.issueMissing).toHaveBeenCalled();
    expect(await screen.findByTestId('job-status')).toHaveTextContent('Running');
    await waitFor(() => expect(screen.getByTestId('job-status')).toHaveTextContent('Done'), { timeout: 5000 });
  });

  it('a failed job shows its reason', async () => {
    api.issueMissing.mockResolvedValue({ id: 'j2', kind: 'ISSUE_MISSING', status: 'PENDING' });
    api.getJob.mockResolvedValue({ id: 'j2', kind: 'ISSUE_MISSING', status: 'FAILED', error: 'DNS problem: NXDOMAIN' });
    renderIt();
    await userEvent.click(screen.getByRole('button', { name: /Issue the missing ones/ }));
    await waitFor(() => expect(screen.getByTestId('job-status')).toHaveTextContent('Failed'));
    expect(screen.getByTestId('job-status')).toHaveTextContent('DNS problem: NXDOMAIN');
  });

  it('a refused request (staging where production is expected) says why — no job followed', async () => {
    api.issueMissing.mockRejectedValue(refusal('CERTS_ACME_DIRECTORY is Let\'s Encrypt STAGING while this deployment issues from production'));
    renderIt();
    await userEvent.click(screen.getByRole('button', { name: /Issue the missing ones/ }));
    expect(await screen.findByTestId('action-refused')).toHaveTextContent('Refused: CERTS_ACME_DIRECTORY is Let\'s Encrypt STAGING');
    expect(api.getJob).not.toHaveBeenCalled();
  });

  it('« Issue… » → an ISSUE job for the names typed, with the chosen challenge; a foreign name is refused with the reason', async () => {
    api.issue.mockRejectedValueOnce(refusal('not under a CentralDispatch domain: evil.example')).mockResolvedValue({ id: 'j3', kind: 'ISSUE', status: 'PENDING' });
    api.getJob.mockResolvedValue({ id: 'j3', kind: 'ISSUE', status: 'DONE' });
    renderIt();
    await userEvent.click(screen.getByRole('button', { name: /Issue…/ }));
    await userEvent.type(screen.getByLabelText(/Names to cover/), 'evil.example');
    await userEvent.click(screen.getByRole('button', { name: 'Issue (1 name)' }));
    expect(await screen.findByTestId('action-refused')).toHaveTextContent('not under a CentralDispatch domain: evil.example');
    await userEvent.clear(screen.getByLabelText(/Names to cover/));
    await userEvent.type(screen.getByLabelText(/Names to cover/), '*.shop.example.net, shop.example.net');
    await userEvent.selectOptions(screen.getByLabelText('Mode'), 'DNS01');
    await userEvent.click(screen.getByRole('button', { name: 'Issue (2 names)' }));
    expect(api.issue).toHaveBeenLastCalledWith(['*.shop.example.net', 'shop.example.net'], 'DNS01');
    await waitFor(() => expect(screen.getByTestId('job-status')).toHaveTextContent('Done'));
  });

  it('the cert-manager down: issuing actions blocked WITH the reason; the re-check still runs and shows its count', async () => {
    api.check.mockResolvedValue({ checked: 3, statuses: { OK: 2, EXPIRING: 1 }, notified: 0 });
    renderIt({ ...up, alive: false });
    expect(screen.getByRole('button', { name: /Issue the missing ones/ })).toBeDisabled();
    expect(screen.getByTestId('actions-blocked')).toHaveTextContent('not responding');
    await userEvent.click(screen.getByTestId('cert-recheck'));
    expect(await screen.findByTestId('check-result')).toHaveTextContent('3 domains checked, 2 OK');
  });

  it('an account that may not write jobs sees no action', () => {
    as(['settings:read']);
    const { container } = renderIt();
    expect(container).toBeEmptyDOMElement();
  });
});
