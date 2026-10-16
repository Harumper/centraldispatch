// SPDX-License-Identifier: AGPL-3.0-or-later
/** Layout contract of the WAF overview: shared list header (DataViewHeader), counters banner kept, custom table kept with its per-row actions and links. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ConfirmProvider } from '../../components/ConfirmModal';
import WafOverview from './WafOverview';

const instances = [
  { id: 'a', name: 'allo', role: 'DISPATCHER', wafEnabled: true, wafContainerName: 'waf-allo', wafMode: 'BLOCK', wafLevel: 'MEDIUM', domains: [{ id: 'd1', name: 'allo.fr' }] },
  { id: 'b', name: 'beta', role: 'DISPATCHER', wafEnabled: false, wafContainerName: null, wafMode: 'BLOCK', wafLevel: 'LOW', domains: [] },
  { id: 'm', name: 'master', role: 'MASTER', wafEnabled: false, domains: [] },
];
vi.mock('../../services/api', () => ({
  traefikApi: {
    getInstances: async () => ({ data: instances }),
    getWafStatus: async () => ({ data: { enabled: true, status: 'RUNNING', network: 'cd-ctrl-allo', routesTotal: 2 } }),
  },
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
    await screen.findByText('overview.columns.dispatcher · overview.columns.domainControls');
    for (const col of ['waf', 'status', 'routes', 'actions']) expect(screen.getByText(`overview.columns.${col}`)).toBeInTheDocument();
    for (const col of ['mode', 'level']) expect(screen.queryByText(`overview.columns.${col}`)).toBeNull(); // mode / level live on each domain line now
    const instanceLinks = await screen.findAllByRole('link', { name: 'waf:overview.openInstance' });
    expect(instanceLinks.map(l => l.getAttribute('href'))).toEqual(['/containers/a', '/containers/b']); // dispatchers only, sorted by name
    expect(screen.getByRole('link', { name: /allo/ })).toHaveAttribute('href', '/waf/a'); // U1: name → WAF detail like the row
    expect(screen.queryByText('master')).toBeNull();
    for (const c of screen.queryAllByRole('checkbox')) expect(c.closest('[data-testid="waf-overview-domain"]')).not.toBeNull(); // no per-Dispatcher toggle — only per domain line
  });
});
