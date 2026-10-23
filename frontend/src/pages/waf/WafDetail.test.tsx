// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * W1/W2: the dedicated /waf/:instanceId page. Header owns the status badge and
 * the actions (no duplicate), content is tabbed. Brique 4-bis: the WAF is managed HERE, per
 * domain (Domains tab: a row per domain with its on/off, mode, level, exclusions); no
 * Dispatcher-level mode / level (the instance route stays 409).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { useAuthStore } from '../../stores/authStore';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ConfirmProvider } from '../../components/ConfirmModal';
import WafDetail from './WafDetail';
import type { TraefikInstance } from '../../types/models';

const state = vi.hoisted(() => ({ instance: {} as Record<string, unknown>,
  suspendWaf: vi.fn(async () => ({ data: { ok: true, suspended: true } })), resumeWaf: vi.fn(async () => ({ data: { ok: true, suspended: false } })), updateWafSettings: vi.fn(async () => ({ data: {} })),
  removeWaf: vi.fn(async () => ({ data: { ok: true, domains: ['shop.example.test'], reconcile: { wanted: false, action: 'undeployed' }, master: { id: 'm1', recreateRequired: true as boolean | null } } })) }));
vi.mock('../../services/api', () => ({
  traefikApi: {
    getInstance: async () => ({ data: state.instance }),
    getWafStatus: async () => ({ data: { enabled: true, status: 'RUNNING', network: 'cd-ctrl-beta', routesTotal: 3 } }),
    getWafExclusions: async () => ({ data: { exclusions: [{ path: '/oauth/', ruleIds: ['930120'], description: 'OAuth' }] } }),
    getWafExclusionPresets: async () => ({ data: [] }),
    updateWafSettings: state.updateWafSettings,
    deployWaf: vi.fn(), removeWaf: state.removeWaf, redeployWaf: vi.fn(), suspendWaf: state.suspendWaf, resumeWaf: state.resumeWaf,
  },
  domainApi: { getWaf: async () => ({ data: { wafExclusions: [{ path: '/api', ruleIds: ['1'] }] } }), setWaf: vi.fn(), getDomains: async () => ({ data: [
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
    expect(screen.getByRole('tablist').className).toBe('flex gap-2 mb-8 pb-4 border-b border-border/50 overflow-x-auto shrink-0');
    expect(screen.getAllByRole('tab')[0].className).toContain('px-5 py-2.5 rounded-lg');
    expect(screen.getByText('DISPATCHER')).toHaveClass('text-xs', 'px-2');
    expect(container.querySelector('.bg-surface-secondary.rounded-xl.border.border-border.p-8')).toBeNull();
    expect(container.querySelector('.bg-surface-secondary.rounded-xl.border.border-border.p-6')).not.toBeNull();
    expect(screen.getByRole('button', { name: /common:back/ })).toBeInTheDocument();
  });

  it('header owns ONE status badge and the actions; three tabs; config shown first — no Dispatcher-level mode/level (they live in the domain rows)', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'beta' })).toBeInTheDocument();
    expect(await screen.findAllByText('waf.statusRunning')).toHaveLength(1);
    expect(screen.queryByText('waf:overview.actionUndeploy')).toBeNull(); // lot D: the dead « Remove » (always 409) is gone
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    expect(screen.getByTestId('waf-per-domain-note')).toBeVisible();
    const config = screen.getByTestId('waf-per-domain-note').closest('div.p-6') as HTMLElement;
    expect(config.querySelector('select')).toBeNull(); // the config tab sets nothing on the Dispatcher
    for (const s of screen.getAllByLabelText('containers:waf.mode')) expect(s.closest('[data-testid="waf-domain-row"]')).not.toBeNull();
    expect(screen.getByTestId('events-log')).not.toBeVisible();
    expect(state.updateWafSettings).not.toHaveBeenCalled();
  });

  it('domains tab: THIS Dispatcher\'s domains, each EDITABLE here (on/off, mode, level, exclusions)', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'beta' });
    await userEvent.click(tab('domains'));
    const rows = await screen.findAllByTestId('waf-domain-row');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('shop.example.test'), expect.stringContaining('blog.example.test'),
    ]); // elsewhere.test belongs to another Dispatcher
    expect(rows[0].querySelector<HTMLSelectElement>('[data-testid="waf-domain-level"]')!.value).toBe('HIGH');
    expect(rows[0].querySelector<HTMLSelectElement>('[data-testid="waf-domain-mode"]')!.value).toBe('BLOCK');
    expect(rows[0]).toHaveTextContent('waf:domains.exclusions');
    expect(rows[1].querySelector('[data-testid="waf-domain-toggle"]')).not.toBeChecked(); // off: the switch, « — » for mode / level
    expect(rows[1].querySelector('[data-testid="waf-domain-toggle"]')).not.toBeDisabled();
    await userEvent.click(tab('events'));
    expect(screen.getByTestId('events-log')).toBeVisible();
  });

  it('`?domain=` (the domain view\'s button) opens the Domains tab on that row, highlighted, its exclusions open', async () => {
    renderPage('/waf/i1?tab=domains&domain=d1');
    await screen.findByRole('heading', { level: 1, name: 'beta' });
    expect(tab('domains')).toHaveAttribute('aria-selected', 'true');
    const rows = await screen.findAllByTestId('waf-domain-row');
    expect(rows[0]).toHaveAttribute('id', 'waf-domain-d1');
    expect(rows[0]).toHaveAttribute('data-focused', 'true');
    expect(rows[1]).not.toHaveAttribute('data-focused');
    expect(rows[0].querySelector('[data-testid="waf-domain-exclusions"]')).not.toBeNull();
  });

  it('lot D — no WAF domain on this Dispatcher: the SAME page (three tabs kept, opened on Domains to switch the first one on), a neutral « Inactive » badge, no deployment action', async () => {
    state.instance = { ...base, wafEnabled: false, wafContainerName: null };
    renderPage();
    expect(await screen.findByTestId('waf-inactive-badge')).toHaveClass('badge-neutral');
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    expect(tab('domains')).toHaveAttribute('aria-selected', 'true');
    expect((await screen.findAllByTestId('waf-domain-toggle')).length).toBe(2);
    expect(screen.queryByTestId('waf-empty')).toBeNull(); // the page is no longer emptied
    expect(screen.queryByText('containers:waf.deployWaf')).toBeNull();
    expect(screen.queryByText('waf:overview.actionUndeploy')).toBeNull();
  });

  it('instance link navigates immediately when nothing is dirty', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'beta' });
    await userEvent.click(screen.getByText('waf:detail.openInstance'));
    expect(await screen.findByTestId('instance-page')).toBeInTheDocument();
  });


  it('lot F — the events viewer fills the window (DetailLayout fill); the forms (config, domains) keep their natural height', async () => {
    const a = renderPage('/waf/i1?tab=events');
    await screen.findByTestId('events-log');
    expect(a.container.firstElementChild).toHaveClass('h-full', 'flex', 'flex-col');
    expect(screen.getByTestId('events-log').parentElement).toHaveClass('flex-1', 'min-h-0');
    a.unmount();
    const b = renderPage('/waf/i1');
    await screen.findByRole('heading', { level: 1, name: 'beta' });
    expect(b.container.firstElementChild).not.toHaveClass('h-full');
  });

  describe('WAF lot C — « Remove the WAF » in its Danger zone tab (admin)', () => {
    const asRole = (role: string) => useAuthStore.setState({ user: { id: 'u', email: 'a@b.c', role, permissions: ['traefik:write'] } } as never);
    beforeEach(() => { state.removeWaf.mockClear(); });

    it('an admin gets the Danger zone tab, LAST; confirmed explicitly, it calls the removal and says the Master needs a recreate (link to it)', async () => {
      asRole('ADMIN');
      renderPage();
      await screen.findByRole('heading', { level: 1, name: 'beta' });
      const tabs = screen.getAllByRole('tab');
      expect(tabs[tabs.length - 1]).toHaveTextContent('common:dangerZone');
      await userEvent.click(tabs[tabs.length - 1]);
      await userEvent.click(screen.getByTestId('danger-zone-action'));
      expect(state.removeWaf).not.toHaveBeenCalled(); // never without the confirmation
      const dialog = await screen.findByRole('dialog');
      expect(dialog).toHaveTextContent('waf:remove.noteMaster');
      await userEvent.click(within(dialog).getByRole('button', { name: 'waf:remove.action' }));
      expect(state.removeWaf).toHaveBeenCalledWith('i1');
      const notice = await screen.findByTestId('waf-removal-notice');
      expect(notice).toHaveTextContent('remove.noticeDomains');
      expect(within(screen.getByTestId('waf-removal-master')).getByRole('link')).toHaveAttribute('href', '/containers/m1');
      expect(screen.getByTestId('waf-removal-master')).toHaveTextContent('remove.masterRecreate');
    });

    it('the Master\'s state unreadable → said as unknown (never « nothing to do »); not required → no Master line', async () => {
      asRole('ADMIN');
      state.removeWaf.mockResolvedValueOnce({ data: { ok: true, domains: [], reconcile: { wanted: false, action: 'none' }, master: { id: 'm1', recreateRequired: null } } });
      renderPage('/waf/i1');
      await screen.findByRole('heading', { level: 1, name: 'beta' });
      const tabs = screen.getAllByRole('tab');
      await userEvent.click(tabs[tabs.length - 1]);
      await userEvent.click(screen.getByTestId('danger-zone-action'));
      await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'waf:remove.action' }));
      expect(await screen.findByTestId('waf-removal-master')).toHaveTextContent('remove.masterUnknown');
    });

    it('nothing to remove (no domain on, no container) → the action is offered but disabled, said why', async () => {
      asRole('ADMIN');
      state.instance = { ...base, wafEnabled: false, wafContainerName: null };
      renderPage();
      await screen.findByRole('heading', { level: 1, name: 'beta' });
      const tabs = screen.getAllByRole('tab');
      await userEvent.click(tabs[tabs.length - 1]);
      expect(screen.getByTestId('danger-zone-action')).toBeDisabled();
      expect(screen.getByText('waf:remove.nothing')).toBeInTheDocument();
    });

    it('any other role: no Danger zone tab (the server refuses it: 403 ADMIN_ONLY)', async () => {
      asRole('OPERATOR');
      renderPage();
      await screen.findByRole('heading', { level: 1, name: 'beta' });
      expect(screen.queryByRole('tab', { name: /common:dangerZone/ })).toBeNull();
    });
  });

  describe('WAF lot A — Suspend / Reactivate (header, reversible, said)', () => {
    const asRole = (role: string) => useAuthStore.setState({ user: { id: 'u', email: 'a@b.c', role, permissions: ['traefik:write'] } } as never);
    beforeEach(() => { state.suspendWaf.mockClear(); state.resumeWaf.mockClear(); });

    it('admin: « Suspend » in the header (not the Danger zone), confirmed first, then the suspend call', async () => {
      asRole('ADMIN');
      renderPage();
      await screen.findByRole('heading', { level: 1, name: 'beta' });
      expect(screen.queryByTestId('waf-suspended-badge')).toBeNull();
      await userEvent.click(screen.getByTestId('waf-suspend'));
      expect(state.suspendWaf).not.toHaveBeenCalled();
      await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'suspend.action' }));
      expect(state.suspendWaf).toHaveBeenCalledWith('i1');
    });

    it('suspended: the state badge is shown, the WAF domain line says it is forced to detection (its mode kept), reactivating needs no confirm', async () => {
      asRole('ADMIN');
      state.instance = { ...base, wafSuspended: true };
      renderPage('/waf/i1?tab=domains');
      expect(await screen.findByTestId('waf-suspended-badge')).toHaveTextContent('waf:suspend.badge');
      const rows = await screen.findAllByTestId('waf-domain-row');
      const shop = rows.find((r) => r.textContent?.includes('shop.example.test'))!;
      expect(within(shop).getByTestId('waf-domain-forced')).toHaveTextContent('waf:suspend.forced');
      expect((within(shop).getByTestId('waf-domain-mode') as HTMLSelectElement).value).toBe('BLOCK'); // its own mode, back on reactivation
      const blog = rows.find((r) => r.textContent?.includes('blog.example.test'))!;
      expect(within(blog).queryByTestId('waf-domain-forced')).toBeNull(); // WAF off: nothing forced
      await userEvent.click(screen.getByTestId('waf-resume'));
      expect(state.resumeWaf).toHaveBeenCalledWith('i1');
    });

    it('any other role: no Suspend button (the server refuses it: 403 ADMIN_ONLY) — the state badge still shown', async () => {
      asRole('OPERATOR');
      state.instance = { ...base, wafSuspended: true };
      renderPage();
      expect(await screen.findByTestId('waf-suspended-badge')).toBeInTheDocument();
      expect(screen.queryByTestId('waf-suspend')).toBeNull();
      expect(screen.queryByTestId('waf-resume')).toBeNull();
    });
  });
});
