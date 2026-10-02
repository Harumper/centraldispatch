// SPDX-License-Identifier: AGPL-3.0-or-later
/** U1: the dispatcher ROW opens /waf/:id like every other list; inline controls never navigate; the instance page keeps an explicit icon link. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { ConfirmProvider } from '../../components/ConfirmModal';
import WafDispatcherRow from './WafDispatcherRow';
import type { TraefikInstance } from '../../types/models';
import type { UseQueryResult } from '@tanstack/react-query';
import type { WafStatusData } from '../../hooks/useWafStatus';

const api = vi.hoisted(() => ({ updateWafSettings: vi.fn(async () => ({ data: {} })), undeployWaf: vi.fn(async () => ({ data: {} })) }));
vi.mock('../../services/api', () => ({ traefikApi: new Proxy({}, { get: (_t, prop: string) => (api as Record<string, unknown>)[prop] ?? vi.fn(async () => ({ data: {} })) }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }), initReactI18next: { type: '3rdParty', init: () => {} } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const base = { id: 'i1', name: 'beta', role: 'DISPATCHER', wafEnabled: true, wafMode: 'BLOCK', wafLevel: 'MEDIUM', domains: [{ id: 'd1', name: 'beta.example.test' }] } as unknown as TraefikInstance;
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
  beforeEach(() => { api.updateWafSettings.mockClear(); api.undeployWaf.mockClear(); });

  it('clicking the row (a domain sub-row) opens /waf/:id; the name link goes there too; the icon links to the instance page', async () => {
    renderRow();
    expect(screen.getByRole('link', { name: /beta$/ })).toHaveAttribute('href', '/waf/i1');
    expect(screen.getByRole('link', { name: 'waf:overview.openInstance' })).toHaveAttribute('href', '/containers/i1');
    expect(screen.getByTestId('waf-row-i1')).toHaveClass('cursor-pointer');
    await userEvent.setup().click(screen.getByText('beta.example.test'));
    expect(at()).toBe('/waf/i1');
  });

  it('inline controls never navigate: mode/level selects, Undeploy (opens the confirm), instance icon (goes to /containers)', async () => {
    const user = userEvent.setup();
    renderRow(base, running);
    const [mode, level] = screen.getAllByRole('combobox');
    await user.selectOptions(mode, 'DETECT');
    expect(at()).toBe('/waf');
    await user.selectOptions(level, 'HIGH');
    expect(at()).toBe('/waf');
    expect(api.updateWafSettings).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole('button', { name: /actionUndeploy/ }));
    expect(at()).toBe('/waf');
    expect(await screen.findByText('waf:overview.undeployConfirmTitle')).toBeInTheDocument(); // confirm dialog, not navigation
    await user.click(screen.getByRole('link', { name: 'waf:overview.openInstance' }));
    expect(at()).toBe('/containers/i1');
  });

  it('the WAF toggle records intent without navigating', async () => {
    renderRow({ ...base, wafEnabled: false });
    await userEvent.setup().click(screen.getByRole('checkbox'));
    expect(at()).toBe('/waf');
    expect(api.updateWafSettings).toHaveBeenCalledWith('i1', { wafEnabled: true });
  });
});
