// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot A4: the global challenge radio is gone; the section shows the DNS-01 state and keeps hub credential / zone / email / propagation tuning. */
import '../../i18n'; // real locales: the EN strings below come from settings.json
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import AcmeSection from './AcmeSection';

const api = vi.hoisted(() => ({
  settings: { acmeEmail: 'ops@example.fr', acmeCredentialId: 'c1', acmeDelegationZone: 'example.net', dnsDelayBeforeCheck: 30, dnsResolvers: ['1.1.1.1:53'], acmeServer: 'https://acme-v02.api.letsencrypt.org/directory' } as Record<string, unknown>,
  updateSettings: vi.fn(async (d: Record<string, unknown>) => ({ data: d })),
  updateAcmeEmail: vi.fn(async (e: string) => ({ data: { acmeEmail: e } })),
  status: { configured: true, dns01Configured: true, certModes: { DNS_WILDCARD: 11, HTTP_PER_HOST: 2 }, email: 'ops@example.fr', credentialName: 'hub', credentialEndpoint: 'ovh-eu', acmeDelegationZone: 'example.net', challengeType: 'DNS', dnsProvider: 'OVH' } as Record<string, unknown>,
}));
vi.mock('../../services/api', () => ({
  settingsApi: { getSettings: async () => ({ data: api.settings }), getAcmeStatus: async () => ({ data: api.status }), updateSettings: api.updateSettings, updateAcmeEmail: api.updateAcmeEmail },
  ovhApi: { getCredentials: async () => ({ data: [{ id: 'c1', name: 'hub', endpoint: 'ovh-eu' }] }), listDomains: async () => ({ data: ['example.net'] }) },
}));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const renderIt = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><AcmeSection /></MemoryRouter></QueryClientProvider>
);

/** Settings socle: each section has its own SaveBar — its Save is the bar's last button. */
const saveIn = (testId: string) => within(within(screen.getByTestId(testId)).getByTestId('settings-save-bar')).getAllByRole('button').pop()!;

describe('AcmeSection (A4)', () => {
  it('no HTTP/DNS challenge radio; DNS-01 state + per-mode counts; hub settings, email and propagation tuning kept', async () => {
    renderIt();
    // the state first renders 'not configured' until the status query answers
    await waitFor(() => expect(screen.getByTestId('dns01-state')).toHaveTextContent('DNS-01 configured:'));
    expect(screen.getByTestId('dns01-state')).toHaveTextContent('11 in DNS-01, 2 in HTTP-01');
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByText('Challenge Type')).toBeNull();
    expect(await screen.findByLabelText(/Emission credential/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Hub zone/)).toBeInTheDocument();
    expect(screen.getByText('ACME Email Address')).toBeInTheDocument();
    expect(screen.getByText('Delay Before Check (seconds)')).toBeInTheDocument();
    expect(saveIn('acme-propagation')).toBeDisabled(); // settings socle: one SaveBar per section, idle until a change
    const summary = screen.getByTestId('acme-summary');
    expect(summary).toHaveTextContent('DNS-01 (wildcard)');
    expect(summary).toHaveTextContent('11 DNS-01 · 2 HTTP-01');
  });

  it('ACME server: Production selected by default, no badge; choosing Staging warns before saving and saves the staging directory', async () => {
    api.updateSettings.mockClear();
    renderIt();
    const select = await screen.findByLabelText('ACME server') as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe('production'));
    // wait for the hub settings to sync with the loaded settings (their own transient "redeploy" alert must not be mistaken for ours)
    await waitFor(() => expect(screen.getByLabelText(/Emission credential/)).toHaveValue('c1'));
    expect(screen.queryByTestId('staging-badge')).toBeNull();
    expect(screen.queryByText(/NOT recognised by browsers/)).toBeNull(); // the staging alert (the select option also says "test CA")
    await userEvent.selectOptions(select, 'staging');
    expect(screen.getByText(/NOT recognised by browsers/).closest('[role="alert"]')).toHaveTextContent(/test CA.*NOT recognised by browsers.*re-issued against staging/);
    await userEvent.click(saveIn('acme-server-section'));
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledWith({ acmeServer: 'https://acme-staging-v02.api.letsencrypt.org/directory' }));
  });

  it('settings already on staging → "Staging mode active" badge shown; back to production clears it', async () => {
    api.settings = { ...api.settings, acmeServer: 'https://acme-staging-v02.api.letsencrypt.org/directory' };
    const a = renderIt();
    expect(await screen.findByTestId('staging-badge')).toHaveTextContent('Staging mode active');
    a.unmount();
    api.settings = { ...api.settings, acmeServer: 'https://acme-v02.api.letsencrypt.org/directory' };
    renderIt();
    await screen.findByLabelText('ACME server');
    await waitFor(() => expect(screen.getByText(/^Current:/)).toHaveTextContent('acme-v02'));
    expect(screen.queryByTestId('staging-badge')).toBeNull();
  });

  it('hub missing → DNS-01 not configured, HTTP-01 domains said unaffected', async () => {
    api.status = { ...api.status, dns01Configured: false };
    renderIt();
    expect(await screen.findByTestId('dns01-state')).toHaveTextContent('DNS-01 not configured');
    expect(screen.getByTestId('dns01-state')).toHaveTextContent('HTTP-01 (per host) domains are unaffected');
  });

  it('settings socle — one section per concern, each saving ONLY its own fields with the same calls as before', async () => {
    api.updateSettings.mockClear();
    api.status = { ...api.status, dns01Configured: true };
    renderIt();
    for (const id of ['acme-overview', 'acme-account', 'acme-hub-settings', 'acme-propagation', 'acme-server-section']) expect(await screen.findByTestId(id)).toBeInTheDocument();
    expect(screen.getByTestId('acme-ready')).toHaveClass('badge-success');
    const email = await screen.findByLabelText('ACME Email Address');
    await waitFor(() => expect(email).toHaveValue('ops@example.fr'));
    fireEvent.change(email, { target: { value: 'pki@example.fr' } });
    await userEvent.click(saveIn('acme-account'));
    await waitFor(() => expect(api.updateAcmeEmail).toHaveBeenCalledWith('pki@example.fr'));
    fireEvent.change(screen.getByLabelText('Delay Before Check (seconds)'), { target: { value: '45' } });
    await userEvent.click(saveIn('acme-propagation'));
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledWith({ dnsDelayBeforeCheck: 45, dnsResolvers: ['1.1.1.1:53'] }));
    expect(api.updateSettings).toHaveBeenCalledTimes(1); // the hub and the CA were not rewritten
  });
});
