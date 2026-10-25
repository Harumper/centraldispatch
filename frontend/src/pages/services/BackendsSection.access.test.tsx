// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * P1 v2 — a scoped operator's service form, as its backend access says: a LOCKED backend's row is kept exactly as it is
 * (no field, no remove — the server refuses any change), a PORT_SCOPED one's port is bounded to its range (out of it:
 * flagged), and the save sends the locked junction untouched. The read view shows the padlock / the range.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import BackendsSection from './BackendsSection';
import type { Service } from '../../types/models';

const LOCK = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', host: '10.0.0.5', name: 'nas', access: { mode: 'LOCKED', portStart: null, portEnd: null } };
const PORT = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', host: '10.0.0.6', name: 'shared', access: { mode: 'PORT_SCOPED', portStart: 9000, portEnd: 9009 } };
const api = vi.hoisted(() => ({ updateService: vi.fn(async (_id: string, data: Record<string, unknown>) => ({ data })) }));
vi.mock('../../services/api', () => ({
  serviceApi: { updateService: api.updateService },
  backendApi: { list: async () => ({ data: [LOCK, PORT] }), get: async () => ({ data: LOCK }) },
  trustAnchorApi: { list: async () => [] },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, d?: unknown) => (typeof d === 'string' ? d : k) }) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../hooks/useConfirm', () => ({ useConfirm: () => async () => true }));

const service = {
  id: 'svc-1', name: 'alpha', type: 'HTTP', tags: [], loadBalancer: true, lbStrategy: 'ROUND_ROBIN', lbHealthPath: null, status: 'ONLINE', routes: [],
  backends: [
    { id: 'j1', backendId: LOCK.id, port: 80, protocol: 'http', weight: 1, healthy: true, backend: LOCK },
    { id: 'j2', backendId: PORT.id, port: 9000, protocol: 'http', weight: 1, healthy: true, backend: PORT },
  ],
} as unknown as Service;

const renderIt = async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><MemoryRouter><BackendsSection service={service} onRefresh={() => {}} /></MemoryRouter></QueryClientProvider>);
  await waitFor(() => expect(screen.getAllByTestId('backend-access')).toHaveLength(2)); // the access query has landed
};
beforeEach(() => api.updateService.mockClear());

describe('BackendsSection — a scoped operator\'s access', () => {
  it('read view: the padlock on the locked backend, the range on the port-scoped one', async () => {
    await renderIt();
    expect(screen.getAllByTestId('backend-access').map((b) => b.getAttribute('data-mode'))).toEqual(['LOCKED', 'PORT_SCOPED']);
  });

  it('edit: the locked row has no field and no remove; the port-scoped port is bounded and flagged out of range; save keeps the locked junction', async () => {
    await renderIt();
    await userEvent.click(screen.getByRole('button', { name: 'common:edit' }));
    const locked = screen.getByTestId('backend-row-locked');
    expect(within(locked).queryByRole('spinbutton')).toBeNull();
    expect(within(locked).queryByRole('button')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'services:backends.removeRow' })).toHaveLength(1);
    const port = screen.getByDisplayValue('9000');
    expect([port.getAttribute('min'), port.getAttribute('max')]).toEqual(['9000', '9009']);
    fireEvent.change(port, { target: { value: '9100' } });
    expect(port).toHaveAttribute('aria-invalid', 'true');
    fireEvent.change(port, { target: { value: '9005' } });
    expect(port).not.toHaveAttribute('aria-invalid');
    await userEvent.click(screen.getByRole('button', { name: 'common:save' }));
    await waitFor(() => expect(api.updateService).toHaveBeenCalled());
    const sent = (api.updateService.mock.calls[0][1] as { backends: Array<{ backendId: string; port: number }> }).backends;
    expect(sent.map((b) => [b.backendId, b.port])).toEqual([[LOCK.id, 80], [PORT.id, 9005]]);
  });
});
