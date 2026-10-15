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

const base = { id: 'i1', name: 'beta', role: 'DISPATCHER', wafEnabled: true, domains: [{ id: 'd1', name: 'beta.example.test', wafEnabled: true, wafMode: 'BLOCK', wafLevel: 'HIGH' }, { id: 'd2', name: 'blog.example.test', wafEnabled: false }] } as unknown as TraefikInstance;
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

  it('brique 4: no Dispatcher toggle nor mode/level selects — the WAF count of its domains, each domain with its own mode · level', () => {
    renderRow(base, running);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryAllByRole('combobox')).toHaveLength(0);
    expect(screen.getByTestId('waf-domain-count')).toHaveTextContent('1/2');
    expect(screen.getByText('beta.example.test').parentElement).toHaveTextContent('waf:overview.modeBlock · HIGH');
    expect(screen.getByText('blog.example.test').parentElement).not.toHaveTextContent('waf:overview.mode');
    expect(screen.queryByRole('button', { name: /actionUndeploy/ })).toBeNull(); // the container goes with its last WAF domain
    expect(api.updateWafSettings).not.toHaveBeenCalled();
  });

  it('the instance icon still goes to /containers without opening the row', async () => {
    renderRow(base, running);
    await userEvent.setup().click(screen.getByRole('link', { name: 'waf:overview.openInstance' }));
    expect(at()).toBe('/containers/i1');
  });
});
