// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 3 ACME — domain creation wizard, driven through the DOM with the API mocked.
 * Payload identity with the legacy form is pinned in wizard/payload.test.ts;
 * here: step flow, the blocking-but-skippable DNS challenge, the conditional
 * DynHost step, partial failure handling, returnTo and draft resume.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import DomainNew from './DomainNew';

const api = vi.hoisted(() => ({
  createDomain: vi.fn(async (d: Record<string, unknown>) => ({ data: { id: 'd1', ...d } })),
  checkDelegation: vi.fn(),
  checkBlocker: vi.fn(),
  saveConfig: vi.fn(async () => ({ data: {} })),
  setupLocal: vi.fn(async () => ({ data: {} })),
  settings: { acmeDelegationZone: 'example.net' } as Record<string, unknown>,
}));
vi.mock('../../services/api', () => ({
  domainApi: { createDomain: api.createDomain, checkDelegation: api.checkDelegation, checkBlocker: api.checkBlocker },
  traefikApi: { getInstances: async () => ({ data: [{ id: 'i1', name: 'master', role: 'MASTER' }] }) },
  dnsApi: { setupLocal: api.setupLocal },
  dynhostApi: { saveConfig: api.saveConfig },
  settingsApi: { getSettings: async () => ({ data: api.settings }) },
  ovhApi: { getCredentials: async () => ({ data: [{ id: 'c1', name: 'hub', endpoint: 'ovh-eu' }] }) },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, d?: string | Record<string, unknown>) => (typeof d === 'string' ? d : k) }) }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

const DELEGATED = { name: 'example.fr', local: false, hubZone: 'example.net', managedByHub: false, expectedCname: '_acme-challenge.example.net', foundCname: '_acme-challenge.example.net', delegated: true, nameservers: ['ns1'], warning: null };
const MISSING = { ...DELEGATED, foundCname: null, delegated: false };
// L3: acmeCredentialId null = hub delegation (the default), always on the wire.
const EXPECTED_PAYLOAD = { name: 'example.fr', description: '', traefikId: 'i1', certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD', wildcardSans: [], wwwRedirect: 'NONE', forceHttps: true, acmeCredentialId: null };

function renderPage(entry = '/domains/new') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/domains/new" element={<DomainNew />} />
          <Route path="/domains/:id" element={<div data-testid="detail" />} />
          <Route path="/services/new" element={<div data-testid="service-new" />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}
const next = () => userEvent.click(screen.getByRole('button', { name: 'domains:wizard.next' }));
// The Create button is disabled for a short settle window after reaching the summary (double-click guard).
const create = async () => { await waitFor(() => expect(screen.getByRole('button', { name: 'domains:wizard.create' })).toBeEnabled(), { timeout: 2000 }); await userEvent.click(screen.getByRole('button', { name: 'domains:wizard.create' })); };
const onStep = (k: string) => screen.getByRole('button', { name: new RegExp(`domains:wizard.steps.${k}`) }).getAttribute('aria-current') === 'step';
async function fillStep1(name = 'example.fr') {
  await userEvent.type(screen.getByLabelText('domains:wizard.name'), name);
  await waitFor(() => expect((screen.getByLabelText('domains:general.traefikInstance') as HTMLSelectElement).options.length).toBe(2));
  await userEvent.selectOptions(screen.getByLabelText('domains:general.traefikInstance'), 'i1');
}

describe('DomainNew wizard', () => {
  beforeEach(() => { sessionStorage.clear(); api.createDomain.mockClear(); api.saveConfig.mockClear(); api.setupLocal.mockClear(); api.checkDelegation.mockReset(); api.checkBlocker.mockReset(); toast.error.mockClear(); api.settings = { acmeDelegationZone: 'example.net' }; });

  it('happy path: delegation verified → creates with the legacy payload and opens the domain', async () => {
    api.checkDelegation.mockResolvedValue({ data: DELEGATED });
    renderPage();
    await next(); expect(onStep('domain')).toBe(true); // name required
    await fillStep1(); await next(); expect(onStep('routing')).toBe(true);
    await next(); expect(onStep('challenge')).toBe(true);
    expect(await screen.findByTestId('expected-cname')).toHaveTextContent('_acme-challenge.example.fr CNAME _acme-challenge.example.net');
    await next(); expect(onStep('challenge')).toBe(true); // verify first
    await userEvent.click(screen.getByRole('button', { name: /challenge.verify$/ }));
    await screen.findByRole('status');
    await next(); expect(onStep('summary')).toBe(true);
    await create();
    await waitFor(() => expect(api.createDomain).toHaveBeenCalledWith(EXPECTED_PAYLOAD));
    expect(await screen.findByTestId('detail')).toBeInTheDocument();
    expect(api.saveConfig).not.toHaveBeenCalled();
  });

  it('CNAME missing blocks Next; "continue anyway" unblocks and the summary warns', async () => {
    api.checkDelegation.mockResolvedValue({ data: MISSING });
    renderPage();
    await fillStep1(); await next(); await next();
    await userEvent.click(screen.getByRole('button', { name: /challenge.verify$/ }));
    await screen.findByRole('alert');
    await next(); expect(onStep('challenge')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'domains:wizard.challenge.continueAnyway' }));
    await next(); expect(onStep('summary')).toBe(true);
    expect(screen.getByRole('alert')).toHaveTextContent('challengeUnverified');
  });

  it('no hub zone configured → passable warning, Next works without verifying', async () => {
    api.settings = { acmeDelegationZone: null };
    renderPage();
    await fillStep1(); await next(); await next();
    expect(await screen.findByRole('alert')).toHaveTextContent('challenge.noHub');
    await next(); expect(onStep('summary')).toBe(true);
    expect(api.checkDelegation).not.toHaveBeenCalled();
  });

  it('local-suffix domain → no challenge step (3 steps), strong warning that must be acknowledged (S6), no provider select', async () => {
    renderPage();
    await fillStep1('nas.lan');
    expect(screen.getAllByRole('button', { name: /domains:wizard.steps\./ })).toHaveLength(3);
    expect(screen.queryByLabelText('DNS Provider')).toBeNull();
    // A4: an internally-resolved domain cannot do HTTP-01 — option disabled, reason shown
    expect((screen.getByRole('radio', { name: 'domains:certMode.HTTP_PER_HOST.name' }) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByRole('note')).toHaveTextContent('domains:certMode.locked');
    expect(screen.getByRole('alert')).toHaveTextContent('domains:wizard.localHint');
    await next(); expect(onStep('domain')).toBe(true); // blocked until acknowledged
    expect(toast.error).toHaveBeenCalledWith('domains:wizard.localAckRequired');
    await userEvent.click(screen.getByRole('checkbox', { name: 'domains:wizard.localAck' }));
    await next(); await next(); expect(onStep('summary')).toBe(true);
    expect(screen.getByText('domains:wizard.summary.challengeLocal')).toBeInTheDocument();
    expect(screen.getByText(/domains:wizard.summary.localNoPublicCert/)).toBeInTheDocument();
  });

  it('A4: HTTP-01 (per host) → no challenge/delegation step, summary says so, payload carries certMode', async () => {
    renderPage();
    await fillStep1();
    expect(screen.getAllByRole('button', { name: /domains:wizard.steps\./ })).toHaveLength(4);
    await userEvent.click(screen.getByRole('radio', { name: 'domains:certMode.HTTP_PER_HOST.name' }));
    expect(screen.getAllByRole('button', { name: /domains:wizard.steps\./ })).toHaveLength(3); // challenge step gone
    await next(); expect(onStep('routing')).toBe(true);
    await next(); expect(onStep('summary')).toBe(true);
    expect(api.checkDelegation).not.toHaveBeenCalled();
    expect(screen.getByText('domains:wizard.summary.challengeHttp')).toBeInTheDocument();
    expect(screen.getByText('domains:certMode.HTTP_PER_HOST.name')).toBeInTheDocument();
    await create();
    await waitFor(() => expect(api.createDomain).toHaveBeenCalledWith({ ...EXPECTED_PAYLOAD, certMode: 'HTTP_PER_HOST' }));
  });

  it('A4: requesting the internal DNS zone locks the mode back to DNS-01', async () => {
    renderPage();
    await fillStep1();
    await userEvent.click(screen.getByRole('radio', { name: 'domains:certMode.HTTP_PER_HOST.name' }));
    await userEvent.click(screen.getByRole('checkbox', { name: /resolve locally via internal DNS/ }));
    const http = screen.getByRole('radio', { name: 'domains:certMode.HTTP_PER_HOST.name' }) as HTMLInputElement;
    await waitFor(() => expect(http.disabled).toBe(true));
    expect((screen.getByRole('radio', { name: 'domains:certMode.DNS_WILDCARD.name' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getAllByRole('button', { name: /domains:wizard.steps\./ })).toHaveLength(4); // challenge step back
  });

  it('DynHost step only when asked; creds required; a DynHost failure keeps the domain and shows the outcome', async () => {
    api.checkDelegation.mockResolvedValue({ data: DELEGATED });
    api.saveConfig.mockRejectedValueOnce({ response: { status: 400, data: { error: 'provider and hostname are required' } } });
    renderPage();
    await fillStep1();
    await userEvent.click(screen.getByRole('checkbox', { name: /wantDynHost/ }));
    expect(screen.getAllByRole('button', { name: /domains:wizard.steps\./ })).toHaveLength(5);
    await next(); await next();
    await userEvent.click(screen.getByRole('button', { name: /challenge.verify$/ })); await screen.findByRole('status');
    await next(); expect(onStep('dynhost')).toBe(true);
    await next(); expect(onStep('dynhost')).toBe(true); // username/password required
    await userEvent.type(screen.getByLabelText('domains:wizard.dynhost.username'), 'user');
    await userEvent.type(screen.getByLabelText('domains:wizard.dynhost.password'), 'secret');
    await next(); expect(onStep('summary')).toBe(true);
    await create();
    await waitFor(() => expect(api.saveConfig).toHaveBeenCalledWith('d1', { provider: 'OVH', hostname: 'example.fr', enabled: true, checkInterval: 300, username: 'user', password: 'secret' }));
    const outcome = await screen.findByTestId('creation-outcome');
    expect(outcome).toHaveTextContent('outcomeDomainOk');
    expect(outcome).toHaveTextContent('outcomeDynhostFailed');
    expect(screen.getByRole('link', { name: 'domains:wizard.summary.openDomain' })).toHaveAttribute('href', '/domains/d1');
    expect(screen.queryByTestId('detail')).toBeNull(); // stayed on the wizard
  });

  it('internal DNS zone requested on a public name → TXT blocker panel in the challenge step, blocking until verified ok or skipped', async () => {
    api.checkDelegation.mockResolvedValue({ data: DELEGATED });
    api.checkBlocker.mockResolvedValue({ data: { name: 'lab.example.fr', label: 'lab', parentZone: 'example.fr', expectedTxt: 'x', txtPresent: false, txtValue: null, probeName: 'p', cascadeAuthoritative: 'nxdomain', cascadePublic: [{ resolver: '1.1.1.1', result: 'leaks' }, { resolver: '8.8.8.8', result: 'nxdomain' }], nameservers: [], ok: false, warning: null } });
    renderPage();
    await fillStep1('lab.example.fr');
    await userEvent.click(screen.getByRole('checkbox', { name: /resolve locally via internal DNS/ }));
    await next(); await next();
    expect(screen.getByTestId('txt-blocker')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /challenge.verify$/ })); await screen.findByRole('status');
    await next(); expect(onStep('challenge')).toBe(true); // delegation ok but blocker not verified → blocked
    await userEvent.click(screen.getByRole('button', { name: /domains:blocker.verify$/ }));
    await screen.findByTestId('txt-blocker-result');
    await next(); expect(onStep('challenge')).toBe(true); // leaks → still blocked
    await userEvent.click(screen.getByRole('button', { name: 'domains:blocker.continueAnyway' }));
    await next(); expect(onStep('summary')).toBe(true);
  });

  it('returnTo: goes back to the caller with the pending domain id', async () => {
    api.checkDelegation.mockResolvedValue({ data: DELEGATED });
    renderPage('/domains/new?returnTo=/services/new');
    await fillStep1(); await next(); await next();
    await userEvent.click(screen.getByRole('button', { name: /challenge.verify$/ })); await screen.findByRole('status');
    await next();
    await create();
    expect(await screen.findByTestId('service-new')).toBeInTheDocument();
    expect(sessionStorage.getItem('pendingDomainId')).toBe('d1');
  });

  it('regression: a draft saved before the provider removal creates the domain WITHOUT provider (strict backend)', async () => {
    api.checkDelegation.mockResolvedValue({ data: DELEGATED });
    sessionStorage.setItem('domainNew.draft', JSON.stringify({ domain: { name: 'example.fr', description: '', provider: 'MANUAL', traefikId: 'i1', certificateType: 'LETSENCRYPT', wildcardSans: [], wwwRedirect: 'NONE', forceHttps: true }, options: { setupLocalDns: false, wantDynHost: false, dnsCredentialId: '' } }));
    renderPage();
    await waitFor(() => expect((screen.getByLabelText('domains:wizard.name') as HTMLInputElement).value).toBe('example.fr'));
    await next(); await next(); expect(onStep('challenge')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: /challenge.verify$/ })); await screen.findByRole('status');
    await next(); expect(onStep('summary')).toBe(true);
    await create();
    await waitFor(() => expect(api.createDomain).toHaveBeenCalledTimes(1));
    const body = api.createDomain.mock.calls[0][0] as Record<string, unknown>;
    expect(body).not.toHaveProperty('provider');
    expect(body).toEqual(EXPECTED_PAYLOAD); // certMode defaulted, nothing else
  });

  it('regression: ONE click on Next into the summary must never submit — the clicked node is not reused as Create', async () => {
    api.checkDelegation.mockResolvedValue({ data: DELEGATED });
    renderPage();
    await fillStep1();
    await next(); await next(); expect(onStep('challenge')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: /challenge.verify$/ })); await screen.findByRole('status');
    const nextNode = screen.getByRole('button', { name: 'domains:wizard.next' }) as HTMLButtonElement;
    fireEvent.click(nextNode);
    expect(onStep('summary')).toBe(true);
    const createNode = screen.getByRole('button', { name: 'domains:wizard.create' }) as HTMLButtonElement;
    expect(createNode).not.toBe(nextNode);
    expect(nextNode.isConnected).toBe(false);
    expect(nextNode.type).toBe('button');
    expect(api.createDomain).not.toHaveBeenCalled();
  });

  it('regression: a submit right after reaching the summary is refused; Create works once settled', async () => {
    api.checkDelegation.mockResolvedValue({ data: DELEGATED });
    renderPage();
    await fillStep1();
    await next(); await next(); expect(onStep('challenge')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: /challenge.verify$/ })); await screen.findByRole('status');
    fireEvent.click(screen.getByRole('button', { name: 'domains:wizard.next' }));
    const createBtn = screen.getByRole('button', { name: 'domains:wizard.create' });
    expect(createBtn).toBeDisabled();
    fireEvent.click(createBtn); fireEvent.submit(createBtn.closest('form')!);
    expect(onStep('summary')).toBe(true);
    expect(api.createDomain).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('button', { name: 'domains:wizard.create' })).toBeEnabled(), { timeout: 2000 });
    await userEvent.click(screen.getByRole('button', { name: 'domains:wizard.create' }));
    await waitFor(() => expect(api.createDomain).toHaveBeenCalledTimes(1));
  });

  it('draft: values AND step survive a remount', async () => {
    const first = renderPage();
    await fillStep1(); await next(); expect(onStep('routing')).toBe(true);
    first.unmount();
    renderPage();
    expect(onStep('routing')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'domains:wizard.previous' }));
    expect(screen.getByLabelText('domains:wizard.name')).toHaveValue('example.fr');
  });
});
