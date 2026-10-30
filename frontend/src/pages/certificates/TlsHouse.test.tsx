// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS (skeleton) — the TLS / SSL page is domain-first: level 1 lists each domain's TLS story, level 2
 * aggregates it in four blocks (certificates and axis A owned here, WAF and axis B shown with a link); the inventory
 * is still there (its own view). No write is ever called without a user action, none for the WAF nor axis B.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import Certificates from './Certificates';
import TlsDomainDetail from './TlsDomainDetail';
import { ConfirmProvider } from '../../components/ConfirmModal';

const writes = vi.hoisted(() => ({ setWaf: vi.fn(), renew: vi.fn(), setTlsVerification: vi.fn(), updateDomain: vi.fn() }));
const data = vi.hoisted(() => ({
  domains: [
    { id: 'd1', name: 'shop.example.net', traefikId: 'disp', certificateType: 'LETSENCRYPT', certCheckStatus: 'OK', certNotAfter: '2030-01-01T00:00:00Z', certIssuer: "Let's Encrypt", tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER', wafEnabled: true, wafMode: 'BLOCK', wafLevel: 'HIGH' },
    { id: 'd2', name: 'blog.example.net', traefikId: 'disp', certificateType: 'LETSENCRYPT', certCheckStatus: 'EXPIRING', tlsTermination: 'DISPATCHER', tlsTerminationActive: 'DISPATCHER', wafEnabled: false },
  ],
  services: [{ id: 's1', name: 'web', status: 'ONLINE', routes: [{ id: 'r1', domainId: 'd1', type: 'HTTP', enabled: true, tlsEnabled: true }], backends: [{ id: 'j1', backendId: 'b1', port: 8443, protocol: 'https', weight: 1, backend: { id: 'b1', name: 'app', host: 'app.example.net' } }] }],
  instances: [{ id: 'm', name: 'master', role: 'MASTER', parentId: null }, { id: 'disp', name: 'edge', role: 'DISPATCHER', parentId: 'm' }],
  certs: [{ id: 'c1', names: ['*.example.net'], cran: { kind: 'MASTER', domain: null, wish: null, active: 'MASTER', handover: false }, state: 'VALID', notAfter: '2030-01-01T00:00:00Z', daysLeft: 1000, owner: { kind: 'CD' }, custody: 'CENTRAL', challenge: 'DNS01' }],
}));
vi.mock('../../services/certManagerApi', async (orig) => ({ ...(await orig<object>()), certManagerApi: { inventory: async () => data.certs, getStatus: async () => ({ alive: true, state: null }), renew: writes.renew } }));
vi.mock('../../services/api', () => ({
  routeApi: { getRoutes: async () => ({ data: [] }) },
  ovhApi: { getCredentials: async () => ({ data: [] }) },
  domainApi: { analyzeWildcards: async () => ({ data: { routesAnalyzed: 0 } }), syncWildcards: vi.fn(), checkDelegation: vi.fn(), getDomains: async () => ({ data: data.domains }), getWaf: async (id: string) => ({ data: { ...data.domains.find((d) => d.id === id), wafExclusions: [], traefik: { id: 'disp', name: 'edge', role: 'DISPATCHER', parentId: 'm' } } }), setWaf: writes.setWaf, updateDomain: writes.updateDomain },
  serviceApi: { getServices: async () => ({ data: data.services }), setTlsVerification: writes.setTlsVerification },
  traefikApi: { getInstances: async () => ({ data: data.instances }) },
  settingsApi: { getSettings: async () => ({ data: { backendProbeFreshDays: 7 } }), getAcmeStatus: async () => ({ data: {} }) },
  certManagerApi: { inventory: async () => data.certs, getStatus: async () => ({ alive: true, state: null }) },
  certificateApi: { getLiveCertificate: async () => ({ data: { ok: true } }), getAcmeLogs: async () => ({ data: { lines: [] } }) },
}));
vi.mock('../domains/transit/TransitTlsSection', () => ({ default: ({ domain }: { domain: { id: string } }) => <section id="transit-tls" data-testid="transit-tls">{domain.id}</section> })); // its own tests (T2)
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, delegation: false, agent: false, masterHa: false }) })); // lot NAV-1: the TLS page reads the modules (identities tab)

function Where() { const l = useLocation(); return <p data-testid="where">{l.pathname + l.search}</p>; }
const renderAt = (url: string) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ConfirmProvider><MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/certificates" element={<Certificates />} />
        <Route path="/certificates/domain/:id" element={<TlsDomainDetail />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter></ConfirmProvider>
  </QueryClientProvider>);
beforeEach(() => vi.clearAllMocks());
const noWrite = () => { for (const f of Object.values(writes)) expect(f).not.toHaveBeenCalled(); };

describe('TLS / SSL — level 1 (domain-first)', () => {
  it('by default: one row per domain with its certificate, termination (axis A), WAF and backend posture (axis B)', async () => {
    renderAt('/certificates');
    const rows = await screen.findAllByTestId('tls-domain-row');
    expect(rows).toHaveLength(2);
    const shop = within(rows.find((r) => r.textContent?.includes('shop'))!);
    expect(shop.getByTestId('tls-cert')).toHaveAttribute('data-tone', 'ok');
    expect(shop.getByTestId('tls-termination')).toHaveAttribute('data-active', 'MASTER');
    expect(shop.getByTestId('tls-waf')).toHaveAttribute('data-on', 'true');
    expect(shop.getByTestId('tls-backend')).toHaveAttribute('data-posture', 'verified');
    const blog = within(rows.find((r) => r.textContent?.includes('blog'))!);
    expect([blog.getByTestId('tls-cert').dataset.tone, blog.getByTestId('tls-termination').dataset.active, blog.getByTestId('tls-waf').dataset.on, blog.getByTestId('tls-backend').dataset.posture]).toEqual(['warn', 'DISPATCHER', 'false', 'noRoute']);
    noWrite();
  });

  it('filters by domain facts; a row opens the domain\'s TLS view; the inventory is still its own view', async () => {
    renderAt('/certificates');
    await screen.findAllByTestId('tls-domain-row');
    fireEvent.change(screen.getByTestId('tls-filter-waf'), { target: { value: 'true' } });
    expect(screen.getAllByTestId('tls-domain-row').map((r) => r.textContent)).toEqual([expect.stringContaining('shop')]);
    fireEvent.click(screen.getByTestId('tls-view-certificates'));
    expect(await screen.findAllByTestId('cert-inventory-row')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('tls-view-domains'));
    fireEvent.click((await screen.findAllByTestId('tls-domain-row'))[0].firstElementChild!); // the card itself (no table any more)
    expect(await screen.findByTestId('tls-block-cert')).toBeInTheDocument();
  });
});

describe('TLS / SSL — level 1, cards (convergence with Domains)', () => {
  it('one CARD per domain (the shared list row, no table): the name links to its TLS view, the four badges, the stripe from the facts', async () => {
    const { container } = renderAt('/certificates');
    const rows = await screen.findAllByTestId('tls-domain-row');
    expect(container.querySelector('table')).toBeNull();
    const shop = rows.find((r) => r.textContent?.includes('shop'))!;
    expect(within(shop).getByRole('link', { name: 'shop.example.net' })).toHaveAttribute('href', '/certificates/domain/d1');
    for (const id of ['tls-cert', 'tls-termination', 'tls-waf', 'tls-backend']) expect(within(shop).getByTestId(id)).toBeInTheDocument();
    expect(shop.firstElementChild).toHaveClass('rounded-xl', 'border-l-4');
    expect(shop).toHaveAttribute('data-level', 'green');
    expect(rows.find((r) => r.textContent?.includes('blog'))).toHaveAttribute('data-level', 'yellow'); // its certificate warns
    for (const f of ['tls-search', 'tls-filter-cert', 'tls-filter-termination', 'tls-filter-waf', 'tls-filter-backend']) expect(screen.getByTestId(f)).toBeInTheDocument();
  });
});

describe('TLS / SSL — level 1, C4', () => {
  it('a covering certificate failing its renewal → the domain\'s certificate « bad », said on its row; no domain at all → a compact line', async () => {
    const saved = data.certs[0].state;
    data.certs[0].state = 'FAILING';
    try {
      const { unmount } = renderAt('/certificates');
      const shop = within((await screen.findAllByTestId('tls-domain-row')).find((r) => r.textContent?.includes('shop'))!);
      await waitFor(() => expect(shop.getByTestId('tls-cert')).toHaveAttribute('data-tone', 'bad'));
      expect(shop.getByTestId('tls-cert-renewal-failing')).toHaveTextContent('house.renewalFailing');
      unmount();
    } finally { data.certs[0].state = saved; }
    const domains = data.domains.splice(0);
    try {
      renderAt('/certificates');
      expect(await screen.findByTestId('tls-domains-empty')).toHaveTextContent('house.noDomains');
    } finally { data.domains.push(...domains); }
  });
});

describe('TLS / SSL — level 2 (a domain, tabbed)', () => {
  it('lot IA-1a — four tabs, the user\'s four questions: Certificate (default: state + this domain\'s form) · Termination · Protections · Diagnostic; nothing written', async () => {
    renderAt('/certificates/domain/d1');
    expect(await screen.findByTestId('tls-block-cert')).toBeInTheDocument(); // default tab
    expect(screen.getAllByRole('tab').map((x) => x.textContent)).toEqual(['house.tab.certificate', 'house.tab.termination', 'house.tab.protections', 'house.tab.diagnostic']);
    expect(screen.getByTestId('tls-open-domain')).toHaveAttribute('href', '/domains/d1');
    const cert = within(screen.getByTestId('tls-block-cert'));
    expect(cert.getByRole('link', { name: '*.example.net' })).toHaveAttribute('href', '/certificates/c1'); // its state…
    expect(await cert.findByTestId('tls-axis-certificate')).toBeInTheDocument(); // …and this domain's certificate form, moved here
    expect(cert.queryByTestId('axis-a-termination')).toBeNull();
    const open = (k: string) => fireEvent.click(screen.getByRole('tab', { name: new RegExp(`house.tab.${k}`) }));
    open('termination');
    const term = within(screen.getByTestId('tls-block-termination'));
    expect(term.getByTestId('axis-a-termination')).toBeInTheDocument(); // where TLS ends, as it was (IA-2 reshapes it)
    expect(term.queryByTestId('axis-a-emission')).toBeNull(); // the certificate form left this tab
    expect(screen.getByTestId('tls-block-cert')).not.toBeVisible(); // one panel at a time — lot C: hidden, never unmounted
    // the Termination guide's « Diagnostic tab » switches the tab in place (a button, not a link)
    fireEvent.click(term.getByTestId('termination-guide-diagnostic'));
    expect(screen.getByRole('tab', { name: /house.tab.diagnostic/ })).toHaveAttribute('aria-selected', 'true');
    const diag = within(screen.getByTestId('tls-block-diagnostic'));
    expect(diag.getByTestId('transit-tls')).toBeInTheDocument(); // Transit + Backends, one tab
    expect(diag.getByTestId('tls-service')).toBeInTheDocument();
    open('protections');
    expect(await within(screen.getByTestId('tls-block-protections')).findByTestId('domain-waf-manage')).toHaveAttribute('href', '/waf/disp?tab=domains&domain=d1');
    for (const role of ['checkbox', 'combobox', 'radio']) expect(within(screen.getByTestId('tls-block-protections')).queryAllByRole(role)).toHaveLength(0);
    noWrite(); // nothing written without a user action
  });

  it('lot IA-1a — the header pills open their tab', async () => {
    renderAt('/certificates/domain/d1');
    await screen.findByTestId('tls-block-cert');
    for (const [pill, tab] of [['termination', 'termination'], ['protections', 'protections'], ['diagnostic', 'diagnostic'], ['certificate', 'certificate']]) {
      fireEvent.click(screen.getByTestId(`tls-pill-open-${pill}`));
      expect(screen.getByRole('tab', { name: new RegExp(`house.tab.${tab}`) })).toHaveAttribute('aria-selected', 'true');
    }
    expect(within(screen.getByTestId('tls-pill-open-termination')).getByTestId('tls-termination')).toBeInTheDocument(); // the pill itself, clickable
  });

  it('lot C / IA-1a — a card per panel; ONE draft across Certificate and Termination survives a tab switch; leaving with it asks first', async () => {
    const { container } = renderAt('/certificates/domain/d1');
    const select = await screen.findByTestId('tls-cert-type');
    expect(container.querySelector('.p-8')).toBeNull();
    expect(screen.getByTestId('tls-block-cert')).toHaveClass('rounded-xl', 'border', 'p-6');
    fireEvent.change(select, { target: { value: 'NONE' } });
    expect(screen.getByTestId('axis-a-bar')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /house.tab.termination/ }));
    expect(screen.getByTestId('axis-a-bar')).toBeInTheDocument(); // the same draft, the same bar, in the Termination tab
    fireEvent.click(screen.getByRole('tab', { name: /house.tab.certificate/ }));
    expect(screen.getByTestId('tls-cert-type')).toHaveValue('NONE'); // the draft is still there
    fireEvent.click(screen.getByRole('button', { name: /house.back/ }));
    let dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('house.unsavedTitle');
    fireEvent.click(within(dialog).getAllByRole('button')[0]); // cancel
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByTestId('tls-cert-type')).toBeInTheDocument(); // still here
    fireEvent.click(screen.getByTestId('tls-open-domain')); // a link out asks too
    dialog = await screen.findByRole('dialog');
    const buttons = within(dialog).getAllByRole('button');
    fireEvent.click(buttons[buttons.length - 1]); // leave without saving
    expect(await screen.findByTestId('where')).toHaveTextContent('/domains/d1');
    noWrite();
  });

  it('former tab keys still land: ?tab=transit#transit-tls, a bare #transit-tls, ?tab=backends → Diagnostic; ?tab=waf → Protections; ?tab=certificates → Certificate', async () => {
    for (const [url, tab] of [['/certificates/domain/d1?tab=transit#transit-tls', 'diagnostic'], ['/certificates/domain/d1#transit-tls', 'diagnostic'], ['/certificates/domain/d1?tab=diagnostic#transit-tls', 'diagnostic'],
      ['/certificates/domain/d1?tab=backends', 'diagnostic'], ['/certificates/domain/d1?tab=waf', 'protections'], ['/certificates/domain/d1?tab=certificates', 'certificate']]) {
      const { unmount } = renderAt(url);
      await screen.findAllByRole('tab');
      expect(screen.getByRole('tab', { name: new RegExp(`house.tab.${tab}`) })).toHaveAttribute('aria-selected', 'true');
      unmount();
    }
  });

  it('?tab= deep-links to a tab (e.g. Termination)', async () => {
    renderAt('/certificates/domain/d1?tab=termination');
    expect(await screen.findByTestId('tls-axis-termination')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /house.tab.termination/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('an unknown domain → not found, with the way back', async () => {
    renderAt('/certificates/domain/nope');
    expect(await screen.findByText('common:errors.notFound')).toBeInTheDocument();
  });
});
