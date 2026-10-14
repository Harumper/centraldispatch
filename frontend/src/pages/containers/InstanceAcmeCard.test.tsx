// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot 2 ACME: the Master shows which challenge/credential issues its certificates; non-emitters show nothing. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import InstanceAcmeCard from './InstanceAcmeCard';
import type { TraefikInstance } from '../../types/models';

const status = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('../../services/api', () => ({ settingsApi: { getAcmeStatus: async () => ({ data: status.current }) } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }) }));

const master = { id: 'm', role: 'MASTER', parentId: null } as unknown as TraefikInstance;
const internal = { id: 'd', role: 'DISPATCHER', parentId: 'm' } as unknown as TraefikInstance;
const renderIt = (i: TraefikInstance) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><InstanceAcmeCard instance={i} /></MemoryRouter></QueryClientProvider>
);

describe('InstanceAcmeCard', () => {
  it('master, DNS-01 via the hub credential + zone, with a link to the settings', async () => {
    status.current = { configured: true, challengeType: 'DNS', dnsProvider: 'OVH', credentialName: 'hub', credentialEndpoint: 'ovh-eu', acmeDelegationZone: 'example.net' };
    renderIt(master);
    // The card first renders "not configured" until the status query answers: wait for the DNS text.
    await screen.findByText(/containers:acme\.dns:/);
    const card = screen.getByTestId('instance-acme-card');
    expect(card).toHaveTextContent('containers:acme.dns:{"credential":"hub","endpoint":"ovh-eu"}');
    expect(card).toHaveTextContent('containers:acme.hubZone:{"zone":"example.net"}');
    expect(screen.getByRole('link', { name: /openSettings/ })).toHaveAttribute('href', '/settings/certificates/emission'); // T4: straight to Emission
  });

  it('master, HTTP-01 / not configured', async () => {
    status.current = { configured: true, challengeType: 'HTTP' };
    const a = renderIt(master);
    expect(await screen.findByText('containers:acme.http')).toBeInTheDocument();
    a.unmount();
    status.current = { configured: false, challengeType: 'DNS' };
    renderIt(master);
    expect(await screen.findByText('containers:acme.notConfigured')).toBeInTheDocument();
  });

  it('A4: DNS-01 hub + per-host domains → both resolvers named', async () => {
    status.current = { configured: true, challengeType: 'DNS', credentialName: 'hub', credentialEndpoint: 'ovh-eu', acmeDelegationZone: 'example.net', certModes: { DNS_WILDCARD: 10, HTTP_PER_HOST: 2 } };
    renderIt(master);
    const card = await screen.findByTestId('instance-acme-card');
    await screen.findByText(/containers:acme\.httpPerHost/);
    expect(card).toHaveTextContent('containers:acme.dns:{"credential":"hub","endpoint":"ovh-eu"}');
    expect(card).toHaveTextContent('containers:acme.httpPerHost:{"count":2}');
  });

  it('staging directory → the card flags STAGING', async () => {
    status.current = { configured: true, challengeType: 'DNS', credentialName: 'hub', credentialEndpoint: 'ovh-eu', server: 'https://acme-staging-v02.api.letsencrypt.org/directory' };
    renderIt(master);
    expect(await screen.findByText(/containers:acme\.staging/)).toBeInTheDocument();
  });

  it('internal dispatcher → nothing (not an emitter)', () => {
    status.current = { configured: true, challengeType: 'DNS' };
    renderIt(internal);
    expect(screen.queryByTestId('instance-acme-card')).toBeNull();
  });
});
