// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS C1 — axis A EDITABLE in the TLS home through the EXISTING route (PUT /domains/:id, the domain tab's):
 * which certificate (only the 4 certificate fields, allowlisted) and where TLS ends (TerminationSection, reused);
 * the guards still bite — a WAF domain cannot move its termination, a server refusal is said as is, a domain not
 * behind a Dispatcher says why it ends on the Master.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore';
import TlsAxisA from './TlsAxisA';
import type { DomainTls } from '../../lib/tlsHouse';

const api = vi.hoisted(() => ({
  updateDomain: vi.fn(async () => ({ data: {} })), analyzeWildcards: vi.fn(async () => ({ data: { routesAnalyzed: 0, missingWildcards: [] } })),
  syncWildcards: vi.fn(), checkDelegation: vi.fn(), getRoutes: vi.fn(async () => ({ data: [] })),
}));
vi.mock('../../services/api', () => ({
  domainApi: { updateDomain: api.updateDomain, analyzeWildcards: api.analyzeWildcards, syncWildcards: api.syncWildcards, checkDelegation: api.checkDelegation },
  routeApi: { getRoutes: api.getRoutes },
  settingsApi: { getSettings: async () => ({ data: {} }), getAcmeStatus: async () => ({ data: { dns01Configured: true } }) },
  traefikApi: { getInstances: async () => ({ data: [{ id: 'm', name: 'master', role: 'MASTER', parentId: null }, { id: 'disp', name: 'edge', role: 'DISPATCHER', parentId: 'm', wafEnabled: false }, { id: 'wafd', name: 'waf-edge', role: 'DISPATCHER', parentId: 'm', wafEnabled: true }] }) },
  ovhApi: { getCredentials: async () => ({ data: [] }) },
}));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const domain = (over: Record<string, unknown> = {}) => ({ id: 'd1', name: 'shop.example.net', traefikId: 'disp', certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD', wildcardSans: [], acmeCredentialId: null, tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER', ...over });
const view = (d: Record<string, unknown>) => ({ domain: d, cert: { tone: 'ok', status: 'OK', notAfter: null, managed: [] }, termination: { wish: d.tlsTermination, active: d.tlsTerminationActive, handover: false }, waf: { on: false, mode: null, level: null }, backend: { head: null, services: [] } }) as unknown as DomainTls;
const renderIt = (d = domain()) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><TlsAxisA v={view(d)} /></MemoryRouter></QueryClientProvider>);

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ user: { id: 'u1', username: 'admin', role: 'ADMIN', permissions: ['domains:write', 'settings:write'] } as never, isAuthenticated: true, isLoading: false });
});

describe('axis A in the TLS home', () => {
  it('which certificate: the domain tab\'s selectors; Save sends ONLY the 4 certificate fields to PUT /domains/:id', async () => {
    renderIt();
    expect(screen.queryByTestId('tls-cert-save')).toBeNull(); // nothing changed yet
    fireEvent.click(await screen.findByLabelText('domains:certMode.HTTP_PER_HOST.name'));
    fireEvent.click(await screen.findByTestId('tls-cert-save'));
    await waitFor(() => expect(api.updateDomain).toHaveBeenCalledTimes(1));
    const [id, body] = api.updateDomain.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(id).toBe('d1');
    expect(Object.keys(body).sort()).toEqual(['acmeCredentialId', 'certMode', 'certificateType', 'wildcardSans']);
    expect(body).toMatchObject({ certificateType: 'LETSENCRYPT', certMode: 'HTTP_PER_HOST', acmeCredentialId: null });
  });

  it('where TLS ends: TerminationSection reused — Master → Dispatcher saved through PUT /domains/:id; a server refusal (validateTermination) is said as is', async () => {
    api.updateDomain.mockRejectedValueOnce({ response: { data: { error: 'A WAF sits on this Dispatcher: its domains end their TLS on the Master' } } });
    renderIt();
    const select = await screen.findByLabelText('domains:termination.label') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'DISPATCHER' } });
    fireEvent.click(screen.getByRole('button', { name: 'domains:termination.save' }));
    await waitFor(() => expect(api.updateDomain).toHaveBeenCalledWith('d1', { tlsTermination: 'DISPATCHER', dispatcherCustody: 'ISOLATED' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('A WAF sits on this Dispatcher: its domains end their TLS on the Master'));
  });

  it('guards: a Dispatcher with a WAF → the termination cannot move (said); not behind a Dispatcher → « ends on the Master », no control; a non-admin cannot change it', async () => {
    const { unmount } = renderIt(domain({ traefikId: 'wafd' }));
    expect(await screen.findByTestId('termination-waf')).toBeInTheDocument();
    expect(screen.queryByLabelText('domains:termination.label')).toBeNull();
    unmount();
    const second = renderIt(domain({ traefikId: 'm' }));
    expect(await screen.findByTestId('tls-termination-fixed')).toBeInTheDocument();
    second.unmount();
    useAuthStore.setState({ user: { id: 'u2', username: 'op', role: 'OPERATOR', permissions: ['domains:write'] } as never });
    renderIt();
    expect(await screen.findByTestId('termination-admin-only')).toBeInTheDocument();
    expect(screen.getByLabelText('domains:termination.label')).toBeDisabled();
  });
});
