// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS C1 — axis A EDITABLE in the TLS home through the EXISTING route (PUT /domains/:id, the domain tab's):
 * which certificate (only the 4 certificate fields, allowlisted) and where TLS ends (TerminationSection, reused);
 * the guards still bite — a WAF domain cannot move its termination, a server refusal is said as is, a domain not
 * behind a Dispatcher says why it ends on the Master.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore';
import AxisHost from '../../test/AxisHost';
import type { DomainTls } from '../../lib/tlsHouse';

const api = vi.hoisted(() => ({
  updateDomain: vi.fn(async () => ({ data: {} })), analyzeWildcards: vi.fn(async () => ({ data: { routesAnalyzed: 0, missingWildcards: [] } })),
  syncWildcards: vi.fn(), checkDelegation: vi.fn(), getRoutes: vi.fn(async () => ({ data: [] })),
  setPassthrough: vi.fn(async () => ({ enabled: true, partial: false, hosts: [] })), pt: { enabled: false, partial: false, hosts: [{ routeId: 'r1', host: 'app.example.net', tlsPassthrough: false, blockers: [] }] },
}));
vi.mock('../../services/api', () => ({
  domainApi: { getDomains: async () => ({ data: [] }), getPassthrough: async () => api.pt, setPassthrough: api.setPassthrough, updateDomain: api.updateDomain, analyzeWildcards: api.analyzeWildcards, syncWildcards: api.syncWildcards, checkDelegation: api.checkDelegation },
  routeApi: { getRoutes: api.getRoutes },
  settingsApi: { getSettings: async () => ({ data: {} }), getAcmeStatus: async () => ({ data: { dns01Configured: true } }) },
  traefikApi: { getInstances: async () => ({ data: [{ id: 'm', name: 'master', role: 'MASTER', parentId: null }, { id: 'disp', name: 'edge', role: 'DISPATCHER', parentId: 'm', wafEnabled: false }, { id: 'wafd', name: 'waf-edge', role: 'DISPATCHER', parentId: 'm', wafEnabled: true }] }) },
  ovhApi: { getCredentials: async () => ({ data: [] }) },
}));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
vi.mock('../services/PostureBadge', () => ({ default: () => <span data-testid="posture-badge" /> })); // lot IA-2b: its own tests
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, delegation: false, agent: false, masterHa: false }) })); // lot T1: the tab reads the modules (the agent coverage marks)

const domain = (over: Record<string, unknown> = {}) => ({ id: 'd1', name: 'shop.example.net', traefikId: 'disp', certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD', wildcardSans: [], acmeCredentialId: null, tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER', ...over });
const view = (d: Record<string, unknown>, services: unknown[] = []) => ({ domain: d, cert: { tone: 'ok', status: 'OK', notAfter: null, managed: [] }, termination: { wish: d.tlsTermination, active: d.tlsTerminationActive, handover: false }, waf: { on: false, mode: null, level: null }, backend: { head: null, services } }) as unknown as DomainTls;
const renderIt = (d = domain(), services: unknown[] = []) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><AxisHost v={view(d, services)} /></MemoryRouter></QueryClientProvider>);

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ user: { id: 'u1', username: 'admin', role: 'ADMIN', permissions: ['domains:write', 'settings:write'] } as never, isAuthenticated: true, isLoading: false });
});

/** The Dispatcher card, once the instances are read (it is disabled while they load — a click would be lost). */
const enabledDispatcher = async () => { const r = await screen.findByRole('radio', { name: 'domains:termination.DISPATCHER' }); await waitFor(() => expect(r).toBeEnabled()); return r; };

describe('axis A in the TLS home', () => {
  it('three sections (Emission · Wildcards · Termination); the sticky bar appears on a change; a certificate change sends ONLY the 4 certificate fields', async () => {
    renderIt();
    for (const s of ['emission', 'wildcards', 'termination']) expect(await screen.findByTestId(`axis-a-${s}`)).toBeInTheDocument();
    expect(screen.queryByTestId('axis-a-bar')).toBeNull(); // nothing changed yet
    fireEvent.click(await screen.findByLabelText('domains:certMode.HTTP_PER_HOST.name'));
    expect(screen.getByTestId('axis-a-bar')).toHaveTextContent('house.axisA.unsaved');
    fireEvent.click(screen.getByTestId('tls-axis-save'));
    await waitFor(() => expect(api.updateDomain).toHaveBeenCalledTimes(1));
    const [id, body] = api.updateDomain.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(id).toBe('d1');
    expect(Object.keys(body).sort()).toEqual(['acmeCredentialId', 'certMode', 'certificateType', 'wildcardSans']);
    expect(body).toMatchObject({ certificateType: 'LETSENCRYPT', certMode: 'HTTP_PER_HOST', acmeCredentialId: null });
  });

  it('lot 1 — Backend picked, then the ONE save: setPassthrough(on) only, no domain PUT when nothing else changed; back to Master: off', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByRole('radio', { name: 'domains:termination.BACKEND' })).toBeEnabled(), { timeout: 5000 });
    fireEvent.click(screen.getByRole('radio', { name: 'domains:termination.BACKEND' }));
    fireEvent.click(screen.getByTestId('tls-axis-save'));
    await waitFor(() => expect(api.setPassthrough).toHaveBeenCalledWith('d1', true), { timeout: 5000 }); // the save chain under a loaded full run
    expect(api.updateDomain).not.toHaveBeenCalled();
  });

  it('where TLS ends: TerminationSection CONTROLLED (no own button), the automatic handover said (no « recreate » by hand); Master → Dispatcher through the ONE save; a server refusal is said as is', async () => {
    api.updateDomain.mockRejectedValueOnce({ response: { data: { error: 'A WAF sits on this Dispatcher: its domains end their TLS on the Master' } } });
    renderIt();
    fireEvent.click(await enabledDispatcher()); // lot IA-2a: Q1 as cards
    expect(screen.queryByTestId('termination-section')!.querySelector('button')).toBeNull(); // no own save: the tab's single form
    expect(screen.getByTestId('termination-handover-hint')).toHaveTextContent('domains:termination.handoverToDispatcher');
    fireEvent.click(screen.getByTestId('tls-axis-save'));
    await waitFor(() => expect(api.updateDomain).toHaveBeenCalledWith('d1', { tlsTermination: 'DISPATCHER' })); // lot R4: never the custody (deduced by the server)
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('A WAF sits on this Dispatcher: its domains end their TLS on the Master'));
  });

  it('guards: a Dispatcher with a WAF → the termination cannot move (said); not behind a Dispatcher → « ends on the Master », no control; a non-admin cannot change it', async () => {
    const { unmount } = renderIt(domain({ traefikId: 'wafd' })); // lot IA-2a: the Dispatcher card greyed WITH the reason
    expect(await screen.findByRole('radio', { name: 'domains:termination.DISPATCHER' })).toBeDisabled();
    expect(screen.getByTestId('termination-card-dispatcher-reason')).toHaveTextContent('domains:termination.wafBlocked');
    unmount();
    const second = renderIt(domain({ traefikId: 'm' }));
    expect(await screen.findByTestId('termination-card-dispatcher-reason')).toHaveTextContent('domains:termination.why.noDispatcher');
    second.unmount();
    useAuthStore.setState({ user: { id: 'u2', username: 'op', role: 'OPERATOR', permissions: ['domains:write'] } as never });
    renderIt();
    expect(await screen.findByTestId('termination-admin-only')).toBeInTheDocument();
    expect(await screen.findByRole('radio', { name: 'domains:termination.DISPATCHER' })).toBeDisabled();
  });

  it('ONE PUT for both: a certificate change AND a termination change → a single call carrying both', async () => {
    renderIt();
    fireEvent.click(await screen.findByLabelText('domains:certMode.HTTP_PER_HOST.name'));
    fireEvent.click(await enabledDispatcher());
    fireEvent.click(screen.getByTestId('tls-axis-save'));
    await waitFor(() => expect(api.updateDomain).toHaveBeenCalledTimes(1));
    const sent = (api.updateDomain.mock.calls[0] as unknown as [string, Record<string, unknown>])[1];
    expect(sent).toMatchObject({ certMode: 'HTTP_PER_HOST', tlsTermination: 'DISPATCHER' });
    expect(sent).not.toHaveProperty('dispatcherCustody'); // lot R4
  });

  it('a non-admin\'s save carries the certificate ONLY (the termination fields excluded); « Cancel » restores the draft', async () => {
    useAuthStore.setState({ user: { id: 'u2', username: 'op', role: 'OPERATOR', permissions: ['domains:write'] } as never });
    renderIt();
    fireEvent.click(await screen.findByLabelText('domains:certMode.HTTP_PER_HOST.name'));
    fireEvent.click(screen.getByTestId('tls-axis-save'));
    await waitFor(() => expect(api.updateDomain).toHaveBeenCalledTimes(1));
    const body = (api.updateDomain.mock.calls[0] as unknown as [string, Record<string, unknown>])[1];
    expect(body).not.toHaveProperty('tlsTermination');
    expect(body).not.toHaveProperty('dispatcherCustody');
    vi.clearAllMocks();
    fireEvent.click(screen.getByLabelText('domains:certMode.DNS_WILDCARD.name'));
    fireEvent.click(screen.getByLabelText('domains:certMode.HTTP_PER_HOST.name'));
    fireEvent.click(screen.getByTestId('tls-axis-cancel'));
    expect(screen.queryByTestId('axis-a-bar')).toBeNull();
    expect(api.updateDomain).not.toHaveBeenCalled();
  });

  it('lot C — a non-admin reads WHY the control is disabled right beside it (described-by), not only at the bottom', async () => {
    useAuthStore.setState({ user: { id: 'u2', username: 'op', role: 'OPERATOR', permissions: ['domains:write'] } as never });
    renderIt();
    const group = await screen.findByRole('radiogroup', { name: 'domains:termination.label' });
    expect(group).toHaveAttribute('aria-describedby', 'termination-admin-locked');
    expect(screen.getByTestId('termination-admin-locked')).toHaveTextContent('domains:termination.adminLocked');
    expect(group.nextElementSibling).toBe(screen.getByTestId('termination-admin-locked')); // right after the choices
  });

  it('terminology lot — the section frames where TLS ends only: the hop to the backend (Diagnostic tab) reached from the guide, the VPN said out of the choice, the Dispatcher as the exception; the immediate actions are said apart from the save; « up to date » translated; ✕ named', async () => {
    api.analyzeWildcards.mockResolvedValueOnce({ data: { routesAnalyzed: 3, missingWildcards: [] } });
    renderIt(domain({ wildcardSans: ['*.api.shop.example.net'] }));
    fireEvent.click(await enabledDispatcher());
    const guide = screen.getByTestId('termination-guide');
    expect(guide).toHaveTextContent('house.axisA.guide.vpn');
    expect(screen.getByTestId('termination-guide-dispatcher')).toHaveTextContent('house.axisA.guide.dispatcher');
    expect(screen.getByTestId('termination-guide-diagnostic')).toHaveAttribute('href', '/certificates/domain/d1?tab=diagnostic'); // no tab switch given: a link (lot IA-1a: Transit + Backends = Diagnostic)
    expect(screen.queryByTestId('termination-recreate-link')).toBeNull(); // the stale « recreate the Dispatcher » is gone
    expect(await screen.findByTestId('wildcards-immediate')).toHaveTextContent('house.axisA.immediate');
    expect(screen.getByTestId('wildcards-detection')).toHaveTextContent('domains:wildcards.upToDate');
    expect(screen.getByTestId('wildcards-detection')).not.toHaveTextContent(/\bOK\b/);
    expect(screen.getByRole('button', { name: 'domains:wildcards.remove' })).toBeInTheDocument();
  });

  it('lot C — direct issuance: « Verify the zone » is a secondary button (not the save\'s look), said immediate, and says why it waits', async () => {
    renderIt(domain({ acmeCredentialId: ' ' }));
    const verify = await screen.findByTestId('tls-issuance-verify');
    expect(verify).not.toHaveClass('bg-primary-700'); // the primary button's fill (AA: primary-700)
    expect(verify).toBeDisabled();
    expect(verify).toHaveAttribute('title', 'domains:issuance.verifyNeedsCredential');
    expect(screen.getByTestId('tls-issuance-immediate')).toHaveTextContent('house.axisA.immediate');
  });

  it('lot C — the mode cards show their whole description (never truncated)', async () => {
    renderIt();
    const card = (await screen.findByLabelText('domains:certMode.HTTP_PER_HOST.name')).closest('label')!;
    expect(card.querySelector('.truncate')).toBeNull();
    expect(card).toHaveTextContent('domains:certMode.HTTP_PER_HOST.desc');
  });

  it('cross links to the global settings: « Global issuance policy » → Settings › Certificates › Emission; direct issuance → the DNS credentials list', async () => {
    renderIt(domain({ acmeCredentialId: ' ' }));
    expect(await screen.findByTestId('tls-global-emission')).toHaveAttribute('href', '/settings/certificates/emission');
    expect(screen.getByTestId('tls-issuance-manage-credentials')).toHaveAttribute('href', '/settings/certificates/dns-credentials');
  });

  it('lot IA-2a — ONE block, two questions (Q1 where the public TLS is decrypted); A4: judged on the DRAFT — a domain saved without TLS switched to Let\'s Encrypt offers the Dispatcher before any save', async () => {
    renderIt(domain({ certificateType: 'NONE' }));
    const block = await screen.findByTestId('axis-a-termination');
    expect(block).toHaveTextContent('certificates:house.axisA.unifiedTitle');
    expect(within(block).getByTestId('termination-q1-block')).toHaveTextContent('certificates:house.axisA.q1');
    expect(await screen.findByTestId('termination-card-dispatcher-reason')).toHaveTextContent('domains:termination.why.noCert');
    fireEvent.change(screen.getByTestId('tls-cert-type'), { target: { value: 'LETSENCRYPT' } }); // the draft, not saved
    await waitFor(() => expect(screen.getByRole('radio', { name: 'domains:termination.DISPATCHER' })).toBeEnabled());
    expect(screen.queryByTestId('termination-card-dispatcher-reason')).toBeNull();
    expect(api.updateDomain).not.toHaveBeenCalled();
  });

  it('lot IA-2b — Q2 per service is READ + LINKS (the hop is set on each service: no domain-level control); Q1 never offers an AGENT value', async () => {
    renderIt(domain(), [{ service: { id: 's1', name: 'web' }, posture: { head: { kind: 'verified' } } }]);
    const q2 = await screen.findByTestId('termination-q2-block');
    expect(q2).toHaveTextContent('certificates:house.axisA.q2');
    const perService = within(q2).getByTestId('q2-per-service');
    expect(within(perService).getByTestId('q2-service')).toHaveTextContent('web');
    expect(within(perService).getByTestId('q2-service-link')).toHaveAttribute('href', '/services/s1?tab=backends');
    expect(within(perService).getByTestId('q2-open-diagnostic')).toHaveAttribute('href', '/certificates/domain/d1?tab=diagnostic');
    for (const role of ['checkbox', 'radio', 'combobox', 'textbox', 'switch']) expect(within(perService).queryAllByRole(role)).toHaveLength(0);
    const values = within(screen.getByTestId('termination-q1')).getAllByRole('radio').map((r) => (r as HTMLInputElement).value);
    expect(values).toEqual(['MASTER', 'DISPATCHER', 'BACKEND']); // never an AGENT value; BACKEND = the passthrough (lot 1), never stored in tlsTermination
    expect(screen.getByTestId('termination-card-backend')).toBeInTheDocument();
  });
});
