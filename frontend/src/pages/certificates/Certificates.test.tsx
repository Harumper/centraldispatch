// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot UI-1 — the inventory: badges (state, expiry, key location, cran + handover, owner), filters and sort sent to the server. */
import '../../i18n';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import Certificates from './Certificates';
import { aCert } from './certTestData';

const api = vi.hoisted(() => ({ inventory: vi.fn(), getStatus: vi.fn(async (): Promise<unknown> => ({ alive: true, state: { active: true, summary: { failing: [] } }, certificates: [], jobs: [] })) }));
vi.mock('../../services/certManagerApi', async (orig) => ({ ...(await orig<object>()), certManagerApi: { inventory: api.inventory, getStatus: api.getStatus } }));
const doms = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock('../../services/api', () => ({ certManagerApi: { inventory: api.inventory, getStatus: api.getStatus }, domainApi: { getDomains: async () => ({ data: doms.list }) } }));
const mods = vi.hoisted(() => ({ agent: false }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, delegation: false, agent: mods.agent, masterHa: false }) })); // lot NAV-1: the TLS page reads the modules (identities tab)
const ee = vi.hoisted(() => ({ available: true }));
vi.mock('../../eeModules', () => ({ isEeAvailable: () => ee.available, eeLazy: () => () => null })); // NAV-3: the Pro code present or not (also in the core run)

// Maison TLS: the inventory is the « Certificates » view of the TLS / SSL page (« By domain » is the default).
const renderIt = (url = '/certificates?view=certificates') => render(<MemoryRouter initialEntries={[url]}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Certificates /></QueryClientProvider></MemoryRouter>);
const rows = async () => screen.findAllByTestId('cert-inventory-row');
function Where() { const l = useLocation(); return <div data-testid="where">{l.pathname}</div>; }

describe('Certificates (lot UI-1)', () => {
  beforeEach(() => { api.inventory.mockReset(); doms.list = []; });

  it('one row per certificate: state, expiry, key location without a click, cran, owner — an agent reads « Backend (agent) »', async () => {
    api.inventory.mockResolvedValue([
      aCert(),
      aCert({ id: 'c2', names: ['api.client.example'], custody: 'ISOLATED', owner: { kind: 'AGENT', consumerId: 'k1', name: 'web-01' }, cran: { kind: 'BACKEND', wish: null, active: null, handover: false, domain: null }, state: 'EXPIRING', daysLeft: 12, staging: true }),
    ]);
    renderIt();
    const [cd, agent] = await rows();
    expect(within(cd).getByTestId('cert-state-badge')).toHaveTextContent('Valid');
    expect(within(cd).getByTestId('key-location')).toHaveTextContent('Key held by CentralDispatch (encrypted)');
    expect(cd).toHaveTextContent('Master');
    expect(within(cd).getByRole('link')).toHaveAttribute('href', '/certificates/c1');
    expect(within(agent).getByTestId('cert-state-badge')).toHaveTextContent('Expiring soon');
    expect(within(agent).getByTestId('key-location')).toHaveTextContent('Key isolated on Backend (agent)');
    expect(agent).toHaveTextContent('Backend (agent)');
    expect(agent).toHaveTextContent(/staging/i); // the canvas' CertStateBadge, reused
    expect(screen.queryByTestId('cran-handover')).toBeNull();
  });

  it('NAV-3 / 3-bis: every machine identity owner (agent, DNS-01 client, Dispatcher, standby host) links to the « Machine identities » tab — for whoever is offered it; CD\'s never', async () => {
    const { useAuthStore } = await import('../../stores/authStore');
    api.inventory.mockResolvedValue([
      aCert(),
      aCert({ id: 'c2', names: ['api.client.example'], owner: { kind: 'AGENT', consumerId: 'k1', name: 'web-01' } }),
      aCert({ id: 'c3', names: ['ci.client.example'], owner: { kind: 'CONSUMER', consumerId: 'k2', name: 'ci-runner' } }),
      aCert({ id: 'c4', names: ['disp.client.example'], owner: { kind: 'DISPATCHER', consumerId: 'k3', name: 'dispatcher:disp-a' } }),
      aCert({ id: 'c5', names: ['standby.client.example'], owner: { kind: 'STANDBY', consumerId: 'k4', name: 'standby:edge-2' } }),
    ]);
    mods.agent = true; useAuthStore.setState({ user: { id: 'u', email: 'a@b.c', role: 'ADMIN' } } as never);
    try {
      const r = renderIt();
      const [cd, ...identities] = await rows();
      expect(within(cd).queryByTestId('cert-owner-link')).toBeNull();
      expect(identities).toHaveLength(4);
      for (const row of identities) expect(within(row).getByTestId('cert-owner-link')).toHaveAttribute('href', '/certificates?view=identities');
      r.unmount();
      useAuthStore.setState({ user: { id: 'u', email: 'a@b.c', role: 'VIEWER' } } as never); // not offered the tab: plain text (lot T6c: an operator is)
      const o = renderIt();
      expect(screen.queryAllByTestId('cert-owner-link')).toHaveLength(0);
      await rows();
      expect(screen.queryAllByTestId('cert-owner-link')).toHaveLength(0);
      o.unmount();
      useAuthStore.setState({ user: { id: 'u', email: 'a@b.c', role: 'ADMIN' } } as never);
      ee.available = false; // the core edition: no tab, plain text
      renderIt();
      await rows();
      expect(screen.queryAllByTestId('cert-owner-link')).toHaveLength(0);
    } finally { mods.agent = false; ee.available = true; useAuthStore.setState({ user: null } as never); }
  });

  it('the global TLS settings: a « Global settings » link to Settings › Certificates (no settings view in the TLS page any more)', async () => {
    api.inventory.mockResolvedValue([]);
    renderIt();
    expect(screen.queryByTestId('cert-configure-link')).toBeNull();
    expect(screen.queryByTestId('tls-view-settings')).toBeNull(); // the global TLS settings live in Settings › Certificates
    expect(screen.getByTestId('tls-global-settings')).toHaveAttribute('href', '/settings/certificates');
    expect(await screen.findByTestId('cert-inventory-empty')).toBeInTheDocument();
  });
  it('shell of the list pages: icon tile + title; the name search filters client-side (no new API call); the table is bounded in its own scroller', async () => {
    api.inventory.mockResolvedValue([aCert(), aCert({ id: 'c2', names: ['api.client.example'] })]);
    renderIt();
    expect(await rows()).toHaveLength(2);
    expect(screen.getByRole('heading', { level: 1 }).parentElement?.previousElementSibling?.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('table').parentElement).toHaveClass('max-w-full', 'overflow-x-auto'); // scrolls here, never the window
    const calls = api.inventory.mock.calls.length;
    await userEvent.type(screen.getByTestId('cert-search'), 'CLIENT');
    expect((await rows()).map((r) => within(r).getByRole('link').getAttribute('href'))).toEqual(['/certificates/c2']);
    await userEvent.clear(screen.getByTestId('cert-search')); await userEvent.type(screen.getByTestId('cert-search'), 'nothing-like-it');
    expect(screen.getByTestId('cert-search-empty')).toBeInTheDocument();
    expect(api.inventory.mock.calls.length).toBe(calls);
    expect(screen.queryByRole('table')).toBeNull();
  });
  it('the whole row opens the detail (site pattern); its action and its own link never double-navigate; the name stays the keyboard target', async () => {
    api.inventory.mockResolvedValue([aCert()]);
    const history: string[] = [];
    function Probe() { const l = useLocation(); history.push(l.pathname); return <div data-testid="detail">{l.pathname}</div>; }
    const mount = () => render(<MemoryRouter initialEntries={['/certificates?view=certificates']}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Routes><Route path="/certificates" element={<Certificates />} /><Route path="/certificates/:id" element={<Probe />} /></Routes></QueryClientProvider></MemoryRouter>);
    const a = mount();
    const [row] = await rows();
    await userEvent.click(within(row).getAllByRole('cell')[2]); // a plain cell (the state)
    expect(screen.getByTestId('detail')).toHaveTextContent('/certificates/c1');
    a.unmount();
    const b = mount();
    const [row2] = await rows();
    const actionCell = within(row2).getAllByRole('cell').slice(-1)[0];
    await userEvent.click(actionCell);
    expect(screen.queryByTestId('detail')).toBeNull(); // the action cell does not navigate
    const link = within(row2).getByRole('link');
    link.focus();
    expect(row2.className).toContain('focus-within:outline'); // visible focus on the whole row
    history.length = 0;
    await userEvent.keyboard('{Enter}');
    expect(screen.getByTestId('detail')).toHaveTextContent('/certificates/c1');
    expect(new Set(history)).toEqual(new Set(['/certificates/c1']));
    b.unmount();
  });
  it('certificates top refonte lot 2: no « Re-check » on the inventory any more (it moved to Settings → Certificates → Surveillance)', async () => {
    api.inventory.mockResolvedValue([]);
    renderIt();
    await screen.findByTestId('cert-inventory-empty');
    expect(screen.queryByTestId('cert-recheck')).toBeNull();
    expect(screen.queryByRole('button', { name: /Re-check|Issue the missing/ })).toBeNull();
  });
  it('lot 3 — the status line, counted on the client: N certificates · M to renew · K failing (the banner\'s source); a filter is said', async () => {
    api.getStatus.mockResolvedValue({ alive: true, state: { active: true, summary: { failing: [] } }, certificates: [], jobs: [] });
    api.inventory.mockResolvedValue([]);
    const a = renderIt();
    expect(await screen.findByTestId('cert-inventory-empty')).toBeInTheDocument();
    expect(screen.getByTestId('cert-counters')).toHaveTextContent('0 certificates · 0 to renew · 0 failing');
    a.unmount();
    api.getStatus.mockResolvedValue({ alive: true, state: { active: true, summary: { failing: [{ names: 'x', notAfter: '', renewFailures: 1, lastError: 'e', nextAttemptAt: null }] } }, certificates: [], jobs: [] });
    api.inventory.mockResolvedValue([aCert(), aCert({ id: 'c2', state: 'EXPIRING' }), aCert({ id: 'c3', state: 'EXPIRING' })]);
    renderIt();
    await rows();
    await waitFor(() => expect(screen.getByTestId('cert-counters')).toHaveTextContent('3 certificates · 2 to renew · 1 failing'));
    expect(screen.getByTestId('cert-counters')).not.toHaveTextContent('filtered');
    await userEvent.selectOptions(screen.getByLabelText('State'), 'EXPIRING');
    await waitFor(() => expect(screen.getByTestId('cert-counters')).toHaveTextContent('filtered list'));
  });
  it('lot 3 — no global action left on the page: information + search + filters (the configuration: the « Settings » view)', async () => {
    api.inventory.mockResolvedValue([]);
    renderIt();
    await screen.findByTestId('cert-inventory-empty');
    expect(screen.queryByRole('group', { name: 'Actions' })).toBeNull();
    expect(screen.getByTestId('tls-global-settings')).toBeInTheDocument(); // the configuration: Settings › Certificates
    expect(screen.getByTestId('cert-search')).toBeInTheDocument();
    for (const l of ['State', 'Expiry', 'TLS termination', 'Owner', 'Sort']) expect(screen.getByLabelText(l)).toBeInTheDocument(); // no filter removed
  });
  it('a handover in progress (wish ≠ where TLS ends now) shows its pill', async () => {
    api.inventory.mockResolvedValue([aCert({ cran: { kind: 'MASTER', wish: 'DISPATCHER', active: 'MASTER', handover: true, domain: { id: 'd1', name: 'shop.example.net' } } })]);
    renderIt();
    await rows();
    const pill = screen.getByTestId('cran-handover');
    expect(pill).toHaveTextContent('to Dispatcher');
    expect(pill).toHaveAttribute('title', expect.stringContaining('TLS still ends on Master'));
  });

  it('filters and sort go to the server; nothing matching says so', async () => {
    api.inventory.mockResolvedValue([aCert()]);
    renderIt();
    await rows();
    expect(api.inventory).toHaveBeenCalledWith({ sort: 'expiry' });
    api.inventory.mockResolvedValue([]);
    await userEvent.selectOptions(screen.getByLabelText('State'), 'FAILING');
    await userEvent.selectOptions(screen.getByLabelText('Expiry'), '7');
    await userEvent.selectOptions(screen.getByLabelText('TLS termination'), 'HANDOVER');
    await userEvent.selectOptions(screen.getByLabelText('Owner'), 'AGENT');
    await userEvent.selectOptions(screen.getByLabelText('Sort'), 'name');
    await waitFor(() => expect(api.inventory).toHaveBeenLastCalledWith({ sort: 'name', state: ['FAILING'], expiringWithinDays: 7, cran: 'HANDOVER', owner: 'AGENT' }));
    expect(await screen.findByTestId('cert-inventory-empty')).toBeInTheDocument();
  });

  it('a redundant covered row: calm label in the list, out of the banner and of the « failing » count; a real failure beside it stays', async () => {
    const failingOf = (names: string) => ({ names, notAfter: '', renewFailures: 3, lastError: 'DNS problem', nextAttemptAt: null });
    api.getStatus.mockResolvedValue({ alive: true, state: { active: true, summary: { failing: [failingOf('shop.example.net'), failingOf('other.test')], servedByMaster: { m: ['x-ABCDEF012345.crt'] } } }, certificates: [], jobs: [] });
    api.inventory.mockResolvedValue([
      aCert({ id: 'wild', names: ['*.example.net'], nameKey: '*.example.net', fingerprint: 'ABCDEF0123456789', cran: { kind: 'MASTER', wish: 'MASTER', active: 'MASTER', handover: false, domain: null } }),
      aCert({ id: 'bare', names: ['shop.example.net'], nameKey: 'shop.example.net', state: 'FAILING', lastError: 'DNS problem' }),
      aCert({ id: 'real', names: ['other.test'], nameKey: 'other.test', state: 'FAILING', lastError: 'DNS problem' }),
    ]);
    renderIt();
    await waitFor(() => expect(screen.getByTestId('cert-counters')).toHaveTextContent('1 failing'));
    const byHref = (id: string) => (screen.getAllByTestId('cert-inventory-row')).find((r) => within(r).getByRole('link').getAttribute('href') === `/certificates/${id}`)!;
    expect(within(byHref('bare')).getByTestId('cert-state-badge')).toHaveTextContent(/covered by \*\.example\.net/);
    expect(within(byHref('real')).getByTestId('cert-state-badge')).toHaveTextContent('Failing');
    const banner = screen.getByTestId('failing-banner');
    expect(banner).toHaveTextContent('1 renewal failing');
    expect(banner).not.toHaveTextContent('shop.example.net');
  });

  it('lot UI-2a: renewals failing are in a banner that filters on them; ?state=FAILING opens on them', async () => {
    api.getStatus.mockResolvedValue({ alive: true, state: { active: true, summary: { failing: [{ names: 'api.example.net', notAfter: '', renewFailures: 2, lastError: 'DNS problem', nextAttemptAt: new Date().toISOString() }] } }, certificates: [], jobs: [] });
    api.inventory.mockResolvedValue([aCert()]);
    const first = renderIt();
    const banner = await screen.findByTestId('failing-banner');
    expect(banner).toHaveTextContent('1 renewal failing');
    expect(banner).toHaveTextContent('api.example.net — DNS problem');
    await userEvent.click(screen.getByRole('button', { name: 'Show the failing certificates' }));
    await waitFor(() => expect(api.inventory).toHaveBeenLastCalledWith({ sort: 'expiry', state: ['FAILING'] }));
    first.unmount();
    api.inventory.mockClear(); // the redundancy hook's own (sort: name) query aside, the list opens filtered
    renderIt('/certificates?state=FAILING');
    await waitFor(() => expect(api.inventory).toHaveBeenCalledWith({ sort: 'expiry', state: ['FAILING'] }));
  });

  it('no dead link: the former ?view=settings[&sub=] redirects to Settings › Certificates, its sub-view kept', async () => {
    api.inventory.mockResolvedValue([]);
    for (const [url, to] of [['/certificates?view=settings&sub=engine', '/settings/certificates/engine'], ['/certificates?view=settings', '/settings/certificates']]) {
      const r = render(<MemoryRouter initialEntries={[url]}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Routes><Route path="/certificates" element={<Certificates />} /><Route path="/settings/*" element={<Where />} /></Routes></QueryClientProvider></MemoryRouter>);
      expect(await screen.findByTestId('where')).toHaveTextContent(to);
      r.unmount();
    }
  });
});
