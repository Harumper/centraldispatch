// SPDX-License-Identifier: AGPL-3.0-or-later
/** Layout contract of the instance detail page on DetailLayout: status icon, badges, lifecycle actions, conditional tabs, preview side effect. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ConfirmProvider } from '../../components/ConfirmModal';
import InstanceDetail from './InstanceDetail';

const state = vi.hoisted(() => ({ instance: {} as Record<string, unknown>, perms: [] as string[], drift: undefined as unknown, getConfigPreview: vi.fn(async () => ({ data: { staticConfig: 'a', dynamicConfig: 'b' } })), recreate: vi.fn(async () => ({ data: { jobId: 'job-1', message: 'ok' } })), deleteInstance: vi.fn(), updateInstance: vi.fn(async () => ({ data: { jobId: 'job-u', message: 'ok' } })) }));
vi.mock('../../services/api', () => ({
  traefikApi: {
    getInstance: async () => ({ data: state.instance }),
    getInstances: async () => ({ data: [state.instance] }),
    getVersion: async () => ({ data: { version: 'v3.7.13', image: 'traefik:v3.7.13', status: 'RUNNING', networks: [], staticConfig: state.drift } }),
    getConfigPreview: state.getConfigPreview,
    getWafStatus: async () => ({ data: { status: 'RUNNING', network: null } }),
    recreate: state.recreate,
    deleteInstance: state.deleteInstance,
  },
  containerUpdatesApi: { getStatus: async () => ({ data: { pendingInstances: [] } }), updateInstance: state.updateInstance },
  settingsApi: { getAcmeStatus: async () => ({ data: { configured: false } }) },
}));
// The progress modal opens an EventSource (absent from jsdom): stub it and assert the job mode it receives.
vi.mock('../../components/updateProgressModal', () => ({ default: ({ mode, jobId }: { mode?: string; jobId: string }) => <div data-testid="update-modal" data-mode={mode} data-job={jobId} /> }));
vi.mock('../../stores/authStore', () => ({ useAuthStore: () => ({ hasPermission: (p: string) => state.perms.includes(p) }) }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }),
  initReactI18next: { type: '3rdParty', init: () => {} },
  Trans: ({ children }: { children?: React.ReactNode }) => children,
}));
// The live log viewer streams from the API (EventSource): a stub stands in — this pins the page's layout around it.
vi.mock('./LogsSection', () => ({ default: () => <div data-testid="logs-viewer" /> }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn(), loading: vi.fn(() => 't') } }));

const base = { id: 'i1', name: 'beta', role: 'DISPATCHER', status: 'RUNNING', parentId: 'm1', containerName: 'traefik-beta', httpPort: 80, httpsPort: 443, domains: [], wafEnabled: false, autoUpdate: false, entryPoints: [] };
const renderPage = (entry = '/containers/i1') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ConfirmProvider><MemoryRouter initialEntries={[entry]}>
      <Routes><Route path="/containers/:id" element={<InstanceDetail />} /><Route path="/containers" element={<div data-testid="list" />} /></Routes>
    </MemoryRouter></ConfirmProvider>
  </QueryClientProvider>
);
const tabLabels = () => screen.getAllByRole('tab').map(t => t.textContent);

describe('InstanceDetail layout contract', () => {
  beforeEach(() => { state.instance = { ...base }; state.perms = []; state.getConfigPreview.mockClear(); });

  it('running dispatcher: green status icon, role + status badges, lifecycle actions, WAF tab, no YAML tab', async () => {
    const { container } = renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'beta' })).toBeInTheDocument();
    expect(container.firstElementChild!.className).toBe('p-4 sm:p-8 max-w-7xl mx-auto');
    expect(container.querySelector('.p-3.rounded-xl.bg-success-bg')).not.toBeNull();
    // Role/status also appear in the config card: take the header badges (spans with the badge classes).
    const badge = (text: string) => screen.getAllByText(text).find(e => e.tagName === 'SPAN' && e.className.includes('px-2'))!;
    expect(badge('DISPATCHER')).toHaveClass('badge-cat-blue'); // role = category token
    expect(badge('RUNNING')).toHaveClass('badge-success');
    for (const name of ['containers:stop', 'containers:deploy', 'containers:update', 'containers:actions.autoUpdateOff']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    expect(tabLabels()).toEqual(['containers:tabs.configuration', 'containers:tabs.entryPoints', 'containers:tabs.waf', 'containers:tabs.logs', 'containers:tabs.configPreview', 'common:dangerZone']); // the deletion: its own LAST tab
    expect(screen.queryByTestId('danger-zone')).toBeNull(); // never on another tab
    expect(screen.getAllByRole('tab')[0]).toHaveAttribute('aria-selected', 'true');
    expect(container.querySelector('.bg-surface-secondary.rounded-xl.border.border-border.p-8')).not.toBeNull();
  });

  it('stopped master + admin: grey icon, Start action, YAML tab present, no WAF tab', async () => {
    state.instance = { ...base, role: 'MASTER', parentId: null, status: 'STOPPED' };
    state.perms = ['traefik:admin'];
    const { container } = renderPage();
    await screen.findByRole('heading', { level: 1, name: 'beta' });
    expect(container.querySelector('.p-3.rounded-xl.bg-surface-tertiary')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'containers:start' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'containers:stop' })).toBeNull();
    expect(tabLabels()).toEqual(['containers:tabs.configuration', 'containers:tabs.entryPoints', 'containers:tabs.logs', 'containers:tabs.configPreview', 'containers:tabs.advancedYaml', 'common:dangerZone']);
  });

  it('Lot 3: `?tab=entrypoints` opens that tab (canvas deep link)', async () => {
    renderPage('/containers/i1?tab=entrypoints');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByRole('tab', { name: /entrypoints/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('clicking the Preview tab still loads the config preview; Back goes to the list', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'beta' });
    await userEvent.click(screen.getByRole('tab', { name: 'containers:tabs.configPreview' }));
    await waitFor(() => expect(state.getConfigPreview).toHaveBeenCalledWith('i1'));
    expect(screen.getByRole('tab', { name: 'containers:tabs.configPreview' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('button', { name: /common:back/ }));
    expect(await screen.findByTestId('list')).toBeInTheDocument();
  });

  it('B4: static drift → "recreate required" banner with the reasons and a recreate action; none → no banner', async () => {
    state.instance = { ...base };
    state.drift = { recreateRequired: true, reasons: ['static-config', 'credential-env'], detectedBy: 'labels' };
    const first = renderPage();
    const banner = await screen.findByTestId('static-drift');
    expect(banner).toHaveTextContent('containers:staticDrift.title');
    expect(banner).toHaveTextContent('containers:staticDrift.reasonStatic, containers:staticDrift.reasonEnv');
    expect(screen.getByRole('button', { name: /containers:staticDrift.action/ })).toBeInTheDocument();
    // The banner action is the RECREATE job (same image, no pull) — not the update job that refuses an up-to-date image.
    await userEvent.click(screen.getByRole('button', { name: /containers:staticDrift.action/ }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('containers:recreateTitle');
    await userEvent.click(within(dialog).getByRole('button', { name: 'containers:recreate' }));
    await waitFor(() => expect(state.recreate).toHaveBeenCalledWith('i1'));
    expect(state.updateInstance).not.toHaveBeenCalled();
    const modal = await screen.findByTestId('update-modal');
    expect(modal).toHaveAttribute('data-mode', 'recreate');
    expect(modal).toHaveAttribute('data-job', 'job-1');
    first.unmount();
    state.drift = { recreateRequired: false, reasons: [], detectedBy: 'labels' };
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'beta' });
    await waitFor(() => expect(screen.queryByTestId('static-drift')).toBeNull());
  });

  it('delete from its dedicated « Danger zone » tab: leaves for the list ONLY once the API confirmed; a refusal keeps the page', async () => {
    state.deleteInstance.mockRejectedValueOnce({ response: { status: 409, data: { error: 'still used' } } });
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'beta' });
    await userEvent.click(screen.getByRole('tab', { name: 'common:dangerZone' }));
    const zone = screen.getByTestId('danger-zone');
    const confirmIt = async () => { await userEvent.click(within(zone).getByTestId('danger-zone-action')); const d = await screen.findByRole('dialog'); const b = d.querySelectorAll('button'); await userEvent.click(b[b.length - 1]); };
    await confirmIt();
    await waitFor(() => expect(state.deleteInstance).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('list')).toBeNull(); // refused: still on the page
    state.deleteInstance.mockResolvedValueOnce({ data: {} });
    await confirmIt();
    expect(await screen.findByTestId('list')).toBeInTheDocument();
  });

  it('lot A — a Dispatcher still serving domains: the delete is disabled in the danger zone', async () => {
    state.instance = { ...base, domains: [{ id: 'd1', name: 'a.example.net' }] };
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'beta' });
    await userEvent.click(screen.getByRole('tab', { name: 'common:dangerZone' }));
    expect(screen.getByTestId('danger-zone-action')).toBeDisabled();
  });

  it('the log viewer fills the window; the config preview bounds EACH file (relative max height, scroll inside); the form keeps its natural height', async () => {
    const a = renderPage('/containers/i1?tab=logs');
    await screen.findByTestId('logs-viewer');
    expect(a.container.firstElementChild).toHaveClass('h-full', 'flex', 'flex-col');
    expect(screen.getByTestId('logs-viewer').parentElement).toHaveClass('flex-1', 'min-h-[24rem]'); // the card takes the rest, rem floor
    a.unmount();
    const p = renderPage('/containers/i1?tab=preview');
    await screen.findByRole('heading', { level: 1, name: 'beta' });
    expect(p.container.firstElementChild).not.toHaveClass('h-full');
    expect(screen.queryByTestId('danger-zone')).toBeNull();
    p.unmount();
    const b = renderPage('/containers/i1?tab=config');
    await screen.findByRole('heading', { level: 1, name: 'beta' });
    expect(b.container.firstElementChild).not.toHaveClass('h-full');
  });

  it('lot F — « Links »: the domains it serves (each to its page) and, for a Dispatcher, its WAF page', async () => {
    state.instance = { ...base, domains: [{ id: 'd1', name: 'a.example.net' }, { id: 'd2', name: 'b.example.net' }] };
    renderPage();
    const nav = await screen.findByTestId('detail-links');
    expect(within(nav).getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['a.example.net', '/domains/d1'], ['b.example.net', '/domains/d2'], ['containers:links.waf', '/waf/i1'],
    ]);
  });
});
