// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * W1/W2: the dedicated /waf/:instanceId page. Header owns the status badge and
 * the actions (no duplicate), content is tabbed, mode/level are edited inline
 * (single edit surface), and unsaved exclusions guard navigation.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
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

  it('header owns ONE status badge and the actions; three tabs; config shown first', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'beta' })).toBeInTheDocument();
    expect(await screen.findAllByText('waf.statusRunning')).toHaveLength(1);
    expect(screen.getByText('waf:overview.actionUndeploy')).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    expect(screen.getByLabelText('containers:waf.mode')).toBeVisible();
    expect(screen.getByTestId('events-log')).not.toBeVisible();
  });

  it('mode/level edited inline → PATCH settings with both values; Save disabled until changed', async () => {
    renderPage();
    const mode = await screen.findByLabelText('containers:waf.mode');
    const save = screen.getByText('common:save');
    expect(save).toBeDisabled();
    await userEvent.selectOptions(mode, 'DETECT');
    await userEvent.selectOptions(screen.getByLabelText('containers:waf.paranoiaLevel'), 'HIGH');
    expect(save).toBeEnabled();
    await userEvent.click(save);
    await waitFor(() => expect(state.updateWafSettings).toHaveBeenCalledWith('i1', { wafMode: 'DETECT', wafLevel: 'HIGH' }));
    expect(screen.getByText(/containers:form.wafEditHint/)).toBeInTheDocument(); // live container → redeploy reminder
  });

  it('tabs switch panels; exclusions and events are there', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'beta' });
    await userEvent.click(tab('exclusions'));
    expect(await screen.findByText(/waf:exclusions\.title \(1\)/)).toBeVisible();
    expect(screen.getByLabelText('containers:waf.mode')).not.toBeVisible();
    await userEvent.click(tab('events'));
    expect(screen.getByTestId('events-log')).toBeVisible();
  });

  it('WAF not enabled → enable CTA, no tabs, no actions', async () => {
    state.instance = { ...base, wafEnabled: false, wafContainerName: null };
    renderPage();
    expect(await screen.findByText('waf.notEnabledTitle')).toBeInTheDocument();
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect(screen.queryByText('waf:overview.actionUndeploy')).toBeNull();
  });

  it('instance link navigates immediately when nothing is dirty', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'beta' });
    await userEvent.click(screen.getByText('waf:detail.openInstance'));
    expect(await screen.findByTestId('instance-page')).toBeInTheDocument();
  });

  it('unsaved exclusion edit survives a tab switch and guards leaving: cancel stays, confirm leaves', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'beta' });
    await userEvent.click(tab('exclusions'));
    await userEvent.type(await screen.findByPlaceholderText(/waf:exclusions\.pathPlaceholder/), '/api/');
    await userEvent.click(tab('config'));
    await userEvent.click(tab('exclusions'));
    expect(screen.getByDisplayValue('/api/')).toBeVisible();
    await userEvent.click(screen.getByText('common:back'));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('waf:detail.unsavedTitle');
    await userEvent.click(screen.getByRole('button', { name: /cancel/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByTestId('waf-list')).toBeNull();
    await userEvent.click(screen.getByText('common:back'));
    await userEvent.click(await screen.findByText('waf:detail.unsavedConfirm'));
    expect(await screen.findByTestId('waf-list')).toBeInTheDocument();
  });
});
