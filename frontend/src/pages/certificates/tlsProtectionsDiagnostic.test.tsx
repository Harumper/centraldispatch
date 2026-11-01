// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot IA-1b — the Protections and Diagnostic tabs are READ + LINKS, never a second place to edit:
 *  - Protections: the WAF (its page edits it), lan-only finally visible (state, ranges, who applies it, the exception),
 *    HTTPS and www / apex redirections — each linking to the ONE place that edits it (domain General tab, Settings › DNS);
 *  - Diagnostic: the Transit graph, then the hop to the backend per service with BOTH of the service's places (E1, E2).
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '../../stores/authStore';
import TlsProtections from './TlsProtections';
import TlsDiagnostic from './TlsDiagnostic';
import type { DomainTls } from '../../lib/tlsHouse';

const st = vi.hoisted(() => ({ lanRanges: ['10.0.60.0/24'] as string[] }));
vi.mock('../../services/api', () => ({ settingsApi: { getSettings: async () => ({ data: { lanRanges: st.lanRanges } }) } }));
vi.mock('../domains/DomainWafTab', () => ({ default: () => <a href="/waf/disp?tab=domains&domain=d1" data-testid="domain-waf-manage">waf</a> }));
vi.mock('../domains/transit/TransitTlsSection', () => ({ default: () => <section data-testid="transit-tls" /> }));
vi.mock('../services/PostureBadge', () => ({ default: () => <span data-testid="posture-badge" /> }));
vi.mock('../services/PostureRecoChip', () => ({ default: () => null }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const view = (domain: Record<string, unknown>, active = 'MASTER') => ({
  domain: { id: 'd1', name: 'nas.lab', forceHttps: true, wwwRedirect: 'NONE', ...domain }, termination: { wish: active, active, handover: false },
  cert: { tone: 'ok', status: 'OK', notAfter: null, managed: [] }, waf: { on: false, mode: null, level: null },
  backend: { head: null, services: [{ service: { id: 's1', name: 'nas' }, posture: {}, reco: null }] },
}) as unknown as DomainTls;
const renderIt = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);
const noControls = (el: HTMLElement) => { for (const role of ['checkbox', 'combobox', 'radio', 'textbox', 'switch']) expect(within(el).queryAllByRole(role)).toHaveLength(0); };

describe('lot IA-1b — Protections (read + links)', () => {
  it('lan-only on: state, ranges, who applies it (a Dispatcher termination), the exception and the ranges linked to where they are edited', async () => {
    renderIt(<TlsProtections v={view({ localZone: true }, 'DISPATCHER')} />);
    expect(await screen.findByTestId('tls-lan-ranges')).toHaveTextContent('—'); // never the defaults while unknown
    await waitFor(() => expect(screen.getByTestId('tls-lan-ranges')).toHaveTextContent('10.0.60.0/24'));
    expect(screen.getByTestId('tls-lan-state')).toHaveAttribute('data-state', 'on');
    expect(screen.getByTestId('tls-lan-applied-by')).toHaveTextContent('house.protections.lan.by.DISPATCHER');
    expect(screen.getByTestId('tls-lan-exception-link')).toHaveAttribute('href', '/domains/d1?tab=general');
    expect(screen.getByTestId('tls-lan-ranges-link')).toHaveAttribute('href', '/settings/dns/server');
    expect(screen.getByTestId('domain-waf-manage')).toHaveAttribute('href', '/waf/disp?tab=domains&domain=d1');
    expect(screen.getByTestId('tls-force-https')).toHaveTextContent('common:yes');
    expect(screen.getByTestId('tls-www')).toHaveTextContent('house.protections.www.NONE');
    expect(screen.getByTestId('tls-redirects-link')).toHaveAttribute('href', '/domains/d1?tab=general');
    noControls(screen.getByTestId('tls-protections')); // never a second place to edit
  });

  it('opted out → said; a public domain → not applicable, no exception link (it exists only for a localZone domain)', async () => {
    const { unmount } = renderIt(<TlsProtections v={view({ localZone: true, disableLanOnly: true })} />);
    expect(await screen.findByTestId('tls-lan-state')).toHaveAttribute('data-state', 'optedOut');
    unmount();
    renderIt(<TlsProtections v={view({ localZone: false, forceHttps: false, wwwRedirect: 'WWW_TO_APEX' })} />);
    expect(await screen.findByTestId('tls-lan-state')).toHaveAttribute('data-state', 'public');
    expect(screen.queryByTestId('tls-lan-exception-link')).toBeNull();
    expect(screen.getByTestId('tls-force-https')).toHaveTextContent('common:no');
    expect(screen.getByTestId('tls-www')).toHaveTextContent('house.protections.www.WWW_TO_APEX');
  });
});

describe('lot IA-1b — Diagnostic (Transit + the hop to the backend per service)', () => {
  it('the graph, then each service with BOTH places that set its verification (E1, E2); nothing editable', () => {
    renderIt(<TlsDiagnostic v={view({})} />);
    const diag = screen.getByTestId('tls-diagnostic');
    expect(within(diag).getByTestId('transit-tls')).toBeInTheDocument();
    const svc = within(within(diag).getByTestId('tls-diagnostic-services')).getByTestId('tls-service');
    expect(within(svc).getByTestId('tls-service-strict')).toHaveAttribute('href', '/services/s1?tab=backends');
    expect(within(svc).getByTestId('tls-service-skip')).toHaveAttribute('href', '/services/s1?tab=general');
    noControls(diag);
  });

  it('lot IA-4b (C5) — the backend probe\'s settings linked for whoever sees Settings; never for a client', () => {
    useAuthStore.setState({ user: { id: 'u', role: 'ADMIN', scoped: false } as never });
    const { unmount } = renderIt(<TlsDiagnostic v={view({})} />);
    expect(screen.getByTestId('tls-diagnostic-probe-settings')).toHaveAttribute('href', '/settings/certificates/monitoring');
    unmount();
    useAuthStore.setState({ user: { id: 'u', role: 'CLIENT', scoped: false } as never });
    renderIt(<TlsDiagnostic v={view({})} />);
    expect(screen.queryByTestId('tls-diagnostic-probe-settings')).toBeNull();
  });
});
