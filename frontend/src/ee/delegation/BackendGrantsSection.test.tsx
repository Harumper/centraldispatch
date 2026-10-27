// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * P1 v2-c — the admin section of an operator's granted backends: its grants (mode, range, a NAME host flagged) and its
 * creation flag; adding a backend (locked by default); a port-scoped row without a range blocks the save; saving sends
 * the whole set as the API expects; the shortcut grants a backend to a container's operators.
 * Every test waits until the queries have settled (lot C5 method) before acting.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n from '../../i18n';

const api = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), toDelegates: vi.fn(), suggestions: vi.fn(), list: vi.fn(), getInstances: vi.fn() }));
vi.mock('./delegationApi', () => ({ backendGrantsApi: { get: api.get, set: api.set, toDelegates: api.toDelegates, suggestions: api.suggestions } }));
vi.mock('../../services/api', () => ({ backendApi: { list: api.list }, traefikApi: { getInstances: api.getInstances } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
const { default: BackendGrantsSection } = await import('./BackendGrantsSection');

const BACKENDS = [
  { id: 'b1', name: 'nas', host: '10.0.0.5' }, { id: 'b2', name: 'legacy', host: 'old.lan' }, { id: 'b3', name: 'web', host: '10.0.0.7' },
];
const renderIt = async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><BackendGrantsSection userId="op1" /></QueryClientProvider>);
  await waitFor(() => { expect(api.get).toHaveBeenCalled(); expect(api.list).toHaveBeenCalled(); expect(api.suggestions).toHaveBeenCalled(); expect(client.isFetching()).toBe(0); });
};
beforeEach(async () => {
  vi.clearAllMocks(); await i18n.changeLanguage('en');
  api.list.mockResolvedValue({ data: BACKENDS }); api.getInstances.mockResolvedValue({ data: [{ id: 'd1', name: 'disp-a', role: 'DISPATCHER' }] });
  api.get.mockResolvedValue({ canCreateBackends: false, holders: { b1: 1, b2: 2 }, grants: [
    { backendId: 'b1', name: 'nas', host: '10.0.0.5', mode: 'PORT_SCOPED', portStart: 9000, portEnd: 9009, hostIsName: false },
    { backendId: 'b2', name: 'legacy', host: 'old.lan', mode: 'FULL', portStart: null, portEnd: null, hostIsName: true },
  ] });
  api.set.mockImplementation(async (_u: string, body: unknown) => body);
  api.suggestions.mockResolvedValue([]);
});

describe('BackendGrantsSection', () => {
  it('shows each grant with its mode and range; a NAME host is flagged; the creation flag reflects the account', async () => {
    await renderIt();
    const rows = screen.getAllByTestId('backend-grant-row');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByRole('combobox', { name: 'Mode' })).toHaveValue('PORT_SCOPED');
    expect(within(rows[0]).getByRole('spinbutton', { name: 'Start port' })).toHaveValue(9000);
    expect(within(rows[1]).getByTestId('grant-host-name')).toHaveTextContent('DNS name');
    expect(within(rows[0]).queryByTestId('grant-host-name')).toBeNull();
    expect(screen.getByTestId('grant-can-create')).not.toBeChecked();
  });

  it('adds a backend LOCKED by default (no range field); saving sends the whole set and the flag', async () => {
    await renderIt();
    await userEvent.selectOptions(screen.getByTestId('grant-add-select'), 'b3');
    expect(screen.queryByTestId('grant-unsaved')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Add a backend' }));
    expect(screen.getByTestId('grant-unsaved')).toHaveTextContent('Unsaved changes'); // staged, not granted yet
    expect(api.set).not.toHaveBeenCalled();
    const added = screen.getAllByTestId('backend-grant-row')[2];
    expect(within(added).getByRole('combobox', { name: 'Mode' })).toHaveValue('LOCKED');
    expect(within(added).queryByRole('spinbutton')).toBeNull();
    await userEvent.click(screen.getByTestId('grant-can-create'));
    await userEvent.click(screen.getByRole('button', { name: 'Save access' }));
    await waitFor(() => expect(api.set).toHaveBeenCalledWith('op1', { canCreateBackends: true, grants: [
      { backendId: 'b1', mode: 'PORT_SCOPED', portStart: 9000, portEnd: 9009 }, { backendId: 'b2', mode: 'FULL' }, { backendId: 'b3', mode: 'LOCKED' },
    ] }));
  });

  it('H: the modes read as one vocabulary — no « shared » derived from a mode (that word belongs to the proposals)', async () => {
    await renderIt();
    const select = within(screen.getAllByTestId('backend-grant-row')[0]).getByRole('combobox', { name: 'Mode' });
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Admin-managed', 'Port-limited', 'Full control']);
    expect(screen.getByTestId('backend-grants')).not.toHaveTextContent(/shared backend/i);
  });

  it('v2-d: a FULL grant of a host other accounts hold gets the « consider a port range » aid; a port-scoped one does not', async () => {
    await renderIt();
    const [scoped, full] = screen.getAllByTestId('backend-grant-row');
    expect(within(full).getByTestId('grant-shared-hint')).toHaveTextContent('already granted to 2 other accounts');
    expect(within(scoped).queryByTestId('grant-shared-hint')).toBeNull();
  });

  it('a port-scoped row without its range blocks the save, with the reason', async () => {
    await renderIt();
    const row = screen.getAllByTestId('backend-grant-row')[0];
    await userEvent.clear(within(row).getByRole('spinbutton', { name: 'Start port' }));
    await userEvent.clear(within(row).getByRole('spinbutton', { name: 'End port' }));
    expect(within(row).getByRole('alert')).toHaveTextContent('A port range is required');
    expect(screen.getByRole('button', { name: 'Save access' })).toBeDisabled();
  });

  it('the shortcut grants a backend to every operator of a container', async () => {
    api.toDelegates.mockResolvedValue({ granted: 2 });
    await renderIt();
    const box = screen.getByTestId('grant-shortcut');
    await userEvent.click(within(box).getByText('Grant a backend to every operator of a container'));
    await waitFor(() => expect(api.getInstances).toHaveBeenCalled());
    await userEvent.selectOptions(within(box).getByRole('combobox', { name: 'Container…' }), 'd1');
    await userEvent.selectOptions(within(box).getByRole('combobox', { name: 'Backend…' }), 'b3');
    await userEvent.type(within(box).getByRole('spinbutton', { name: 'Start port' }), '8000');
    await userEvent.type(within(box).getByRole('spinbutton', { name: 'End port' }), '8010');
    await userEvent.click(within(box).getByRole('button', { name: 'Grant to its operators' }));
    await waitFor(() => expect(api.toDelegates).toHaveBeenCalledWith('d1', { backendId: 'b3', mode: 'PORT_SCOPED', portStart: 8000, portEnd: 8010 }));
  });

  it('proposals: what the perimeter uses, not granted — exclusive → full, shared → locked, preselected; nothing granted until confirmed', async () => {
    api.suggestions.mockResolvedValue([
      { backendId: 'b3', name: 'web', host: '10.0.0.7', exclusive: true, hostIsName: false, suggestedMode: 'FULL', via: ['junction'] },
      { backendId: 'b4', name: 'db', host: 'db.lan', exclusive: false, hostIsName: true, suggestedMode: 'LOCKED', via: ['routeUrl'] },
    ]);
    await renderIt();
    const box = screen.getByTestId('grant-suggestions');
    const rows = within(box).getAllByTestId('backend-grant-row');
    expect(rows.map((r) => within(r).getByTestId('grant-suggestion-kind').textContent)).toEqual(['Exclusive', 'Shared']);
    expect(rows.map((r) => (within(r).getByRole('combobox', { name: 'Mode' }) as HTMLSelectElement).value)).toEqual(['FULL', 'LOCKED']);
    expect(within(rows[1]).getByTestId('grant-host-name')).toBeInTheDocument();
    expect(api.set).not.toHaveBeenCalled();
    await userEvent.click(within(box).getByRole('button', { name: 'Grant all (with these modes)' }));
    await waitFor(() => expect(api.set).toHaveBeenCalledWith('op1', { canCreateBackends: false, grants: [
      { backendId: 'b1', mode: 'PORT_SCOPED', portStart: 9000, portEnd: 9009 }, { backendId: 'b2', mode: 'FULL' },
      { backendId: 'b3', mode: 'FULL' }, { backendId: 'b4', mode: 'LOCKED' },
    ] }));
  });

  it('proposals: one granted alone, with a mode the admin changed (port-scoped + range), through the same PUT', async () => {
    api.suggestions.mockResolvedValue([{ backendId: 'b4', name: 'db', host: '10.0.0.8', exclusive: false, hostIsName: false, suggestedMode: 'LOCKED', via: ['junction'] }]);
    await renderIt();
    const row = within(screen.getByTestId('grant-suggestions')).getByTestId('backend-grant-row');
    await userEvent.selectOptions(within(row).getByRole('combobox', { name: 'Mode' }), 'PORT_SCOPED');
    expect(within(row).getByRole('button', { name: 'Grant' })).toBeDisabled(); // a range is needed first
    await userEvent.type(within(row).getByRole('spinbutton', { name: 'Start port' }), '5000');
    await userEvent.type(within(row).getByRole('spinbutton', { name: 'End port' }), '5010');
    await userEvent.click(within(row).getByRole('button', { name: 'Grant' }));
    await waitFor(() => expect(((g) => g[g.length - 1])((api.set.mock.calls[0][1] as { grants: object[] }).grants)).toEqual({ backendId: 'b4', mode: 'PORT_SCOPED', portStart: 5000, portEnd: 5010 }));
  });

  it('proposals: an empty list says every used backend is granted', async () => {
    await renderIt();
    expect(screen.getByTestId('grant-suggestions-empty')).toHaveTextContent('Every backend used by this perimeter is granted');
  });

  it('proposals: blocked while the list above has unsaved changes (granting reloads it)', async () => {
    api.suggestions.mockResolvedValue([{ backendId: 'b3', name: 'web', host: '10.0.0.7', exclusive: true, hostIsName: false, suggestedMode: 'FULL', via: ['junction'] }]);
    await renderIt();
    await userEvent.click(screen.getByTestId('grant-can-create'));
    const box = screen.getByTestId('grant-suggestions');
    expect(within(box).getByText('Save the changes of the list above first.')).toBeInTheDocument();
    expect(within(box).getByRole('button', { name: 'Grant all (with these modes)' })).toBeDisabled();
  });
});
