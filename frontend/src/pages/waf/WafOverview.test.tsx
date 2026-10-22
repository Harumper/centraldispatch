// SPDX-License-Identifier: AGPL-3.0-or-later
/** Layout contract of the WAF overview: shared list header (DataViewHeader), counters banner kept, custom table kept with its per-row actions and links. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ConfirmProvider } from '../../components/ConfirmModal';
import WafOverview from './WafOverview';

const instances = [
  { id: 'a', name: 'allo', role: 'DISPATCHER', parentId: 'm', wafEnabled: true, wafContainerName: 'waf-allo', wafMode: 'BLOCK', wafLevel: 'MEDIUM', domains: [{ id: 'd1', name: 'allo.fr' }] },
  { id: 'b', name: 'beta', role: 'DISPATCHER', parentId: 'm', wafEnabled: false, wafContainerName: null, wafMode: 'BLOCK', wafLevel: 'LOW', domains: [] },
  { id: 'm', name: 'master', role: 'MASTER', wafEnabled: false, domains: [] },
  { id: 's', name: 'solo', role: 'DISPATCHER', parentId: null, wafEnabled: false, domains: [{ id: 'd9', name: 'solo.example.test' }] },
];
const domains = [
  { id: 'd1', name: 'allo.fr', traefikId: 'a' },
  { id: 'd8', name: 'site.example.test', traefikId: 'm' },
  { id: 'd9', name: 'solo.example.test', traefikId: 's' },
  { id: 'd7', name: 'orphan.example.test', traefikId: null },
];
vi.mock('../../services/api', () => ({
  traefikApi: {
    getInstances: async () => ({ data: instances }),
    getWafStatus: async () => ({ data: { enabled: true, status: 'RUNNING', network: 'cd-ctrl-allo', routesTotal: 2 } }),
  },
  domainApi: { getDomains: async () => ({ data: domains }) },
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, d?: string | Record<string, unknown>) => (typeof d === 'string' ? d : k) }),
  initReactI18next: { type: '3rdParty', init: () => {} },
  Trans: ({ children }: { children?: React.ReactNode }) => children,
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ConfirmProvider><MemoryRouter><WafOverview /></MemoryRouter></ConfirmProvider>
  </QueryClientProvider>
);

describe('WafOverview layout contract', () => {
  it('shared header (h1 + icon square), counters banner, table columns and one row per dispatcher (name → WAF detail, icon → instance page)', async () => {
    const { container } = renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'overview.title' })).toBeInTheDocument();
    expect(container.firstElementChild!.className).toBe('p-4 sm:p-8');
    expect(container.querySelector('.p-3.rounded-xl')).not.toBeNull(); // DataViewHeader icon square
    expect(screen.getByText('overview.subtitle')).toBeInTheDocument();
    const banner = screen.getByTestId('waf-counters');
    expect(banner.querySelectorAll('.rounded-full')).toHaveLength(4);
    // The header renders before the instances query answers: wait for the table.
    const header = (await screen.findByText('overview.columns.dispatcher')).parentElement!;
    // The pre-brique-4 columns, in their order, on the shared template (header = rows = domain lines).
    expect([...header.children].map((c) => c.textContent)).toEqual(['dispatcher', 'waf', 'mode', 'level', 'status', 'routes', 'actions'].map((c) => `overview.columns.${c}`));
    expect(header.className).toContain('grid-cols-[minmax(0,2fr)_5rem_6.875rem_8.125rem_9.375rem_3.75rem_8.125rem]');
    const instanceLinks = await screen.findAllByRole('link', { name: 'waf:overview.openInstance' });
    expect(instanceLinks.map(l => l.getAttribute('href'))).toEqual(['/containers/a', '/containers/b']); // dispatchers only, sorted by name
    expect(screen.getByRole('link', { name: /allo/ })).toHaveAttribute('href', '/waf/a'); // U1: name → WAF detail like the row
    expect(screen.queryByText('master')).toBeNull();
    for (const c of screen.queryAllByRole('checkbox')) expect(c.closest('[data-testid="waf-overview-domain"]')).not.toBeNull(); // no per-Dispatcher toggle — only per domain line
  });
  it('form B — a row per INTERNAL Dispatcher only; the domains with no Master → Dispatcher hop in a FOLDED « WAF impossible (N) » section, each with its reason and its TLS page', async () => {
    renderPage();
    await screen.findByTestId('waf-row-a');
    expect(screen.queryByTestId('waf-row-s')).toBeNull(); // a Dispatcher without a Master is not a WAF unit
    const section = await screen.findByTestId('waf-impossible');
    expect(section.tagName).toBe('DETAILS');
    expect(section).not.toHaveAttribute('open'); // folded
    expect(section).toHaveTextContent('overview.impossible.title');
    const lines = screen.getAllByTestId('waf-impossible-line');
    expect(lines.map((l) => [l.textContent?.split('overview')[0], l.dataset.reason])).toEqual([
      ['orphan.example.test', 'unassigned'], ['site.example.test', 'servedByMaster'], ['solo.example.test', 'standaloneDispatcher'],
    ]);
    expect(lines[1].querySelector('a')).toHaveAttribute('href', '/certificates/domain/d8');
    expect(screen.getByTestId('waf-counters')).toBeInTheDocument(); // the containers' counter is kept
  });
  it('form B — the header counters count exactly the rows: the Dispatcher without a Master (solo) is not « inactive »', async () => {
    renderPage();
    await screen.findByTestId('waf-row-a');
    const rows = ['a', 'b', 's'].filter((id) => screen.queryByTestId(`waf-row-${id}`)).length;
    const counted = ['running', 'degraded', 'toDeploy', 'inactive'].reduce((n, k) => n + Number(screen.getByTestId(`waf-counter-${k}`).textContent!.trim().split(' ')[0]), 0);
    expect(counted).toBe(rows);
    expect(screen.getByTestId('waf-counter-inactive')).toHaveTextContent(/^1 /); // beta only — not solo
    expect(screen.getByTestId('waf-counter-running')).toHaveTextContent(/^1 /);
  });
});
