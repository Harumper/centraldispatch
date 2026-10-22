// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings Lot 1 — each MaintenanceSection instance saves ONLY the fields of the groups it renders (no more global "Save all"). */
import '../../i18n'; // real locales: the EN strings below come from settings.json
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import MaintenanceSection from './MaintenanceSection';
import { pickGroupFields, GROUP_FIELDS, type FormState } from './maintenanceFields';

const SETTINGS = {
  autoBackupEnabled: true, autoBackupSchedule: '0 2 * * *', maxSnapshots: 10,
  localDnsCheckEnabled: true, localDnsCheckSchedule: '0 4 * * *',
  certCheckEnabled: true, certCheckSchedule: '0 5 * * *', certExpiryWarnDays: 14,
  backendProbeEnabled: true, backendProbeFreshDays: 7,
  auditLogRetentionDays: 90, notifLogRetentionDays: 30, archivedServicePurgeDays: 30,
  emergencyAccessDurationMs: 4 * 3_600_000, globalHealthCheckIntervalSec: 60,
};
const api = vi.hoisted(() => ({ getSettings: vi.fn(async () => ({ data: {} })), updateSettings: vi.fn(async (d: Record<string, unknown>) => ({ data: d })) }));
vi.mock('../../services/api', () => ({ settingsApi: api, certManagerApi: { check: vi.fn() } }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

/** Field labels are not wired to their inputs (plain <label> + sibling control), so look the control up under the label's Field. */
const inputFor = (label: string) => screen.getByText(label).parentElement!.querySelector('input') as HTMLInputElement;

const renderIt = (groups: Parameters<typeof MaintenanceSection>[0]['groups']) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MaintenanceSection groups={groups} /></QueryClientProvider>
);

describe('MaintenanceSection — save per tab', () => {
  beforeEach(() => { api.getSettings.mockResolvedValue({ data: SETTINGS }); api.updateSettings.mockClear(); });

  it('pickGroupFields keeps only the fields of the requested groups; groups partition the form', () => {
    const form = SETTINGS as FormState;
    expect(Object.keys(pickGroupFields(form, ['logs', 'emergency', 'health'])).sort()).toEqual(['archivedServicePurgeDays', 'auditLogRetentionDays', 'emergencyAccessDurationMs', 'globalHealthCheckIntervalSec', 'notifLogRetentionDays']);
    expect(pickGroupFields(form, ['localDns'])).toEqual({ localDnsCheckEnabled: true, localDnsCheckSchedule: '0 4 * * *' });
    expect(pickGroupFields(form, ['backendProbe'])).toEqual({ backendProbeEnabled: true, backendProbeFreshDays: 7 }); // Track 2 brique 2-bis
    const all = Object.values(GROUP_FIELDS).flat();
    expect(new Set(all).size).toBe(all.length); // no field in two groups
    expect(all.sort()).toEqual(Object.keys(SETTINGS).sort()); // every field owned by exactly one group
  });

  it('Data tab retentions: changing one and saving posts the logs fields only — backup and split-DNS values are NOT rewritten', async () => {
    const user = userEvent.setup();
    renderIt(['logs']);
    await screen.findByText('Audit logs (days)');
    const audit = inputFor('Audit logs (days)');
    expect(audit.value).toBe('90');
    // Controlled number input whose onChange falls back to the default on '' — set the value in one change event.
    fireEvent.change(audit, { target: { value: '45' } });
    expect(screen.queryByText('Schedule (cron)')).toBeNull(); // no backup / split-DNS fields rendered here
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1));
    expect(api.updateSettings.mock.calls[0][0]).toEqual({
      auditLogRetentionDays: 45, notifLogRetentionDays: 30, archivedServicePurgeDays: 30,
    });
    const sent = Object.keys(api.updateSettings.mock.calls[0][0]);
    for (const k of ['autoBackupEnabled', 'autoBackupSchedule', 'maxSnapshots', 'localDnsCheckEnabled', 'localDnsCheckSchedule']) expect(sent).not.toContain(k);
  });

  it('DNS tab instance saves only the split-DNS surveillance fields', async () => {
    const user = userEvent.setup();
    renderIt(['localDns']);
    await screen.findByText('Schedule (cron)');
    const cron = inputFor('Schedule (cron)');
    await user.clear(cron); await user.type(cron, '0 5 * * *');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1));
    expect(api.updateSettings.mock.calls[0][0]).toEqual({ localDnsCheckEnabled: true, localDnsCheckSchedule: '0 5 * * *' });
  });

  it('mini-lot cron — an impossible backup cron (the one that took the API down) or certificate-sweep cron is SAID inline and blocks Save; nothing sent', async () => {
    renderIt(['backups', 'certs']);
    await screen.findByTestId('maintenance-backups');
    const backup = document.getElementById('maint-backups-schedule')!;
    fireEvent.change(backup, { target: { value: '99 * * * *' } });
    expect(screen.getByTestId('maint-backups-schedule-error')).toBeInTheDocument();
    const save = within(screen.getByTestId('settings-save-bar')).getAllByRole('button').pop()!;
    expect(save).toBeDisabled();
    fireEvent.change(backup, { target: { value: '0 2 * * *' } });
    fireEvent.change(document.getElementById('maint-certs-schedule')!, { target: { value: '0 25 * * *' } });
    expect(screen.getByTestId('maint-certs-schedule-error')).toBeInTheDocument();
    expect(save).toBeDisabled();
    expect(api.updateSettings).not.toHaveBeenCalled();
  });
});
