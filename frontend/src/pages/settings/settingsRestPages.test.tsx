// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings socle (rest of the settings) — the pages moved onto the shared primitives keep their routes and payloads:
 * container updates save each control on change with its one-field payload; snapshots create at the chosen level; the
 * import preview calls the same API and shows its counts as token tiles.
 */
import '../../i18n';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ConfirmProvider } from '../../components/ConfirmModal';
import ContainerUpdatesSection from './ContainerUpdatesSection';
import SnapshotsSection from './SnapshotsSection';
import ImportExportSection from './ImportExportSection';

const api = vi.hoisted(() => ({
  getConfig: vi.fn(async () => ({ data: { enabled: false, autoUpdate: false, checkSchedule: '0 */6 * * *', notifyOnAvailable: true, notifyOnUpdate: true, notifyOnFailure: true } })),
  getStatus: vi.fn(async () => ({ data: { pendingUpdates: 2, pendingInstances: [], config: {} } })),
  getSchedules: vi.fn(async () => ({ data: [{ value: '0 */6 * * *', label: 'Every 6 h' }, { value: '0 3 * * *', label: 'Daily 3am' }] })),
  updateConfig: vi.fn(async () => ({ data: {} })),
  checkAll: vi.fn(), list: vi.fn(async () => ({ data: [] })), create: vi.fn(async () => ({ data: {} })),
  preview: vi.fn(async () => ({ data: { summary: { domainsCreated: 2, servicesCreated: 1, routesCreated: 3, skipped: 1 }, details: {} } })),
}));
vi.mock('../../services/api', () => ({
  containerUpdatesApi: { getConfig: api.getConfig, getStatus: api.getStatus, getSchedules: api.getSchedules, updateConfig: api.updateConfig, checkAll: api.checkAll },
  snapshotApi: { list: api.list, create: api.create, restore: vi.fn(), delete: vi.fn(), upload: vi.fn(), downloadUrl: (n: string) => n },
  traefikApi: { getInstances: async () => ({ data: [] }) },
  importApi: { preview: api.preview, previewJson: api.preview, diff: vi.fn(), import: vi.fn(), importJson: vi.fn() },
  exportApi: { export: vi.fn() },
}));
vi.mock('./useAutoUpdatesRun', () => ({ useAutoUpdatesRun: () => ({ mutate: vi.fn(), isPending: false, progressLabel: null }) }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ConfirmProvider><MemoryRouter>{ui}</MemoryRouter></ConfirmProvider></QueryClientProvider>);

describe('the rest of the settings on the socle', () => {
  beforeEach(() => vi.clearAllMocks());

  it('container updates: sections with ONE heading level; each control saves on change with its one-field payload (unchanged); pending updates in a token badge', async () => {
    const user = userEvent.setup();
    wrap(<ContainerUpdatesSection />);
    const sw = await screen.findByRole('switch', { name: /checking/i });
    await user.click(sw);
    await waitFor(() => expect(api.updateConfig).toHaveBeenCalledWith({ enabled: true }));
    await user.selectOptions(screen.getByLabelText(/schedule/i), '0 3 * * *');
    await waitFor(() => expect(api.updateConfig).toHaveBeenLastCalledWith({ checkSchedule: '0 3 * * *' }));
    expect(screen.getByTestId('updates-pending')).toHaveClass('badge-warning');
    expect(document.body.innerHTML).not.toMatch(/text-green-400|bg-green-500|text-yellow-400|bg-amber-600|text-blue-400/);
    for (const h of screen.getAllByRole('heading')) expect(h.tagName).toBe('H2');
  });

  it('snapshots: a SettingsSection; create sends the chosen level (unchanged)', async () => {
    const user = userEvent.setup();
    wrap(<SnapshotsSection />);
    const section = await screen.findByTestId('snapshots');
    await user.selectOptions(within(section).getByRole('combobox'), 'config');
    await user.click(within(section).getByRole('button', { name: /Create/ }));
    await waitFor(() => expect(api.create).toHaveBeenCalledWith('config'));
  });

  it('import: real labels in the grid, the preview calls the same API, its counts as token tiles (no raw blue / purple)', async () => {
    const user = userEvent.setup();
    wrap(<ImportExportSection />);
    await user.type(await screen.findByLabelText(/config/i), 'http: x');
    await user.click(screen.getByRole('button', { name: /Preview/ }));
    const preview = await screen.findByTestId('import-preview');
    expect(api.preview).toHaveBeenCalledWith('http: x', null);
    expect(within(preview).getByTestId('stat-routes')).toHaveTextContent('3');
    expect(within(preview).getByTestId('stat-skipped').querySelector('.text-warning')).not.toBeNull();
    expect(preview.innerHTML).not.toMatch(/text-blue-400|text-purple-400|text-green-400/);
  });
});
