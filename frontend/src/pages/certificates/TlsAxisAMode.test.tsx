// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot A4 (moved with the editing into the TLS home): the per-domain cert mode — default DNS-01, locked for internal
 * domains, warnings at the right thresholds, wildcard SANs only in DNS mode — in the Termination tab's form (TlsAxisA).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import AxisHost from '../../test/AxisHost';
import type { DomainTls } from '../../lib/tlsHouse';
import type { Domain } from '../../types/models';

const api = vi.hoisted(() => ({
  status: { configured: true, dns01Configured: true } as Record<string, unknown>,
  routes: [] as unknown[],
}));
vi.mock('../../services/api', () => ({
  settingsApi: { getSettings: async () => ({ data: { dnsLocalSuffixes: ['.lan', '.local'] } }), getAcmeStatus: async () => ({ data: api.status }) },
  routeApi: { getRoutes: async () => ({ data: api.routes }) },
  domainApi: { analyzeWildcards: async () => ({ data: { routesAnalyzed: 0 } }), syncWildcards: vi.fn(), updateDomain: vi.fn(), checkDelegation: vi.fn() },
  ovhApi: { getCredentials: async () => ({ data: [] }) },
  traefikApi: { getInstances: async () => ({ data: [] }) },
}));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && 'count' in o ? `${k}:${o.count}` : k) }) }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, delegation: false, agent: false, masterHa: false }) })); // lot T1: the tab reads the modules (the agent coverage marks)
vi.mock('../domains/WildcardSansSection', () => ({ default: () => <div data-testid="wildcard-sans" /> }));

const domain = (over: Partial<Domain> = {}) => ({ id: 'd1', name: 'shop.example.fr', certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD', wildcardSans: [], localZone: false, ...over }) as unknown as Domain;
const route = (subdomain: string) => ({ id: subdomain, subdomain, enabled: true });
const view = (d: Domain) => ({ domain: d, termination: { wish: 'MASTER', active: 'MASTER', handover: false }, cert: {}, waf: {}, backend: {} }) as unknown as DomainTls;
const renderIt = (d: Domain) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><AxisHost v={view(d)} /></MemoryRouter></QueryClientProvider>);
const radio = (mode: string) => screen.getByRole('radio', { name: `domains:certMode.${mode}.name` }) as HTMLInputElement;

describe('Termination tab — cert mode (lot A4)', () => {
  beforeEach(() => { api.status = { configured: true, dns01Configured: true }; api.routes = []; });

  it('DNS-01 by default, both options enabled on a public domain; wildcard SANs only in DNS mode', async () => {
    renderIt(domain());
    expect(radio('DNS_WILDCARD').checked).toBe(true);
    expect(radio('HTTP_PER_HOST').disabled).toBe(false);
    expect(screen.getByTestId('wildcard-sans')).toBeInTheDocument();
    radio('HTTP_PER_HOST').click();
    await waitFor(() => expect(screen.queryByTestId('wildcard-sans')).toBeNull());
  });

  it('internal DNS zone (localZone) → HTTP-01 disabled with the explanation, DNS-01 shown', () => {
    renderIt(domain({ localZone: true, certMode: 'HTTP_PER_HOST' }));
    expect(radio('HTTP_PER_HOST').disabled).toBe(true);
    expect(radio('DNS_WILDCARD').checked).toBe(true);
    expect(screen.getByRole('note')).toHaveTextContent('domains:certMode.locked');
  });

  it('local suffix (from the app settings) → locked as well', async () => {
    renderIt(domain({ name: 'nas.lan' }));
    await waitFor(() => expect(radio('HTTP_PER_HOST').disabled).toBe(true));
  });

  it('HTTP-01 with 20+ certificates → rate-limit warning naming the count', async () => {
    api.routes = Array.from({ length: 19 }, (_, i) => route(`s${i}`));
    renderIt(domain({ certMode: 'HTTP_PER_HOST' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('domains:certMode.warnings.rateLimit:20');
  });

  it('wildcard-only routes in HTTP-01 → root-only warning', async () => {
    api.routes = [route('*'), route('*.api')];
    renderIt(domain({ certMode: 'HTTP_PER_HOST' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('domains:certMode.warnings.wildcardOnly');
  });

  it('DNS-01 domain while the hub is not configured → warning (nothing blocked)', async () => {
    api.status = { configured: true, dns01Configured: false };
    api.routes = [route('app')];
    renderIt(domain());
    expect(await screen.findByRole('alert')).toHaveTextContent('domains:certMode.warnings.dnsWithoutHub');
    expect(radio('HTTP_PER_HOST').disabled).toBe(false);
  });
});
