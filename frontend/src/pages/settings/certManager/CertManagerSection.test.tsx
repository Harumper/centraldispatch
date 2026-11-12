// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot CM: health, jobs, drift → explicit recreate. Lot UI-1: the certificates are linked (the Certificates view), not listed twice. */
import '../../../i18n';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import CertManagerSection from './CertManagerSection';

const api = vi.hoisted(() => ({
  status: { alive: true, state: { active: true, beatAt: new Date().toISOString(), startedAt: '', driftReason: null as string | null, summary: { issuer: true, directory: 'd', masterTlsSource: 'CD_FILES', managed: 1, valid: 1, expired: 0, nextExpiry: null, failing: [], servedByMaster: {}, pendingJobs: 0 } }, certificates: [] as unknown[], jobs: [] as Array<Record<string, unknown>> },
  recreate: vi.fn(async () => ({})),
}));
vi.mock('../../../services/api', () => ({ certManagerApi: { getStatus: async () => structuredClone(api.status), recreate: api.recreate }, masterTlsApi: { status: () => new Promise(() => {}) } })); // lot UI-2b: MasterTlsPanel has its own suite
import { useAuthStore } from '../../../stores/authStore';
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const renderIt = (client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) => ({ client, ...render(<MemoryRouter><QueryClientProvider client={client}><CertManagerSection /></QueryClientProvider></MemoryRouter>) });

describe('CertManagerSection (lot CM)', () => {
  it('the certificates are a link to the Certificates view (no second list here), the jobs stay', async () => {
    api.status.certificates = [{ id: 'cert-1' }, { id: 'cert-2' }];
    api.status.jobs = [{ id: 'job-1', kind: 'RENEW', status: 'DONE', error: null, requestedBy: 'u', createdAt: new Date().toISOString(), startedAt: null, finishedAt: null }];
    renderIt();
    expect(await screen.findByTestId('cert-manager-status')).toHaveTextContent('Active');
    await waitFor(() => expect(screen.getByTestId('cert-inventory-link')).toHaveTextContent('See the 2 certificates in the Certificates view'));
    expect(screen.getByTestId('cert-inventory-link')).toHaveAttribute('href', '/certificates');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByTestId('cert-job')).toHaveTextContent('Done');
    expect(screen.getByTestId('cert-job')).toHaveTextContent('Renewal');
    // settings socle: the counters are StatTiles — the failing one still opens the failing certificates
    expect(screen.getByTestId('stat-managed')).toHaveTextContent('1/1');
    expect(screen.getByTestId('stat-failing')).toHaveAttribute('href', '/certificates?state=FAILING');
  });
  it('a recorded failure shows the shared engine alert with its reason and the explicit recreate; a silent cert-manager shows Down', async () => {
    useAuthStore.setState({ user: { id: 'u', role: 'ADMIN', permissions: ['settings:read', 'settings:write'] } as never });
    api.status.state.driftReason = 'cd-certs not brought in line with the API: Conflict';
    const first = renderIt();
    expect(await screen.findByTestId('cert-engine-alert-detail')).toHaveTextContent(/Conflict/);
    expect(screen.queryByRole('link', { name: /Engine settings/ })).toBeNull(); // already in the engine settings
    await userEvent.click(screen.getByRole('button', { name: 'Recreate' }));
    expect(api.recreate).toHaveBeenCalled();
    first.unmount();
    api.status.alive = false;
    renderIt();
    await waitFor(() => expect(screen.getByTestId('cert-manager-status')).toHaveTextContent('Down'));
    expect(screen.getByTestId('cert-manager-status')).toHaveClass('badge-danger');
  });
});
