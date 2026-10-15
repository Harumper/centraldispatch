// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * W1/W2: the dedicated /waf/:instanceId page. Header owns the status badge and
 * the actions (no duplicate), content is tabbed. Brique 4: the WAF is set PER DOMAIN —
 * this page is the Dispatcher's container (state, image, its domains with their own WAF,
 * events); no mode / level / exclusions editor here any more.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ConfirmProvider } from '../../components/ConfirmModal';
import WafDetail from './WafDetail';
import type { TraefikInstance } from '../../types/models';

const state = vi.hoisted(() => ({ instance: {} as Record<string, unknown>, updateWafSettings: vi.fn(async () => ({ data: {} })) }));
vi.mock('../../services/api', () => ({
  traefikApi: {
    getInstance: async () => ({ data: state.instance }),
    getWafStatus: async () => ({ data: { enabled: true, status: 'RUNNING', network: 'cd-ctrl-beta', routesTotal: 3 } }),
    getWafExclusions: async () => ({ data: { exclusions: [{ path: '/oauth/', ruleIds: ['930120'], description: 'OAuth' }] } }),
    getWafExclusionPresets: async () => ({ data: [] }),
    updateWafSettings: state.updateWafSettings,
    deployWaf: vi.fn(), undeployWaf: vi.fn(), redeployWaf: vi.fn(),
  },
  domainApi: { getDomains: async () => ({ data: [
    { id: 'd1', name: 'shop.example.test', traefikId: 'i1', wafEnabled: true, wafMode: 'BLOCK', wafLevel: 'HIGH', wafExclusions: [{ path: '/api', ruleIds: ['1'] }] },
    { id: 'd2', name: 'blog.example.test', traefikId: 'i1', wafEnabled: false, wafMode: 'DETECT', wafLevel: 'LOW', wafExclusions: [] },
    { id: 'd3', name: 'elsewhere.test', traefikId: 'other', wafEnabled: true, wafMode: 'BLOCK', wafLevel: 'LOW', wafExclusions: [] },
  ] }) },
}));
vi.mock('./WafEventsLog', () => ({ default: () => <div data-testid="events-log" /> }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const base = {
  id: 'i1', name: 'beta', role: 'DISPATCHER', status: 'RUNNING', parentId: 'm1', containerName: 'traefik-beta',
  wafEnabled: true, wafContainerName: 'waf-beta', wafMode: 'BLOCK', wafLevel: 'MEDIUM',
  entryPoints: [{ name: 'web', port: 80, routingMode: 'HTTP' }],
} as unknown as TraefikInstance;

function renderPage(entry = '/waf/i1') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ConfirmProvider>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/waf/:instanceId" element={<WafDetail />} />
            <Route path="/waf" element={<div data-testid="waf-list" />} />
            <Route path="/containers/:id" element={<div data-testid="instance-page" />} />
          </Routes>
        </MemoryRouter>
      </ConfirmProvider>
    </QueryClientProvider>
  );
}
const tab = (key: string) => screen.getByRole('tab', { name: new RegExp(`waf:detail.tabs.${key}`) });

describe('WafDetail', () => {
  it('Lot 3: `?tab=events` opens the events tab (canvas deep link)', async () => {
    renderPage('/waf/i1?tab=events');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByRole('tab', { name: /events/i })).toHaveAttribute('aria-selected', 'true');
  });

  beforeEach(() => { state.instance = { ...base }; state.updateWafSettings.mockClear(); });

  it('layout contract (DetailLayout, card=false): centered container, shared tab bar with the pattern classes, own cards, no single p-8 card', async () => {
    const { container } = renderPage();
    await screen.findByRole('heading', { level: 1, name: 'beta' });
    expect(container.firstElementChild!.className).toBe('p-4 sm:p-8 max-w-7xl mx-auto');
    expect(screen.getByRole('tablist').className).toBe('flex gap-2 mb-8 pb-4 border-b border-border/50');
    expect(screen.getAllByRole('tab')[0].className).toContain('px-5 py-2.5 rounded-lg');
    expect(screen.getByText('DISPATCHER')).toHaveClass('text-xs', 'px-2');
    expect(container.querySelector('.bg-surface-secondary.rounded-xl.border.border-border.p-8')).toBeNull();
    expect(container.querySelector('.bg-surface-secondary.rounded-xl.border.border-border.p-6')).not.toBeNull();
    expect(screen.getByRole('button', { name: /common:back/ })).toBeInTheDocument();
  });

  it('header owns ONE status badge and the actions; three tabs; config shown first — no Dispatcher-level mode/level any more', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'beta' })).toBeInTheDocument();
    expect(await screen.findAllByText('waf.statusRunning')).toHaveLength(1);
    expect(screen.getByText('waf:overview.actionUndeploy')).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    expect(screen.getByTestId('waf-per-domain-note')).toBeVisible();
    expect(screen.queryByLabelText('containers:waf.mode')).toBeNull();
    expect(screen.queryByLabelText('containers:waf.paranoiaLevel')).toBeNull();
    expect(screen.getByTestId('events-log')).not.toBeVisible();
    expect(state.updateWafSettings).not.toHaveBeenCalled();
  });

  it('domains tab: THIS Dispatcher\'s domains, each with its own WAF (mode, level, exclusions), linking to its WAF tab', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'beta' });
    await userEvent.click(tab('domains'));
    const rows = await screen.findAllByTestId('waf-domain-row');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('shop.example.test'), expect.stringContaining('blog.example.test'),
    ]); // elsewhere.test belongs to another Dispatcher
    expect(rows[0]).toHaveTextContent('HIGH');
    expect(rows[1]).toHaveTextContent('waf:domains.off');
    expect(screen.getByRole('link', { name: 'shop.example.test' })).toHaveAttribute('href', '/domains/d1?tab=waf');
    await userEvent.click(tab('events'));
    expect(screen.getByTestId('events-log')).toBeVisible();
  });

  it('no WAF domain on this Dispatcher → the per-domain guidance and its domains, no tabs, no actions', async () => {
    state.instance = { ...base, wafEnabled: false, wafContainerName: null };
    renderPage();
    expect(await screen.findByTestId('waf-empty')).toHaveTextContent('overview.emptyTitle');
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect(screen.queryByText('waf:overview.actionUndeploy')).toBeNull();
  });

  it('instance link navigates immediately when nothing is dirty', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'beta' });
    await userEvent.click(screen.getByText('waf:detail.openInstance'));
    expect(await screen.findByTestId('instance-page')).toBeInTheDocument();
  });

});
