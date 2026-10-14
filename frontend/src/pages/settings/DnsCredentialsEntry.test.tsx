// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings refonte lot 5 — the DNS credentials' entry point in Certificates → Emission: count, first names, manage / add. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import DnsCredentialsEntry from './DnsCredentialsEntry';

const creds = vi.hoisted(() => ({ list: [] as Array<Record<string, unknown>> }));
vi.mock('../../services/api', () => ({ ovhApi: { getCredentials: async () => ({ data: creds.list }) } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: { count?: number }) => (o?.count !== undefined ? `${k}:${o.count}` : k) }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><DnsCredentialsEntry /></MemoryRouter></QueryClientProvider>);
const cred = (id: string, over: Record<string, unknown> = {}) => ({ id, name: `cred-${id}`, provider: 'OVH', isActive: true, ...over });

describe('DnsCredentialsEntry', () => {
  it('none yet: count 0, manage and add lead to the sub-page', async () => {
    creds.list = [];
    renderIt();
    expect(await screen.findByTestId('dns-credentials-count')).toHaveTextContent('settings:dnsCredentials.count:0');
    expect(screen.getByTestId('dns-credentials-manage')).toHaveAttribute('href', '/settings/certificates/dns-credentials');
    expect(screen.getByTestId('dns-credentials-add')).toHaveAttribute('href', '/settings/certificates/dns-credentials/new');
  });

  it('the first three named (linked to their detail, inactive marked), the rest counted', async () => {
    creds.list = [cred('a'), cred('b', { provider: 'CLOUDFLARE', isActive: false }), cred('c'), cred('d')];
    renderIt();
    // C5-bis: wait for the STATE (the count badge renders with the data) with a cheap query, then query the links
    // once — a role query by name re-run at every poll overran the 1 s wait under load.
    expect(await screen.findByTestId('dns-credentials-count')).toHaveTextContent('settings:dnsCredentials.count:4');
    expect(screen.getByRole('link', { name: 'cred-a' })).toHaveAttribute('href', '/settings/certificates/dns-credentials/a');
    expect(screen.getByText('CLOUDFLARE')).toBeInTheDocument();
    expect(screen.getByText('settings:dnsCredentials.inactive')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'cred-d' })).toBeNull();
    expect(screen.getByText('settings:dnsCredentials.more:1')).toBeInTheDocument();
  });
});
