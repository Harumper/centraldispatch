// SPDX-License-Identifier: AGPL-3.0-or-later
/** Multi-provider L1: the credential form switches fields per provider (OVH keys vs Cloudflare scoped token), shows the exact Cloudflare permissions and never the Global API Key advice, validates the token, and posts a whitelisted per-provider payload. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import OvhCredentialNew from './OvhCredentialNew';

const api = vi.hoisted(() => ({ createCredential: vi.fn(async (_d: Record<string, unknown>) => ({ data: { id: 'new' } })) }));
vi.mock('../../services/api', () => ({ ovhApi: { createCredential: api.createCredential } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../hooks/useUnsavedChanges', () => ({ useUnsavedChanges: () => ({ confirmLeave: () => true }) }));

const renderIt = () => render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><OvhCredentialNew /></QueryClientProvider></MemoryRouter>);

describe('OvhCredentialNew — provider selector', () => {
  beforeEach(() => { api.createCredential.mockClear(); sessionStorage.clear(); });

  it('defaults to OVH with its four fields; switching to Cloudflare shows the token fields and the scoped-token guidance', async () => {
    renderIt();
    expect(screen.getByLabelText('ovh:secrets.appKey *')).toBeInTheDocument();
    expect(screen.queryByTestId('cloudflare-help')).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('ovh:provider'), 'CLOUDFLARE');
    expect(screen.queryByLabelText('ovh:secrets.appKey *')).toBeNull();
    expect(screen.getByLabelText('ovh:cloudflare.apiToken *')).toBeInTheDocument();
    expect(screen.getByLabelText('ovh:cloudflare.zoneApiToken')).toBeInTheDocument();
    const help = screen.getByTestId('cloudflare-help');
    expect(help).toHaveTextContent('Zone:Read + DNS:Edit');
    expect(help).toHaveTextContent('ovh:cloudflare.neverGlobalKey');
    expect(help.querySelector('a')).toHaveAttribute('href', 'https://dash.cloudflare.com/profile/api-tokens');
  });

  it('Cloudflare: token required; valid form posts only provider, name, apiToken (no OVH field, no empty zone token)', async () => {
    renderIt();
    await userEvent.selectOptions(screen.getByLabelText('ovh:provider'), 'CLOUDFLARE');
    await userEvent.type(screen.getByLabelText('ovh:general.name *'), 'cf-main');
    await userEvent.click(screen.getByRole('button', { name: 'ovh:form.createCredential' }));
    expect(await screen.findByText('ovh:cloudflare.tokenRequired')).toBeInTheDocument();
    expect(api.createCredential).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('ovh:cloudflare.apiToken *'), 'cf-token');
    await userEvent.click(screen.getByRole('button', { name: 'ovh:form.createCredential' }));
    await waitFor(() => expect(api.createCredential).toHaveBeenCalledTimes(1));
    expect(api.createCredential.mock.calls[0][0]).toEqual({ provider: 'CLOUDFLARE', name: 'cf-main', apiToken: 'cf-token' });
  });

  it('OVH: posts the legacy fields plus provider, never a Cloudflare field', async () => {
    renderIt();
    await userEvent.type(screen.getByLabelText('ovh:general.name *'), 'ovh-main');
    await userEvent.type(screen.getByLabelText('ovh:secrets.appKey *'), 'AK');
    await userEvent.type(screen.getByLabelText('ovh:secrets.appSecret *'), 'AS');
    await userEvent.type(screen.getByLabelText('ovh:secrets.consumerKey *'), 'CK');
    await userEvent.click(screen.getByRole('button', { name: 'ovh:form.createCredential' }));
    await waitFor(() => expect(api.createCredential).toHaveBeenCalledTimes(1));
    expect(api.createCredential.mock.calls[0][0]).toEqual({ provider: 'OVH', name: 'ovh-main', endpoint: 'ovh-eu', appKey: 'AK', appSecret: 'AS', consumerKey: 'CK' });
  });

  it('generic labels are provider-neutral in both locales (the “OVH server” confusion)', async () => {
    const files = await Promise.all([
      import('../../i18n/en/ovh.json'), import('../../i18n/fr/ovh.json'),
      import('../../i18n/en/settings.json'), import('../../i18n/fr/settings.json'),
    ]);
    const [enOvh, frOvh, enSettings, frSettings] = files.map(m => m.default as Record<string, unknown>);
    for (const ns of [enOvh, frOvh]) {
      for (const key of ['title', 'subtitle', 'noCredentials', 'newCredentialDescription'] as const) {
        // Naming the providers ("OVH, Cloudflare") is fine; "OVH" alone as the generic label is not.
        expect(String(ns[key])).not.toMatch(/OVH(?!.*Cloudflare)/);
      }
    }
    // Settings refonte lot 5: the entry point moved from the sidebar to Certificates → Emission, same neutral name
    const entry = (s: Record<string, unknown>) => s.dnsCredentials as Record<string, string>;
    expect([entry(enSettings).title, entry(frSettings).title]).toEqual(['DNS Credentials', 'Identifiants DNS']);
    for (const s of [enSettings, frSettings]) expect(entry(s).help).not.toMatch(/OVH(?!.*Cloudflare)/);
  });

  it('lot IA-4b (C4) — the DNS credentials are a sub-view of their own: the breadcrumb goes up to Certificates, never « back to Emission »', () => {
    renderIt();
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('/settings/certificates');
    expect(hrefs).toContain('/settings/certificates/dns-credentials');
    expect(hrefs).not.toContain('/settings/certificates/emission');
  });
});
