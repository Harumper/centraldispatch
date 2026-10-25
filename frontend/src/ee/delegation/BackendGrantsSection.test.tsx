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

const api = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), toDelegates: vi.fn(), list: vi.fn(), getInstances: vi.fn() }));
vi.mock('./delegationApi', () => ({ backendGrantsApi: { get: api.get, set: api.set, toDelegates: api.toDelegates } }));
vi.mock('../../services/api', () => ({ backendApi: { list: api.list }, traefikApi: { getInstances: api.getInstances } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
const { default: BackendGrantsSection } = await import('./BackendGrantsSection');

const BACKENDS = [
  { id: 'b1', name: 'nas', host: '10.0.0.5' }, { id: 'b2', name: 'legacy', host: 'old.lan' }, { id: 'b3', name: 'web', host: '10.0.0.7' },
];
const renderIt = async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><BackendGrantsSection userId="op1" /></QueryClientProvider>);
  await waitFor(() => { expect(api.get).toHaveBeenCalled(); expect(api.list).toHaveBeenCalled(); expect(client.isFetching()).toBe(0); });
};
beforeEach(async () => {
  vi.clearAllMocks(); await i18n.changeLanguage('en');
  api.list.mockResolvedValue({ data: BACKENDS }); api.getInstances.mockResolvedValue({ data: [{ id: 'd1', name: 'disp-a', role: 'DISPATCHER' }] });
  api.get.mockResolvedValue({ canCreateBackends: false, holders: { b1: 1, b2: 2 }, grants: [
    { backendId: 'b1', name: 'nas', host: '10.0.0.5', mode: 'PORT_SCOPED', portStart: 9000, portEnd: 9009, hostIsName: false },
    { backendId: 'b2', name: 'legacy', host: 'old.lan', mode: 'FULL', portStart: null, portEnd: null, hostIsName: true },
  ] });
  api.set.mockImplementation(async (_u: string, body: unknown) => body);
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
    await userEvent.click(screen.getByRole('button', { name: 'Grant' }));
    const added = screen.getAllByTestId('backend-grant-row')[2];
    expect(within(added).getByRole('combobox', { name: 'Mode' })).toHaveValue('LOCKED');
    expect(within(added).queryByRole('spinbutton')).toBeNull();
    await userEvent.click(screen.getByTestId('grant-can-create'));
    await userEvent.click(screen.getByRole('button', { name: 'Save access' }));
    await waitFor(() => expect(api.set).toHaveBeenCalledWith('op1', { canCreateBackends: true, grants: [
      { backendId: 'b1', mode: 'PORT_SCOPED', portStart: 9000, portEnd: 9009 }, { backendId: 'b2', mode: 'FULL' }, { backendId: 'b3', mode: 'LOCKED' },
    ] }));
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
});
