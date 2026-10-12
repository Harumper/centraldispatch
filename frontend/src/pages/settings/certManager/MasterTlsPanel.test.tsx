// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-2b — the Master's TLS source: the preflight shown before acting; a refusal (staging where
 * production is expected, Master HA on) shown with the server's reason; enable confirmed explicitly
 * with the snapshot / smoke-test reminder, then the job followed; the import previewed, then run, its
 * counts shown; reserved to an administrator — any other role is told so.
 */
import '../../../i18n';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '../../../stores/authStore';
import MasterTlsPanel from './MasterTlsPanel';
import type { MasterTlsStatus } from '../../../services/certManagerApi';

const api = vi.hoisted(() => ({ status: vi.fn(), enable: vi.fn(), disable: vi.fn(), importPreview: vi.fn(), importAcme: vi.fn(), getJob: vi.fn() }));
vi.mock('../../../services/api', () => ({ masterTlsApi: { status: api.status, enable: api.enable, disable: api.disable, importPreview: api.importPreview, importAcme: api.importAcme }, certManagerApi: { getJob: api.getJob } }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const STAGING = 'CERTS_ACME_DIRECTORY is Let\'s Encrypt STAGING while this deployment issues from production — set CERTS_ACME_DIRECTORY=production';
const pf = { ok: true, issuerOn: true, directory: 'https://acme-v02.api.letsencrypt.org/directory', production: true, directoryRefused: null, required: 4, served: 2, uncovered: [], expiringSoon: [] };
const status = (over: Partial<MasterTlsStatus> = {}): MasterTlsStatus => ({ masterTlsSource: 'TRAEFIK_ACME', preflight: pf, enable: null, disable: { code: 'ALREADY', refused: 'already' }, lastJob: null, ...over });
const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MasterTlsPanel /></QueryClientProvider>);
const as = (role: string) => useAuthStore.setState({ user: { id: 'u', email: 'a@b.c', role, permissions: ['settings:read', 'settings:write'] } } as never);

describe('MasterTlsPanel (lot UI-2b)', () => {
  beforeEach(() => { vi.clearAllMocks(); as('ADMIN'); });

  it('a non-admin reads the source and the preflight, and is told the switch and the import are reserved — no action offered', async () => {
    as('OPERATOR');
    api.status.mockResolvedValue(status());
    renderIt();
    expect(await screen.findByTestId('master-admin-only')).toHaveTextContent('reserved to administrators');
    expect(screen.getByTestId('master-preflight')).toHaveTextContent('2 served certificate(s) for 4 name(s)');
    expect(screen.queryByTestId('master-enable')).toBeNull();
    expect(screen.queryByTestId('acme-import')).toBeNull();
  });

  it('staging where production is expected: the preflight and the refusal carry the guard\'s text; the switch is not offered', async () => {
    api.status.mockResolvedValue(status({ preflight: { ...pf, ok: false, production: false, directoryRefused: STAGING }, enable: { code: 'STAGING_REFUSED', refused: STAGING } }));
    renderIt();
    expect(await screen.findByTestId('switch-refused')).toHaveTextContent(`Refused: ${STAGING}`);
    expect(screen.getByTestId('preflight-directory-refused')).toHaveTextContent(STAGING);
    expect(screen.getByTestId('master-enable')).toBeDisabled();
  });

  it('enable: explicit confirmation with its steps and the snapshot / smoke-test reminder, then the job followed to its end', async () => {
    api.status.mockResolvedValue(status());
    api.enable.mockResolvedValue({ id: 'j1', kind: 'MASTER_ENABLE', status: 'PENDING' });
    api.getJob.mockResolvedValue({ id: 'j1', kind: 'MASTER_ENABLE', status: 'DONE', result: { steps: ['master: recreated on CD_FILES'] } });
    renderIt();
    await userEvent.click(await screen.findByTestId('master-enable'));
    expect(api.enable).not.toHaveBeenCalled();
    const dialog = screen.getByTestId('confirm-enable');
    expect(dialog).toHaveTextContent('The Master is recreated');
    expect(screen.getByTestId('discipline-reminder')).toHaveTextContent('Machine snapshot taken?');
    expect(screen.getByTestId('discipline-reminder')).toHaveTextContent('OVH / Let\'s Encrypt staging smoke test passed?');
    expect(screen.getByTestId('discipline-reminder')).toHaveTextContent('it does not check them');
    await userEvent.click(screen.getByRole('button', { name: 'Switch now' }));
    expect(api.enable).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByTestId('job-status')).toHaveTextContent('Done'));
    expect(screen.getByTestId('switch-steps')).toHaveTextContent('master: recreated on CD_FILES');
  });

  it('disable with Master HA on: refused with the HA guard\'s reason; no reminder on the rollback', async () => {
    const ha = 'Master HA is on (2 replicas): run `masterHa disable` first';
    api.status.mockResolvedValue(status({ masterTlsSource: 'CD_FILES', enable: { code: 'ALREADY', refused: 'already' }, disable: { code: 'HA_ACTIVE', refused: ha } }));
    renderIt();
    expect(await screen.findByTestId('switch-refused')).toHaveTextContent(ha);
    expect(screen.getByTestId('master-disable')).toBeDisabled();
    expect(screen.queryByTestId('master-preflight')).toBeNull();
    expect(screen.queryByTestId('discipline-reminder')).toBeNull();
  });

  it('import: previewed (counts, skipped and why), confirmed, then run — the imported / skipped counts shown', async () => {
    api.status.mockResolvedValue(status());
    const summary = { applied: false, files: ['/x/acme.json'], imported: [{ names: ['a.example.net'], notAfter: '', resolver: 'le' }, { names: ['b.example.net'], notAfter: '', resolver: 'le' }], skipped: [{ what: 'c.example.net', reason: 'a newer or identical certificate is already stored' }], inRenewalWindow: [], directoryMismatch: null };
    api.importPreview.mockResolvedValue(summary);
    api.importAcme.mockResolvedValue({ id: 'j2', kind: 'ACME_IMPORT', status: 'PENDING' });
    api.getJob.mockResolvedValue({ id: 'j2', kind: 'ACME_IMPORT', status: 'DONE', result: { ...summary, applied: true } });
    renderIt();
    await userEvent.click(await screen.findByRole('button', { name: 'Preview the import' }));
    expect(await screen.findByTestId('import-preview')).toHaveTextContent('2 certificates to import · 1 skipped');
    expect(screen.getByTestId('import-preview')).toHaveTextContent('c.example.net — a newer or identical certificate is already stored');
    await userEvent.click(screen.getByRole('button', { name: 'Import 2 certificates…' }));
    expect(screen.getByTestId('confirm-import')).toHaveTextContent('no Let\'s Encrypt call');
    await userEvent.click(screen.getByRole('button', { name: 'Import' }));
    expect(api.importAcme).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId('import-result')).toHaveTextContent('2 certificates imported · 1 skipped');
  });
});
