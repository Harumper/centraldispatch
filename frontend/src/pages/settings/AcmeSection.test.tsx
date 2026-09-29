/** Lot A4: the global challenge radio is gone; the section shows the DNS-01 state and keeps hub credential / zone / email / propagation tuning. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import AcmeSection from './AcmeSection';

const api = vi.hoisted(() => ({
  status: { configured: true, dns01Configured: true, certModes: { DNS_WILDCARD: 11, HTTP_PER_HOST: 2 }, email: 'ops@example.fr', credentialName: 'hub', credentialEndpoint: 'ovh-eu', acmeDelegationZone: 'example.test', challengeType: 'DNS', dnsProvider: 'OVH' } as Record<string, unknown>,
}));
vi.mock('../../services/api', () => ({
  settingsApi: { getSettings: async () => ({ data: { acmeEmail: 'ops@example.fr', ovhCredentialId: 'c1', acmeDelegationZone: 'example.test', dnsDelayBeforeCheck: 30, dnsResolvers: ['1.1.1.1:53'] } }), getAcmeStatus: async () => ({ data: api.status }), updateSettings: vi.fn(), updateAcmeEmail: vi.fn() },
  ovhApi: { getCredentials: async () => ({ data: [{ id: 'c1', name: 'hub', endpoint: 'ovh-eu' }] }), listDomains: async () => ({ data: ['example.test'] }) },
}));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const renderIt = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><AcmeSection /></MemoryRouter></QueryClientProvider>
);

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
    expect(screen.getByRole('button', { name: /Save Propagation Settings/ })).toBeDisabled();
    const summary = screen.getByTestId('acme-summary');
    expect(summary).toHaveTextContent('DNS-01 (wildcard)');
    expect(summary).toHaveTextContent('11 DNS-01 · 2 HTTP-01');
  });

  it('hub missing → DNS-01 not configured, HTTP-01 domains said unaffected', async () => {
    api.status = { ...api.status, dns01Configured: false };
    renderIt();
    expect(await screen.findByTestId('dns01-state')).toHaveTextContent('DNS-01 not configured');
    expect(screen.getByTestId('dns01-state')).toHaveTextContent('HTTP-01 (per host) domains are unaffected');
  });
});
