// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot B — the new-instance form never creates a standalone dispatcher by accident: Master by
 * default when none exists, otherwise a dispatcher with a REQUIRED Master parent; standalone is
 * an explicit advanced option with a warning; WAF only for internal dispatchers; port clashes
 * are flagged before submit.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import ContainerNew from './ContainerNew';

const api = vi.hoisted(() => ({ instances: [] as unknown[], create: vi.fn(async (d: Record<string, unknown>) => ({ data: { id: 'new', ...d } })) }));
vi.mock('../../services/api', () => ({ traefikApi: { getInstances: async () => ({ data: api.instances }), createInstance: api.create } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, p?: { list?: string }) => (p?.list ? `${k}|${p.list}` : k) }), initReactI18next: { type: '3rdParty', init: () => {} } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const MASTER = { id: 'm1', name: 'edge', role: 'MASTER', parentId: null, httpPort: 80, httpsPort: 443, dashboardPort: null, metricsPort: 23101, entryPoints: [] };
const renderPage = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><ContainerNew /></MemoryRouter></QueryClientProvider>);
const role = () => screen.getByLabelText('form.role') as HTMLSelectElement;
beforeEach(() => { vi.clearAllMocks(); sessionStorage.clear(); api.instances = []; });

describe('ContainerNew defaults', () => {
  it('no Master yet → Master by default, ports shown, WAF replaced by the explanatory note', async () => {
    renderPage();
    await waitFor(() => expect(role().value).toBe('MASTER'));
    expect(screen.getByLabelText('form.httpPort')).toBeInTheDocument();
    expect(screen.getByTestId('waf-note')).toHaveTextContent('form.wafOnlyInternal');
  });
  it('a Master exists → dispatcher behind it by default (parent preselected, required), no ports, the WAF said per domain', async () => {
    api.instances = [MASTER];
    renderPage();
    expect((await screen.findByLabelText('form.parentInstance *') as HTMLSelectElement).value).toBe('m1');
    expect(role().value).toBe('DISPATCHER');
    expect(screen.queryByLabelText('form.httpPort')).not.toBeInTheDocument();
    expect(screen.getByTestId('waf-note')).toHaveTextContent('form.wafPerDomain'); // brique 4: nothing to choose on the instance
    await userEvent.type(screen.getByLabelText('form.name *'), 'inner');
    await userEvent.click(screen.getByRole('button', { name: 'containers:newPage.submit' }));
    await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
    expect(api.create.mock.calls[0][0]).toMatchObject({ role: 'DISPATCHER', parentId: 'm1' });
    expect(api.create.mock.calls[0][0]).not.toHaveProperty('standalone');
    for (const k of ['wafEnabled', 'wafMode', 'wafLevel']) expect(api.create.mock.calls[0][0]).not.toHaveProperty(k); // the API refuses them now
  });
  it('dispatcher chosen with no Master at all → explained, cannot be created by accident', async () => {
    renderPage();
    await screen.findByTestId('waf-note');
    await waitFor(() => expect(role().value).toBe('MASTER'));
    await userEvent.selectOptions(role(), 'DISPATCHER');
    expect(screen.getByTestId('no-master')).toHaveTextContent('form.noMasterYet');
    await userEvent.type(screen.getByLabelText('form.name *'), 'oops');
    await userEvent.click(screen.getByRole('button', { name: 'containers:newPage.submit' }));
    expect(api.create).not.toHaveBeenCalled();
  });
});

describe('advanced standalone + port clashes', () => {
  it('standalone needs the explicit checkbox, shows the warning and the ports; 80/443 next to the Master is flagged and blocked', async () => {
    api.instances = [MASTER];
    renderPage();
    await screen.findByLabelText('form.parentInstance *');
    await userEvent.click(screen.getByLabelText('form.standaloneAdvanced'));
    expect(screen.getByTestId('standalone-warning')).toHaveTextContent('form.standaloneWarning');
    expect(screen.getByTestId('waf-note')).toBeInTheDocument();
    expect(screen.getByTestId('port-clash')).toHaveTextContent('form.portClash|80/tcp (edge), 443/tcp (edge)');
    await userEvent.type(screen.getByLabelText('form.name *'), 'solo');
    await userEvent.click(screen.getByRole('button', { name: 'containers:newPage.submit' }));
    expect(api.create).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByLabelText('form.httpPort')); await userEvent.type(screen.getByLabelText('form.httpPort'), '8080');
    await userEvent.clear(screen.getByLabelText('form.httpsPort')); await userEvent.type(screen.getByLabelText('form.httpsPort'), '8443');
    expect(screen.queryByTestId('port-clash')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'containers:newPage.submit' }));
    await waitFor(() => expect(api.create.mock.calls[0][0]).toMatchObject({ role: 'DISPATCHER', parentId: null, httpPort: 8080, httpsPort: 8443 }));
  });
});
