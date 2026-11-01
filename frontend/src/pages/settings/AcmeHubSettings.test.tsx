// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot 2 ACME: the emission credential is explicit, the hub zone is saved with it, and a change warns about the Master redeploy. */
import '../../i18n'; // real locales: the EN strings below come from settings.json
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import AcmeHubSettings from './AcmeHubSettings';
import type { AppSettings } from '../../types/models';

const api = vi.hoisted(() => ({
  updateSettings: vi.fn(async (d: Record<string, unknown>): Promise<{ data: Record<string, unknown> }> => ({ data: { ...d, zoneVerification: { status: 'ok' } } })),
  getCredentials: vi.fn(async () => ({ data: [{ id: 'c1', name: 'hub', provider: 'OVH', endpoint: 'ovh-eu' }, { id: 'c2', name: 'frere', provider: 'OVH', endpoint: 'ovh-ca' }, { id: 'c3', name: 'cf-hub', provider: 'CLOUDFLARE', endpoint: null }] })),
  listDomains: vi.fn(async () => ({ data: ['example.net', 'other.fr'] })),
}));
vi.mock('../../services/api', () => ({ settingsApi: { updateSettings: api.updateSettings }, ovhApi: { getCredentials: api.getCredentials, listDomains: api.listDomains } }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

const settings = { acmeCredentialId: 'c1', acmeDelegationZone: 'example.net', acmeChallengeType: 'DNS', dnsProvider: 'OVH' } as unknown as AppSettings;
const renderIt = (s = settings, split?: { hub: number; direct: number; http: number }) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter><AcmeHubSettings appSettings={s} split={split} /></MemoryRouter>
  </QueryClientProvider>
);

/** Settings socle: the section's SaveBar — its Save is the bar's last button. */
const save = () => within(screen.getByTestId('settings-save-bar')).getAllByRole('button').pop()!;

describe('AcmeHubSettings', () => {
  beforeEach(() => { api.updateSettings.mockClear(); toast.mockClear(); toast.success.mockClear(); });

  it('shows the credentials with name + endpoint, the saved zone, no warning while unchanged', async () => {
    renderIt();
    const select = await screen.findByLabelText(/Emission credential/) as HTMLSelectElement;
    await waitFor(() => expect(select.options.length).toBe(4));
    expect(screen.getByText('hub (ovh-eu)')).toBeInTheDocument();
    expect(screen.getByText('cf-hub (Cloudflare)')).toBeInTheDocument(); // L2: a Cloudflare hub is selectable
    expect(select.value).toBe('c1');
    expect(screen.getByLabelText(/Hub zone/)).toHaveValue('example.net');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(save()).toBeDisabled();
  });

  it('changing the credential warns about the Master redeploy and saves both fields', async () => {
    renderIt();
    const select = await screen.findByLabelText(/Emission credential/);
    await waitFor(() => expect((select as HTMLSelectElement).options.length).toBe(4));
    await userEvent.selectOptions(select, 'c2');
    expect(screen.getByRole('alert')).toHaveTextContent(/redeployed/);
    await userEvent.click(save());
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledWith({ acmeCredentialId: 'c2', acmeDelegationZone: 'example.net' }));
    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/redeploy the Master/));
  });

  it('an unverified zone (OVH unreachable) is saved but surfaced as a warning toast', async () => {
    api.updateSettings.mockResolvedValueOnce({ data: { zoneVerification: { status: 'unverified', reason: 'timeout' } } });
    renderIt();
    const zone = await screen.findByLabelText(/Hub zone/);
    await userEvent.clear(zone);
    await userEvent.type(zone, 'other.fr');
    await userEvent.click(save());
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/could not be verified.*timeout/), expect.anything()));
  });

  it('lot IA-4a (C1) — the help says the REAL split (hub vs direct), never « every domain »', async () => {
    renderIt(settings, { hub: 3, direct: 2, http: 1 });
    expect(await screen.findByTestId('acme-hub-split')).toHaveTextContent('under DNS delegation to the hub (3); 2 in direct issuance use their own credential');
    expect(screen.getByTestId('acme-hub-settings')).not.toHaveTextContent(/every domain/i);
  });

  it('lot IA-4a (B5) — no hub while domains issue directly: a warning with the Master\'s Traefik ACME, an information with CD\'s files; nothing with a hub', async () => {
    const noHub = { ...settings, acmeCredentialId: null, acmeDelegationZone: '' } as unknown as AppSettings;
    const split = { hub: 0, direct: 2, http: 0 };
    let r = renderIt({ ...noHub, masterTlsSource: 'TRAEFIK_ACME' } as AppSettings, split);
    expect(await screen.findByTestId('acme-no-hub')).toHaveAttribute('data-level', 'warn');
    expect(screen.getByTestId('acme-no-hub')).toHaveTextContent('2 domains issue directly');
    expect(screen.getByTestId('acme-no-hub')).toHaveTextContent('not injected into the Master');
    r.unmount();
    r = renderIt({ ...noHub, masterTlsSource: 'CD_FILES' } as AppSettings, split);
    expect(await screen.findByTestId('acme-no-hub')).toHaveAttribute('data-level', 'info');
    r.unmount();
    renderIt(settings, split);
    await screen.findByTestId('acme-hub-split');
    expect(screen.queryByTestId('acme-no-hub')).toBeNull();
  });

  it('lot IA-4a (B6) — with CD\'s files, a change says CD issues: nothing to redeploy (no « open instances »)', async () => {
    renderIt({ ...settings, masterTlsSource: 'CD_FILES' } as AppSettings);
    const select = await screen.findByLabelText(/Emission credential/) as HTMLSelectElement;
    await waitFor(() => expect(select.options.length).toBe(4));
    await userEvent.selectOptions(select, 'c2');
    expect(screen.getByRole('alert')).toHaveTextContent('nothing to redeploy');
    expect(screen.queryByRole('link', { name: 'Open instances' })).toBeNull();
  });

  it('lot IA-finition — the hub zone help shows <domain>, never the escaped entity', async () => {
    renderIt();
    const zone = await screen.findByLabelText(/Hub zone/);
    const help = zone.closest('[data-testid]') ?? document.body;
    expect(document.body.textContent).toContain('_acme-challenge.<domain> CNAME _acme-challenge.<hub zone>');
    expect(help.textContent).not.toContain('&lt;');
  });
});
