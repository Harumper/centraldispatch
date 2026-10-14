// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot A4: per-domain cert mode in the Certificate tab — default DNS-01, writes certMode, locked for internal domains, warnings at the right thresholds. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import CertificateTab from './CertificateTab';
import { DOMAIN_FORM_INITIAL } from './domainFormDefaults';
import type { Domain, Route } from '../../types/models';

const api = vi.hoisted(() => ({
  status: { configured: true, dns01Configured: true } as Record<string, unknown>,
  settings: { dnsLocalSuffixes: ['.lan', '.local'] } as Record<string, unknown>,
}));
vi.mock('../../services/api', () => ({
  certificateApi: { getLiveCertificate: async () => ({ data: {} }), getAcmeLogs: async () => ({ data: { lines: [] } }) },
  settingsApi: { getSettings: async () => ({ data: api.settings }), getAcmeStatus: async () => ({ data: api.status }) },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && 'count' in o ? `${k}:${o.count}` : k) }) }));
vi.mock('./WildcardSansSection', () => ({ default: () => <div data-testid="wildcard-sans" /> }));
vi.mock('./AcmeLogsPanel', () => ({ default: () => null }));
vi.mock('./LiveCertPanel', () => ({ default: () => null }));
vi.mock('./transit/TransitTlsSection', () => ({ default: () => <div data-testid="transit-tls" /> })); // its own test (T2)

const domain = (over: Partial<Domain> = {}) => ({ id: 'd1', name: 'shop.example.fr', certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD', wildcardSans: [], localZone: false, ...over }) as unknown as Domain;
const route = (subdomain: string) => ({ id: subdomain, subdomain, enabled: true }) as unknown as Route;
const setFormData = vi.fn();
const renderIt = (d: Domain, routes: Route[] = [], certMode: 'DNS_WILDCARD' | 'HTTP_PER_HOST' = 'DNS_WILDCARD') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <CertificateTab domain={d} routes={routes} formData={{ ...DOMAIN_FORM_INITIAL, name: d.name, certMode }} setFormData={setFormData}
      wildcardAnalysis={null} isAnalyzingWildcards={false} onSyncWildcards={() => {}} isSyncingWildcards={false} onSaveCertConfig={() => {}} />
  </QueryClientProvider>
);
const radio = (mode: string) => screen.getByRole('radio', { name: `domains:certMode.${mode}.name` }) as HTMLInputElement;

describe('CertificateTab — cert mode', () => {
  beforeEach(() => { setFormData.mockClear(); api.status = { configured: true, dns01Configured: true }; });

  it('defaults to DNS-01, both options enabled on a public domain; choosing HTTP-01 writes certMode; wildcard SANs only in DNS mode', async () => {
    renderIt(domain(), [route('app')]);
    expect(radio('DNS_WILDCARD').checked).toBe(true);
    expect(radio('HTTP_PER_HOST').disabled).toBe(false);
    expect(screen.getByTestId('wildcard-sans')).toBeInTheDocument();
    await userEvent.click(radio('HTTP_PER_HOST'));
    expect(setFormData).toHaveBeenCalledWith(expect.objectContaining({ certMode: 'HTTP_PER_HOST' }));
    expect(screen.queryByRole('note')).toBeNull();
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull()); // hub configured → no warning
  });

  it('vue transit TLS (T2): the TLS transit section is part of the Certificate tab', () => {
    renderIt(domain(), [route('app')]);
    expect(screen.getByTestId('transit-tls')).toBeInTheDocument();
  });

  it('per-host mode hides the wildcard SANs section', () => {
    renderIt(domain({ certMode: 'HTTP_PER_HOST' }), [route('app')], 'HTTP_PER_HOST');
    expect(screen.queryByTestId('wildcard-sans')).toBeNull();
    expect(radio('HTTP_PER_HOST').checked).toBe(true);
  });

  it('internal DNS zone (localZone) → HTTP-01 disabled with the explanation, DNS-01 shown even if the form says otherwise', () => {
    renderIt(domain({ localZone: true }), [], 'HTTP_PER_HOST');
    expect(radio('HTTP_PER_HOST').disabled).toBe(true);
    expect(radio('DNS_WILDCARD').checked).toBe(true);
    expect(screen.getByRole('note')).toHaveTextContent('domains:certMode.locked');
  });

  it('local suffix (from the app settings) → locked as well', async () => {
    renderIt(domain({ name: 'nas.lan' }));
    await waitFor(() => expect(radio('HTTP_PER_HOST').disabled).toBe(true));
  });

  it('HTTP-01 with 20+ certificates → rate-limit warning naming the count; wildcard-only routes → root-only warning', async () => {
    const many = Array.from({ length: 19 }, (_, i) => route(`s${i}`));
    const a = renderIt(domain({ certMode: 'HTTP_PER_HOST' }), many, 'HTTP_PER_HOST');
    expect(screen.getByRole('alert')).toHaveTextContent('domains:certMode.warnings.rateLimit:20');
    a.unmount();
    renderIt(domain({ certMode: 'HTTP_PER_HOST' }), [route('*'), route('*.api')], 'HTTP_PER_HOST');
    expect(screen.getByRole('alert')).toHaveTextContent('domains:certMode.warnings.wildcardOnly');
  });

  it('DNS-01 domain while the hub is not configured → warning pointing to the settings (nothing blocked)', async () => {
    api.status = { configured: true, dns01Configured: false };
    renderIt(domain(), [route('app')]);
    expect(await screen.findByRole('alert')).toHaveTextContent('domains:certMode.warnings.dnsWithoutHub');
    expect(radio('HTTP_PER_HOST').disabled).toBe(false);
  });
});
