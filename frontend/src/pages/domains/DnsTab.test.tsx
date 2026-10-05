// SPDX-License-Identifier: AGPL-3.0-or-later
/** Split-DNS S5: the DNS tab is a toggled "internal resolution" section — discreet without a zone, deployed with one. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConfirmProvider } from '../../components/ConfirmModal';
import DnsTab from './DnsTab';
import '../../i18n'; // real resources: the EN strings asserted below must resolve
import type { Domain } from '../../types';

const api = vi.hoisted(() => ({
  checkLocal: vi.fn(async () => ({ data: { exists: false } })),
  listAllRecords: vi.fn(async () => ({ data: [{ name: '*.lab.example.fr', type: 'A', ttl: 300, rData: { ipAddress: '10.0.60.10' } }] })),
  setupLocal: vi.fn(async () => ({ data: { success: true } })),
  removeLocal: vi.fn(async () => ({ data: { success: true } })),
  getSettings: vi.fn(async () => ({ data: { localDnsTargetIp: '10.0.60.10' } })),
}));
vi.mock('../../services/api', () => ({
  dnsApi: { checkLocal: api.checkLocal, listAllRecords: api.listAllRecords, setupLocal: api.setupLocal, removeLocal: api.removeLocal, addRecord: vi.fn(), deleteRecord: vi.fn() },
  settingsApi: { getSettings: api.getSettings },
}));
vi.mock('./TxtBlockerPanel', () => ({ default: () => <div data-testid="txt-blocker" /> }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const domain = { id: 'd1', name: 'lab.example.fr' } as unknown as Domain;
const renderIt = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ConfirmProvider><DnsTab domain={domain} /></ConfirmProvider></QueryClientProvider>
);

describe('DnsTab toggle', () => {
  beforeEach(() => { api.checkLocal.mockReset(); api.setupLocal.mockClear(); });

  it('no zone → toggle off, section discreet (no setup form, no blocker, no records); toggling on reveals the setup form and Setup creates the zone', async () => {
    api.checkLocal.mockResolvedValue({ data: { exists: false } });
    renderIt();
    const sw = await screen.findByRole('switch', { name: 'Internal resolution (local DNS)' });
    await waitFor(() => expect(api.checkLocal).toHaveBeenCalled());
    expect(sw).not.toBeChecked();
    expect(screen.queryByRole('button', { name: /Setup local resolution/ })).toBeNull();
    expect(screen.queryByTestId('txt-blocker')).toBeNull();
    expect(screen.queryByText('Records')).toBeNull();
    expect(screen.getByText(/Off — this domain is only resolved publicly/)).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(sw);
    expect(sw).toBeChecked();
    const target = await screen.findByLabelText('Target IP') as HTMLInputElement;
    await waitFor(() => expect(target.value).toBe('10.0.60.10')); // S2 default from settings
    await user.click(screen.getByRole('button', { name: /Setup local resolution/ }));
    await waitFor(() => expect(api.setupLocal).toHaveBeenCalledWith('lab.example.fr', '10.0.60.10'));
  });

  it('zone exists → toggle on and deployed: TXT blocker panel (S1) + records; no setup form', async () => {
    api.checkLocal.mockResolvedValue({ data: { exists: true } });
    renderIt();
    const sw = await screen.findByRole('switch', { name: 'Internal resolution (local DNS)' });
    await waitFor(() => expect(sw).toBeChecked());
    expect(await screen.findByTestId('txt-blocker')).toBeInTheDocument();
    expect(await screen.findByText('Records')).toBeInTheDocument();
    expect(await screen.findByText('*.lab.example.fr')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Setup local resolution/ })).toBeNull();
    expect(screen.getByText('This domain is resolved by the internal Technitium DNS.')).toBeInTheDocument();
  });

  it('local-suffix zone → no TXT blocker panel', async () => {
    api.checkLocal.mockResolvedValue({ data: { exists: true, isLocalSuffix: true } as { exists: boolean } });
    renderIt();
    expect(await screen.findByText('Records')).toBeInTheDocument();
    expect(screen.queryByTestId('txt-blocker')).toBeNull();
  });
});
