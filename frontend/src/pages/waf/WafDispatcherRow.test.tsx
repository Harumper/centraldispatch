// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * U1: the dispatcher ROW opens /waf/:id like every other list; inline controls never navigate; the instance page keeps an explicit icon link.
 * Quick controls: each domain line sets ITS WAF (on/off, mode, level — segmented, a click selects) and « Save » sends ONE
 * PUT /domains/:id/waf (one hot reload); the server guards are mirrored; leaving with unsaved edits asks first.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { ConfirmProvider } from '../../components/ConfirmModal';
import WafDispatcherRow from './WafDispatcherRow';
import type { TraefikInstance } from '../../types/models';
import type { UseQueryResult } from '@tanstack/react-query';
import type { WafStatusData } from '../../hooks/useWafStatus';

const api = vi.hoisted(() => ({ updateWafSettings: vi.fn(async () => ({ data: {} })), setWaf: vi.fn(async () => ({ data: { ok: true, reconcile: { action: 'reloaded' } } })) }));
vi.mock('../../services/api', () => ({
  traefikApi: new Proxy({}, { get: (_t, prop: string) => (api as Record<string, unknown>)[prop] ?? vi.fn(async () => ({ data: {} })) }),
  domainApi: { setWaf: api.setWaf },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }), initReactI18next: { type: '3rdParty', init: () => {} } }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const base = { id: 'i1', name: 'beta', role: 'DISPATCHER', parentId: 'm1', wafEnabled: true, domains: [{ id: 'd1', name: 'beta.example.test', wafEnabled: true, wafMode: 'BLOCK', wafLevel: 'HIGH', wafExclusions: [{ path: '/a', ruleIds: ['1'] }] }, { id: 'd2', name: 'blog.example.test', wafEnabled: false, wafMode: 'DETECT', wafLevel: 'LOW' }] } as unknown as TraefikInstance;
const running = { data: { status: 'RUNNING', routesTotal: 2 }, isLoading: false, isError: false } as unknown as UseQueryResult<WafStatusData>;

function Location() { const l = useLocation(); return <div data-testid="loc">{l.pathname}</div>; }
const renderRow = (instance = base, statusQuery?: UseQueryResult<WafStatusData>) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <ConfirmProvider><MemoryRouter initialEntries={['/waf']}>
      <Routes>
        <Route path="/waf" element={<><WafDispatcherRow instance={instance} statusQuery={statusQuery} /><Location /></>} />
        <Route path="/waf/:id" element={<Location />} />
        <Route path="/containers/:id" element={<Location />} />
      </Routes>
    </MemoryRouter></ConfirmProvider>
  </QueryClientProvider>
);
const at = () => screen.getByTestId('loc').textContent;

describe('WafDispatcherRow (U1)', () => {
  beforeEach(() => { api.updateWafSettings.mockClear(); api.setWaf.mockClear(); });
  /** A plain cell of the Dispatcher's group header (its ROUTES column) — a plain click on the row. */
  const rowCell = () => screen.getByTestId('waf-group-header').querySelector('[data-col="routes"]') as HTMLElement;
  const line = (name: string) => within(screen.getByText(name).closest('[data-testid="waf-overview-domain"]') as HTMLElement);

  it('clicking the row opens /waf/:id; the name link goes there too; the icon links to the instance page; a domain line\'s controls never navigate', async () => {
    renderRow();
    expect(screen.getByRole('link', { name: /beta$/ })).toHaveAttribute('href', '/waf/i1');
    expect(screen.getByRole('link', { name: 'waf:overview.openInstance' })).toHaveAttribute('href', '/containers/i1');
    expect(screen.getByTestId('waf-row-i1')).toHaveClass('cursor-pointer');
    const user = userEvent.setup();
    await user.selectOptions(line('beta.example.test').getByTestId('waf-domain-level'), 'LOW');
    expect(at()).toBe('/waf');
    await user.selectOptions(line('beta.example.test').getByTestId('waf-domain-level'), 'HIGH'); // back to saved: clean
    await user.click(rowCell());
    expect(at()).toBe('/waf/i1');
  });

  it('WAF lot A — a suspended WAF says it on its row (« Suspended » next to the state) and on each WAF domain line (forced to detection); an off domain shows nothing', () => {
    renderRow({ ...base, wafSuspended: true } as TraefikInstance, running);
    expect(screen.getByTestId('waf-suspended-badge')).toHaveTextContent('waf:suspend.badgeShort');
    expect(line('beta.example.test').getByTestId('waf-domain-forced')).toBeInTheDocument();
    expect(line('blog.example.test').queryByTestId('waf-domain-forced')).toBeNull();
  });
  it('quick controls on each domain line, as the pre-brique-4 overview dropdowns: a choice selects, ONE Save → one PUT for THAT domain', async () => {
    renderRow(base, running);
    expect(screen.getByTestId('waf-domain-count')).toHaveTextContent('1/2');
    const beta = line('beta.example.test');
    expect(beta.getByTestId('waf-domain-toggle')).toBeChecked();
    const mode = beta.getByTestId('waf-domain-mode') as HTMLSelectElement;
    const level = beta.getByTestId('waf-domain-level') as HTMLSelectElement;
    // Fidelity to 5335116^ (WafDispatcherRow): same class, option order and labels.
    for (const sel of [mode, level]) expect(sel.className).toBe('w-full px-2 py-1 bg-surface-tertiary border border-border-secondary rounded text-xs text-content-primary disabled:opacity-50');
    expect([...mode.options].map((o) => [o.value, o.text])).toEqual([['BLOCK', 'waf:overview.modeBlock'], ['DETECT', 'waf:overview.modeDetect']]);
    expect([...level.options].map((o) => [o.value, o.text])).toEqual([['LOW', 'containers:form.wafLevelLow'], ['MEDIUM', 'containers:form.wafLevelMedium'], ['HIGH', 'containers:form.wafLevelHigh'], ['PARANOID', 'containers:form.wafLevelParanoid']]);
    expect([mode.value, level.value]).toEqual(['BLOCK', 'HIGH']);
    expect(mode).toHaveAccessibleName('containers:waf.mode');
    expect(screen.queryAllByRole('radio')).toHaveLength(0); // no segmented buttons on the overview
    const blog = line('blog.example.test');
    expect(blog.getByTestId('waf-domain-toggle')).not.toBeChecked();
    expect(blog.queryByTestId('waf-domain-level')).toBeNull(); // off → « — », as before
    expect(blog.getByTestId('waf-domain-mode-off')).toHaveTextContent('—');
    const user = userEvent.setup();
    for (const l of ['LOW', 'MEDIUM', 'PARANOID', 'MEDIUM']) await user.selectOptions(level, l);
    await user.selectOptions(mode, 'DETECT');
    expect(api.setWaf).not.toHaveBeenCalled(); // choosing never applies
    expect(blog.queryByTestId('waf-domain-save')).toBeNull();
    await user.click(beta.getByTestId('waf-domain-save'));
    await waitFor(() => expect(api.setWaf).toHaveBeenCalledTimes(1));
    expect(api.setWaf).toHaveBeenCalledWith('d1', { wafMode: 'DETECT', wafLevel: 'MEDIUM' });
    expect(screen.queryByText(/exclusions/)).toBeNull(); // exclusions stay in the drill-in (no count here, never a « 0 »)
    expect(api.updateWafSettings).not.toHaveBeenCalled();
  });

  it('each domain line sits IN the columns (same grid template as the header and the Dispatcher row): name · toggle · mode · level · — · — · Save', async () => {
    renderRow(base, running);
    const grid = 'grid-cols-[minmax(0,2fr)_5rem_6.875rem_8.125rem_9.375rem_3.75rem_8.125rem]';
    const dispatcherGrid = rowCell().parentElement!;
    expect(dispatcherGrid.className).toContain(grid);
    const li = screen.getByText('beta.example.test').closest('[data-testid="waf-overview-domain"]') as HTMLElement;
    expect(li.className).toContain(grid);
    expect(li.className).not.toContain('flex-wrap');
    const cols = [...li.children].map((c) => (c as HTMLElement).dataset.col);
    expect(cols).toEqual(['dispatcher', 'waf', 'mode', 'level', 'status', 'routes', 'actions']); // one cell per header, in order
    const cell = (c: string) => li.querySelector(`[data-col="${c}"]`) as HTMLElement;
    expect(within(cell('waf')).getByTestId('waf-domain-toggle')).toBeInTheDocument();
    expect(within(cell('mode')).getByTestId('waf-domain-mode')).toBeInTheDocument();
    expect(within(cell('level')).getByTestId('waf-domain-level')).toBeInTheDocument();
    expect(within(cell('actions')).queryByTestId('waf-domain-save')).toBeNull(); // clean line: nothing to save
    await userEvent.setup().selectOptions(within(cell('level')).getByTestId('waf-domain-level'), 'LOW');
    expect(within(cell('actions')).getByTestId('waf-domain-save')).toBeInTheDocument(); // Save under ACTIONS
    expect(screen.queryByText('waf:overview.perDomain')).toBeNull(); // the Dispatcher row's MODE · LEVEL cells stay empty
  });

  it('colours and widgets as 5335116^: the amber SWITCH (no visible checkbox), cyan mono domain names, the row border / hover, the dropdown class', async () => {
    renderRow(base, running);
    const blog = line('blog.example.test');
    const input = blog.getByTestId('waf-domain-toggle');
    expect(input).toHaveClass('sr-only', 'peer');
    expect(input).toHaveAttribute('role', 'switch');
    expect(input).toHaveAccessibleName('waf:domains.toggle');
    expect(blog.getByTestId('waf-domain-switch').className).toBe("w-11 h-6 bg-surface-tertiary rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[0.125rem] after:left-[0.125rem] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-warning-solid");
    expect(screen.getByText('blog.example.test').parentElement).toHaveClass('pl-6', 'text-sm', 'text-accent', 'font-mono'); // tints finishing: the identity accent (cyan), distinct from info (blue)
    // Domains' card language (lib/cardHealth): the lateral stripe from the real state — running and blocking → green
    expect(screen.getByTestId('waf-row-i1')).toHaveClass('bg-surface-secondary', 'rounded-xl', 'border', 'hover:border-border-secondary', 'transition-colors', 'cursor-pointer', 'border-l-4', '!border-l-success');
    const user = userEvent.setup();
    await user.click(input); // the switch only marks the line dirty
    expect(input).toBeChecked();
    expect(api.setWaf).not.toHaveBeenCalled();
    await user.click(blog.getByTestId('waf-domain-save'));
    await waitFor(() => expect(api.setWaf).toHaveBeenCalledWith('d2', { wafEnabled: true }));
    expect(api.setWaf).toHaveBeenCalledTimes(1);
  });

  it('a calmer Dispatcher row: no « set per domain », the N/M coverage ONLY when partial; status, routes, actions kept', () => {
    const on = { ...base.domains![1], wafEnabled: true, wafMode: 'DETECT', wafLevel: 'LOW' };
    const { unmount } = renderRow(base, running);
    expect(screen.getByTestId('waf-domain-count')).toHaveTextContent('1/2'); // partial → said
    expect(screen.getByText('waf.statusRunning')).toBeInTheDocument();
    expect(screen.getByTestId('waf-row-i1')).toHaveTextContent('2'); // routes
    expect(screen.getByRole('link', { name: 'waf:overview.openInstance' })).toBeInTheDocument();
    unmount();
    const r2 = renderRow({ ...base, domains: [base.domains![0], on] } as unknown as TraefikInstance, running);
    expect(screen.queryByTestId('waf-domain-count')).toBeNull(); // all covered → the status says it
    r2.unmount();
    renderRow({ ...base, wafEnabled: false, domains: [{ ...base.domains![0], wafEnabled: false }, base.domains![1]] } as unknown as TraefikInstance);
    expect(screen.queryByTestId('waf-domain-count')).toBeNull(); // none → « Inactive » says it
    expect(screen.getByText('waf:overview.inactive')).toBeInTheDocument();
    expect(screen.getAllByTestId('waf-overview-domain')).toHaveLength(2); // the domain lines stay
  });

  it('a domain switched on in the draft gets its dropdowns, on + level in the SAME save', async () => {
    renderRow(base, running);
    const user = userEvent.setup();
    const blog = line('blog.example.test');
    await user.click(blog.getByTestId('waf-domain-toggle'));
    await user.selectOptions(blog.getByTestId('waf-domain-level'), 'HIGH');
    await user.click(blog.getByTestId('waf-domain-save'));
    await waitFor(() => expect(api.setWaf).toHaveBeenCalledWith('d2', { wafEnabled: true, wafLevel: 'HIGH' }));
    expect(api.setWaf).toHaveBeenCalledTimes(1);
  });

  it('form B — guards said AHEAD: a domain ending its TLS at the Dispatcher is a non-editable line with its reason and a link to its Termination', () => {
    renderRow({ ...base, domains: [base.domains![0], { ...base.domains![1], tlsTerminationActive: 'DISPATCHER' }] } as unknown as TraefikInstance, running);
    const blocked = screen.getByTestId('waf-blocked-line');
    expect(blocked).toHaveAttribute('data-block', 'terminates');
    expect(blocked).toHaveTextContent('blog.example.test');
    expect(blocked).toHaveTextContent('overview.blocked.terminates');
    expect(within(blocked).queryByRole('switch')).toBeNull(); // never editable here
    expect(within(blocked).getByTestId('waf-blocked-fix')).toHaveAttribute('href', '/certificates/domain/d2?tab=termination');
  });

  it('form B — the « first domain » conflict said AHEAD (no 409 surprise): no WAF yet and a domain terminating at the Dispatcher → the others blocked, naming it', () => {
    const inst = { ...base, wafEnabled: false, domains: [{ ...base.domains![0], wafEnabled: false }, { ...base.domains![1], tlsTermination: 'DISPATCHER' }] } as unknown as TraefikInstance;
    renderRow(inst);
    const lines = screen.getAllByTestId('waf-blocked-line');
    expect(lines.map((l) => l.dataset.block)).toEqual(['conflict', 'terminates']);
    expect(lines[0]).toHaveTextContent('beta.example.test');
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    // lot IA-2a B2: the conflict's fix opens the Termination of the domain that TERMINATES (d2), never the blocked one's
    const fixes = within(lines[0]).getAllByTestId('waf-blocked-fix-neighbour');
    expect(fixes.map((l) => l.getAttribute('href'))).toEqual(['/certificates/domain/d2?tab=termination']);
    expect(fixes[0]).toHaveTextContent('overview.blocked.fixOf');
    expect(api.setWaf).not.toHaveBeenCalled();
  });

  it('form B — ONE eligible domain → ONE bar: the Dispatcher, that domain\'s WAF · MODE · LEVEL, the container\'s state · routes · actions, in the header\'s columns', () => {
    renderRow({ ...base, domains: [base.domains![0]] } as unknown as TraefikInstance, running);
    expect(screen.getByTestId('waf-row-i1')).toHaveAttribute('data-shape', 'bar');
    expect(screen.queryByTestId('waf-group-header')).toBeNull();
    const bar = screen.getByTestId('waf-single-bar');
    expect([...bar.children].map((c) => (c as HTMLElement).dataset.col)).toEqual(['dispatcher', 'waf', 'mode', 'level', 'status', 'routes', 'actions']);
    // the domain is the identity; « beta » repeats « beta.example.test » → the Dispatcher's name is not shown again
    expect(within(bar).getByRole('link', { name: /beta\.example\.test$/ })).toHaveAttribute('href', '/waf/i1');
    expect(within(bar).queryByTestId('waf-single-dispatcher')).toBeNull();
    expect(within(bar).getByTestId('waf-domain-mode')).toHaveValue('BLOCK');
    expect(within(bar).getByText('waf.statusRunning')).toBeInTheDocument();
    expect(within(bar).getByRole('link', { name: 'waf:overview.openInstance' })).toBeInTheDocument();
  });

  it('form B — several domains → a group header WITHOUT the children\'s columns (no empty WAF · MODE · LEVEL cells)', () => {
    renderRow(base, running);
    expect(screen.getByTestId('waf-row-i1')).toHaveAttribute('data-shape', 'group');
    const header = screen.getByTestId('waf-group-header');
    for (const c of ['waf', 'mode', 'level']) expect(header.querySelector(`:scope > [data-col="${c}"]`)).toBeNull();
    expect(header.firstElementChild).toHaveClass('col-span-4');
    expect(screen.getAllByTestId('waf-overview-domain')).toHaveLength(2);
  });

  it('unsaved edits: opening the detail asks first — cancel stays, confirm goes', async () => {
    renderRow(base, running);
    const user = userEvent.setup();
    await user.click(line('blog.example.test').getByTestId('waf-domain-toggle'));
    await user.click(rowCell());
    expect(await screen.findByRole('dialog')).toHaveTextContent('waf:quick.unsavedText');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /cancel/i }));
    expect(at()).toBe('/waf');
    await user.click(rowCell());
    await user.click(await screen.findByRole('button', { name: 'waf:detail.unsavedConfirm' }));
    await waitFor(() => expect(at()).toBe('/waf/i1'));
    expect(api.setWaf).not.toHaveBeenCalled();
  });

  it('the instance icon still goes to /containers without opening the row', async () => {
    renderRow(base, running);
    await userEvent.setup().click(screen.getByRole('link', { name: 'waf:overview.openInstance' }));
    expect(at()).toBe('/containers/i1');
  });
  it('convergence — a one-domain card keeps the Dispatcher\'s name only when it says something more; the stripe follows the state (detection → yellow, degraded → red, no WAF → gray)', () => {
    const vip = { ...base, name: 'client_vip', domains: [{ ...base.domains![0], name: 'osteopatheanimalier-nantes.fr' }] } as unknown as TraefikInstance;
    const a = renderRow(vip, running);
    expect(screen.getByTestId('waf-single-dispatcher')).toHaveTextContent('waf:overview.dispatcherMeta');
    a.unmount();
    const b = renderRow({ ...base, domains: [{ ...base.domains![0], wafMode: 'DETECT' }] } as unknown as TraefikInstance, running);
    expect(screen.getByTestId('waf-row-i1')).toHaveClass('!border-l-warning');
    b.unmount();
    const c = renderRow(base, { data: { status: 'STOPPED' }, isLoading: false, isError: false } as unknown as UseQueryResult<WafStatusData>);
    expect(screen.getByTestId('waf-row-i1')).toHaveClass('!border-l-danger');
    c.unmount();
    renderRow({ ...base, wafEnabled: false, domains: [{ ...base.domains![0], wafEnabled: false }] } as unknown as TraefikInstance);
    expect(screen.getByTestId('waf-row-i1')).toHaveClass('!border-l-border-secondary');
  });
});
