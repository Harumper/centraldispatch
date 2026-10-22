// SPDX-License-Identifier: AGPL-3.0-or-later
/** Split-DNS S3: the LAN ranges of the automatic lan-only allow list are listed, editable and saved with the DNS settings. */
import '../../i18n'; // real locales: the EN strings below come from settings.json
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DnsSettingsSection from './DnsSettingsSection';

const api = vi.hoisted(() => ({
  getSettings: vi.fn(async () => ({ data: { id: 'default', dnsForwarders: ['1.1.1.1'], dnsLocalSuffixes: ['.lan'], localDnsTargetIp: '10.0.60.10', lanRanges: ['10.0.60.0/24', '100.64.0.0/10'] } })),
  updateSettings: vi.fn(async (d: Record<string, unknown>) => ({ data: d })),
}));
vi.mock('../../services/api', () => ({ settingsApi: api }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const renderIt = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><DnsSettingsSection /></QueryClientProvider>
);

describe('DnsSettingsSection — LAN ranges', () => {
  beforeEach(() => { api.updateSettings.mockClear(); });

  it('lists the saved ranges under the LAN ranges editor', async () => {
    renderIt();
    expect(await screen.findByText('10.0.60.0/24')).toBeInTheDocument();
    expect(screen.getByText('100.64.0.0/10')).toBeInTheDocument();
    expect(screen.getByText(/LAN ranges/)).toBeInTheDocument();
  });

  it('adding a range then Save sends lanRanges with the other DNS settings', async () => {
    const user = userEvent.setup();
    renderIt();
    await screen.findByText('10.0.60.0/24');
    const input = screen.getByPlaceholderText(/10\.0\.60\.0\/24/);
    await user.type(input, '192.168.1.0/24{Enter}');
    expect(screen.getByText('192.168.1.0/24')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1));
    expect(api.updateSettings.mock.calls[0][0]).toEqual({
      dnsForwarders: ['1.1.1.1'], dnsLocalSuffixes: ['.lan'], localDnsTargetIp: '10.0.60.10',
      lanRanges: ['10.0.60.0/24', '100.64.0.0/10', '192.168.1.0/24'],
    });
  });

  it('removing a range keeps the others', async () => {
    const user = userEvent.setup();
    renderIt();
    await screen.findByText('10.0.60.0/24');
    await user.click(screen.getByRole('button', { name: 'Remove 100.64.0.0/10' }));
    expect(screen.queryByText('100.64.0.0/10')).toBeNull();
    expect(screen.getByText('10.0.60.0/24')).toBeInTheDocument();
  });

  it('settings socle — two groups (Resolution · Split-DNS / LAN), no second H2 « Internal DNS », the Technitium UI linked from Resolution', async () => {
    renderIt();
    await screen.findByText('10.0.60.0/24');
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Resolution', 'Split-DNS / LAN']);
    expect(screen.getByTestId('technitium-ui-link')).toHaveAttribute('href', expect.stringContaining(':23080'));
    expect(screen.getByLabelText(/Wildcard target IP|target IP/i)).toHaveAttribute('id', 'local-dns-target-ip');
  });

  it('pre-checks said inline (the server stays the judge): a bad suffix refused, the last LAN range removed → said and Save blocked, a bad IP said', async () => {
    const user = userEvent.setup();
    renderIt();
    await screen.findByText('10.0.60.0/24');
    await user.type(document.getElementById('dns-suffixes') as HTMLInputElement, 'home{Enter}');
    expect(screen.getByTestId('dns-suffixes-error')).toBeInTheDocument();
    expect(screen.queryByText('home')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Remove 100.64.0.0/10' }));
    await user.click(screen.getByRole('button', { name: 'Remove 10.0.60.0/24' }));
    expect(screen.getByTestId('dns-lan-ranges-error')).toHaveTextContent('At least one LAN range');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    const ip = document.getElementById('local-dns-target-ip') as HTMLInputElement;
    await user.clear(ip); await user.type(ip, 'not-an-ip');
    expect(screen.getByTestId('local-dns-target-ip-error')).toBeInTheDocument();
    expect(api.updateSettings).not.toHaveBeenCalled();
  });
});
