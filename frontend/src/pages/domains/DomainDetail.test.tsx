// SPDX-License-Identifier: AGPL-3.0-or-later
/** Layout contract of the domain detail page after its migration onto DetailLayout (reference page: rendering unchanged). */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, cleanup, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ConfirmProvider } from '../../components/ConfirmModal';
import DomainDetail from './DomainDetail';

const update = vi.hoisted(() => vi.fn(async () => ({ data: {} })));
vi.mock('../../services/api', () => ({
  domainApi: {
    updateDomain: update,
    getDomain: async () => ({ data: { id: 'd1', name: 'example.fr', certificateType: 'LETSENCRYPT', traefikId: 'i1', wildcardSans: [], wwwRedirect: 'NONE', forceHttps: true, description: '', localZone: true, localCheckStatus: 'TXT_MISSING', localCheckedAt: '2026-09-26T04:00:00Z', records: [{ id: 'x' }], dynHost: { id: 'dh', enabled: true } } }),
    analyzeWildcards: async () => ({ data: { routesAnalyzed: 0 } }),
  },
  traefikApi: { getInstances: async () => ({ data: [{ id: 'i1', name: 'master', role: 'MASTER' }] }) },
  dynhostApi: { getPublicIp: async () => ({ data: { ip: '1.2.3.4' } }), getConfig: async () => ({ data: { enabled: false } }) },
  routeApi: { getRoutes: async () => ({ data: [{ id: 'r1' }, { id: 'r2' }] }) },
  dnsApi: { checkLocal: async () => ({ data: { exists: false } }), listAllRecords: async () => ({ data: [] }) },
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }),
  initReactI18next: { type: '3rdParty', init: () => {} },
  Trans: ({ children }: { children?: React.ReactNode }) => children,
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

function renderPage(entry = '/domains/d1') {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ConfirmProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes><Route path="/domains/:id" element={<DomainDetail />} /><Route path="/domains" element={<div data-testid="list" />} /></Routes>
        </MemoryRouter>
      </ConfirmProvider>
    </QueryClientProvider>
  );
}

describe('DomainDetail layout contract', () => {
  it('heading, subtitle, badges, export action, seven tabs (general active; brique 4: WAF), content card, back to the list', async () => {
    const { container } = renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'example.fr' })).toBeInTheDocument();
    expect(container.firstElementChild!.className).toBe('p-4 sm:p-8 max-w-7xl mx-auto');
    expect(screen.getByText(/domains:detail.assignedTo/)).toHaveTextContent('master');
    expect(screen.queryByText('OVH')).toBeNull(); // provider badge removed (dead field)
    expect(screen.getByText('LETSENCRYPT')).toBeInTheDocument();
    expect(screen.getByText('domains:detail.localDnsBadge')).toHaveClass('badge-cat-purple'); // S2: localZone badge in the header (category token)
    // S4: scheduled local-check status next to it, a button opening the DNS tab
    expect(screen.getByRole('button', { name: 'domains:localCheck.label: domains:localCheck.TXT_MISSING' })).toHaveClass('badge-warning');
    expect(screen.getByRole('button', { name: /domains:detail.export/ })).toBeInTheDocument();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map(t => t.textContent)).toEqual(['domains:tabs.general', 'domains:tabs.certificate', 'domains:tabs.waf', 'domains:tabs.dynhost', 'domains:tabs.dns', 'domains:tabs.routes', 'common:dangerZone']); // the deletion: its own LAST tab
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(container.querySelector('.bg-surface-secondary.rounded-xl.border.border-border.p-8')).not.toBeNull();
    await userEvent.click(tabs[4]);
    expect(tabs[4]).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('button', { name: /common:back/ }));
    expect(await screen.findByTestId('list')).toBeInTheDocument();
  });

  it('Settings Lot 2: `?tab=dns` deep-links to the DNS tab; an unknown tab falls back to General', async () => {
    renderPage('/domains/d1?tab=dns');
    await screen.findByRole('heading', { level: 1, name: 'example.fr' });
    expect(screen.getByRole('tab', { name: 'domains:tabs.dns' })).toHaveAttribute('aria-selected', 'true');
    cleanup();
    renderPage('/domains/d1?tab=nope');
    await screen.findByRole('heading', { level: 1, name: 'example.fr' });
    expect(screen.getByRole('tab', { name: 'domains:tabs.general' })).toHaveAttribute('aria-selected', 'true');
  });

  it('U2: deleting lists the cascade (routes, DNS records, DynHost) and the kept local zone before confirming', async () => {
    renderPage();
    await screen.findAllByRole('tab');
    await userEvent.click(screen.getByRole('tab', { name: 'common:dangerZone' })); // the deletion: its dedicated tab
    await userEvent.click(await screen.findByRole('button', { name: /domains:settings.deleteDomain/ }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('2 domains:detail.impactRoutes domains:detail.effectRoutesDeleted');
    expect(dialog).toHaveTextContent('1 domains:detail.impactRecord domains:detail.effectDeleted');
    expect(dialog).toHaveTextContent('1 domains:detail.impactDynhost domains:detail.effectDeleted');
    expect(dialog).toHaveTextContent('domains:detail.zoneKeptNote');
  });
});

describe('maison TLS C1 — the General save never writes the certificate fields', () => {
  it('« Update » sends the form WITHOUT certificateType / certMode / wildcardSans / acmeCredentialId (managed in the TLS home)', async () => {
    renderPage();
    const submit = await screen.findByRole('button', { name: 'common:update' });
    submit.click();
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    const [id, body] = update.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(id).toBe('d1');
    for (const k of ['certificateType', 'certMode', 'wildcardSans', 'acmeCredentialId']) expect(body).not.toHaveProperty(k);
    expect(body).toMatchObject({ name: 'example.fr', wwwRedirect: 'NONE', forceHttps: true, traefikId: 'i1' });
  });
});

describe('maison TLS C3 — the header certificate badge leads to the TLS home', () => {
  it('a token badge (badge-info) linking to /certificates/domain/:id', async () => {
    renderPage();
    const b = await screen.findByTestId('domain-cert-badge');
    expect(b).toHaveAttribute('href', '/certificates/domain/d1');
    expect(b.className).toContain('badge-info');
    expect(b.className).not.toMatch(/blue-/);
  });

  it('lot F — « Assigned to » links to its container; « Links » gather TLS and Transit (WAF only behind an internal Dispatcher — not here, a Master)', async () => {
    renderPage();
    expect(await screen.findByTestId('domain-assigned-link')).toHaveAttribute('href', '/containers/i1');
    const nav = screen.getByTestId('detail-links');
    expect(within(nav).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/certificates/domain/d1', '/certificates/domain/d1?tab=diagnostic#transit-tls']);
    expect(screen.queryByTestId('domain-link-waf')).toBeNull();
  });
});

