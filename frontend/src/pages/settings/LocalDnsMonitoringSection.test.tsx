// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings socle — local DNS monitoring: its own save bar, the SAME payload as before, an impossible cron pre-checked. */
import '../../i18n';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LocalDnsMonitoringSection from './LocalDnsMonitoringSection';

const api = vi.hoisted(() => ({
  getSettings: vi.fn(async () => ({ data: { id: 'default', localDnsCheckEnabled: true, localDnsCheckSchedule: '0 4 * * *' } })),
  updateSettings: vi.fn(async (d: Record<string, unknown>) => ({ data: d })),
}));
vi.mock('../../services/api', () => ({ settingsApi: api }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LocalDnsMonitoringSection /></QueryClientProvider>);

describe('LocalDnsMonitoringSection', () => {
  beforeEach(() => api.updateSettings.mockClear());

  it('a switch and the cron in the label/control grid; Save sends ONLY { localDnsCheckEnabled, localDnsCheckSchedule } (unchanged)', async () => {
    const user = userEvent.setup();
    renderIt();
    const sw = await screen.findByRole('switch');
    expect(sw).toBeChecked();
    await user.click(sw);
    const bar = screen.getByTestId('settings-save-bar');
    await user.click(within(bar).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1));
    expect(api.updateSettings.mock.calls[0][0]).toEqual({ localDnsCheckEnabled: false, localDnsCheckSchedule: '0 4 * * *' });
  });

  it('a well-formed but impossible cron (« 99 * * * * ») is said and blocks Save — the server would accept it and silently disable the job', async () => {
    const user = userEvent.setup();
    renderIt();
    const cron = await screen.findByLabelText(/cron/i);
    await user.clear(cron); await user.type(cron, '99 * * * *');
    expect(screen.getByTestId('local-dns-schedule-error')).toBeInTheDocument();
    expect(within(screen.getByTestId('settings-save-bar')).getByRole('button', { name: 'Save' })).toBeDisabled();
  });
});
