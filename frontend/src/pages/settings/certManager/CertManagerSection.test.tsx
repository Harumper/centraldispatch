// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot CM: « Renew » writes a job; when the cert-manager has run it, its status comes back (toast + jobs list). Drift → explicit recreate. */
import '../../../i18n';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import CertManagerSection from './CertManagerSection';

const cert = { id: 'cert-1', names: ['shop.example.net', '*.shop.example.net'], directory: 'd', challenge: 'DNS01', custody: 'CENTRAL', consumerId: null, notAfter: new Date(Date.now() + 40 * 86_400_000).toISOString(), renewFailures: 0, lastError: null, nextAttemptAt: null, updatedAt: '' };
const api = vi.hoisted(() => ({
  status: { alive: true, state: { active: true, beatAt: new Date().toISOString(), startedAt: '', driftReason: null as string | null, summary: { issuer: true, directory: 'd', masterTlsSource: 'CD_FILES', managed: 1, valid: 1, expired: 0, nextExpiry: null, failing: [], servedByMaster: {}, pendingJobs: 0 } }, certificates: [] as unknown[], jobs: [] as Array<Record<string, unknown>> },
  renew: vi.fn(async () => ({ id: 'job-1', kind: 'RENEW', status: 'PENDING' })),
  recreate: vi.fn(async () => ({})),
}));
vi.mock('../../../services/api', () => ({ certManagerApi: { getStatus: async () => structuredClone(api.status), renew: api.renew, recreate: api.recreate } }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const renderIt = (client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) => ({ client, ...render(<QueryClientProvider client={client}><CertManagerSection /></QueryClientProvider>) });

describe('CertManagerSection (lot CM)', () => {
  it('Renew → a RENEW job is written; once the cert-manager ran it, the outcome comes back', async () => {
    api.status.certificates = [cert];
    const { client } = renderIt();
    expect(await screen.findByTestId('cert-manager-status')).toHaveTextContent('Active');
    await userEvent.click(await screen.findByRole('button', { name: /Renew/ }));
    expect(api.renew).toHaveBeenCalledWith('cert-1', expect.anything());
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Renewal requested from the cert-manager'));
    api.status.jobs = [{ id: 'job-1', kind: 'RENEW', status: 'DONE', error: null, requestedBy: 'u', createdAt: new Date().toISOString(), startedAt: null, finishedAt: null }];
    await client.invalidateQueries({ queryKey: ['cert-manager'] });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Certificate renewed'));
    expect(screen.getByTestId('cert-job')).toHaveTextContent('DONE');
  });
  it('a reported drift offers the explicit recreate; a silent cert-manager shows Down and no Renew', async () => {
    api.status.state.driftReason = 'differs';
    const first = renderIt();
    await userEvent.click(await screen.findByRole('button', { name: 'Recreate' }));
    expect(api.recreate).toHaveBeenCalled();
    first.unmount();
    api.status.alive = false;
    renderIt();
    await waitFor(() => expect(screen.getByTestId('cert-manager-status')).toHaveTextContent('Down'));
    expect(screen.getByTestId('cert-row')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Renew/ })).toBeNull();
  });
});
