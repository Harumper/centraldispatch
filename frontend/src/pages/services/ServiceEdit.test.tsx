// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 1c — the detail-page sections on the shared model, rendered and driven
 * through the DOM. These tests assert the RECONCILED behaviour (not the old
 * payloads): where the health check is edited, what the type shows, which
 * route options exist, and what each section PUTs.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import GeneralSection from './GeneralSection';
import BackendsSection from './BackendsSection';
import ServiceRoutes from './ServiceRoutes';
import type { Service, Route } from '../../types/models';

const BE = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', host: '10.0.0.5', name: 'nas' };
const DOM = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', name: 'alpha.example.test' };

const api = vi.hoisted(() => ({
  updateService: vi.fn(async (_id: string, data: Record<string, unknown>) => ({ data })),
  createRoute: vi.fn(async (data: Record<string, unknown>) => ({ data })),
  updateRoute: vi.fn(async (_id: string, data: Record<string, unknown>) => ({ data })),
}));
vi.mock('../../services/api', () => ({
  serviceApi: { updateService: api.updateService },
  routeApi: { createRoute: api.createRoute, updateRoute: api.updateRoute, deleteRoute: vi.fn(), toggleRoute: vi.fn() },
  domainApi: { getDomains: async () => ({ data: [DOM] }) },
  backendApi: { list: async () => ({ data: [BE] }), get: async () => ({ data: BE }) },
  trustAnchorApi: { list: async () => [] }, // brique 3: the strict verification form in the Backends tab
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../hooks/useConfirm', () => ({ useConfirm: () => async () => true }));

const route = {
  id: 'r1', domainId: DOM.id, domain: DOM, subdomain: 'api', pathPrefix: '/v1', type: 'HTTP',
  enabled: true, tlsEnabled: true, websocket: false, stripPrefix: false, passHostHeader: true,
} as unknown as Route;

const service = {
  id: 'svc-1', name: 'alpha', description: '', type: 'TCP', environment: '', tags: [],
  loadBalancer: false, lbStrategy: 'ROUND_ROBIN', lbStickySessions: false, lbCookieName: null,
  lbHealthCheck: false, lbHealthPath: null, lbHealthInterval: undefined, lbHealthTimeout: undefined,
  lbPassHostHeader: true, insecureSkipVerify: false, healthEndpoint: null, healthCheckMethod: 'TCP', healthCheckInterval: 60,
  backends: [{ id: 'j1', backendId: BE.id, port: 3000, protocol: 'http', weight: 1, healthy: true, backend: BE }],
  routes: [route], status: 'ONLINE',
} as unknown as Service;

function renderWith(el: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter>{el}</MemoryRouter></QueryClientProvider>);
}
const edit = () => userEvent.click(screen.getAllByRole('button').find(b => b.querySelector('svg') && b.textContent === '')!);
const save = () => userEvent.click(screen.getByRole('button', { name: 'common:save' }));
const setValue = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });

beforeEach(() => { api.updateService.mockClear(); api.createRoute.mockClear(); api.updateRoute.mockClear(); });

describe('General tab', () => {
  it('shows the type derived from the first route, read-only, and a read-only health-check summary', async () => {
    renderWith(<GeneralSection service={service} onRefresh={() => {}} />);
    expect(screen.getByText('HTTP')).toBeInTheDocument();          // stored TCP, first route HTTP
    expect(screen.getByText('services:general.healthCheckDisabled')).toBeInTheDocument();
    expect(screen.getByText('services:general.healthCheckEditHint')).toBeInTheDocument();
    await edit();
    expect(screen.queryByDisplayValue('TCP')).toBeNull();           // no type select any more
    expect(screen.queryByPlaceholderText('/health (empty = disabled)')).toBeNull(); // no health-check inputs here
    expect(screen.getByText('services:general.typeDerivedHelp')).toBeInTheDocument();
  });

  it('PUTs identity + monitoring + LB settings with the derived type, never the health check', async () => {
    // https junction: the skip-verify checkbox is only offered for https backends (Track 1 lot 4).
    const httpsService = { ...service, backends: [{ ...service.backends![0], protocol: 'https' }] } as unknown as Service;
    renderWith(<GeneralSection service={httpsService} onRefresh={() => {}} />);
    await edit();
    const name = screen.getByDisplayValue('alpha');
    setValue(name, 'alpha-2');
    await userEvent.selectOptions(screen.getByDisplayValue('services:monitoring.methodTcp'), 'GET');
    setValue(screen.getByPlaceholderText('/health'), '/status'); // endpoint appears only for HEAD/GET (decision 7)
    await userEvent.click(screen.getByRole('checkbox', { name: /services:general.skipTlsVerify/ }));
    await save();

    await waitFor(() => expect(api.updateService).toHaveBeenCalledTimes(1));
    const sent = api.updateService.mock.calls[0][1];
    expect(sent).toEqual({
      name: 'alpha-2', description: '', type: 'HTTP', environment: '',
      healthEndpoint: '/status', healthCheckMethod: 'GET', healthCheckInterval: 60, tags: [],
      loadBalancer: false, lbStrategy: 'ROUND_ROBIN', lbStickySessions: false, lbCookieName: null,
      lbPassHostHeader: true, insecureSkipVerify: true,
    });
  });

  it('Track 1 lot 4: no skip-verify checkbox on an http backend (no effect); still shown while checked, flagged without effect', async () => {
    const { unmount } = renderWith(<GeneralSection service={service} onRefresh={() => {}} />);
    await edit();
    expect(screen.queryByRole('checkbox', { name: /services:general.skipTlsVerify/ })).toBeNull();
    unmount();
    renderWith(<GeneralSection service={{ ...service, insecureSkipVerify: true } as unknown as Service} onRefresh={() => {}} />);
    await edit();
    expect(screen.getByRole('checkbox', { name: /services:general.skipTlsVerify/ })).toBeChecked();
    expect(screen.getByText('services:general.skipTlsVerifyNoEffect')).toBeInTheDocument();
  });

  it('hides the monitoring endpoint for TCP and refuses an invalid name before calling the API', async () => {
    renderWith(<GeneralSection service={service} onRefresh={() => {}} />);
    await edit();
    expect(screen.queryByPlaceholderText('/health')).toBeNull();
    setValue(screen.getByDisplayValue('alpha'), 'bad/name');
    await save();
    expect(api.updateService).not.toHaveBeenCalled();
  });
});

describe('Backends tab', () => {
  it('is the single place editing the Traefik health check: path drives the flag, 10s/3s fallbacks', async () => {
    renderWith(<BackendsSection service={service} onRefresh={() => {}} />);
    expect(screen.getByTestId('health-section')).toHaveTextContent('services:backends.healthCheckOff'); // lot E: its titled section says it is off
    await edit();
    expect(screen.getByText('services:backends.healthMethodHint')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();                              // no lbHealthCheck checkbox
    setValue(screen.getByPlaceholderText('services:backends.healthPathPlaceholder'), '/healthz');
    await save();

    await waitFor(() => expect(api.updateService).toHaveBeenCalledTimes(1));
    expect(api.updateService.mock.calls[0][1]).toEqual({
      backends: [{ backendId: BE.id, port: 3000, protocol: 'http', weight: 1 }],
      lbHealthCheck: true, lbHealthPath: '/healthz', lbHealthInterval: '10s', lbHealthTimeout: '3s',
    });
  });

  it('an empty path disables the health check', async () => {
    const withCheck = { ...service, lbHealthCheck: true, lbHealthPath: '/hc', lbHealthInterval: '20s', lbHealthTimeout: '2s' } as unknown as Service;
    renderWith(<BackendsSection service={withCheck} onRefresh={() => {}} />);
    expect(screen.getByText('/hc')).toBeInTheDocument(); // summary shown while enabled
    await edit();
    setValue(screen.getByDisplayValue('/hc'), '');
    await save();
    await waitFor(() => expect(api.updateService).toHaveBeenCalledTimes(1));
    expect(api.updateService.mock.calls[0][1]).toMatchObject({ lbHealthCheck: false, lbHealthPath: null, lbHealthInterval: '20s', lbHealthTimeout: '2s' });
  });
});

describe('Routes tab', () => {
  it('offers stripPrefix and passHostHeader on HTTP routes and PUTs them (decision 4)', async () => {
    renderWith(<ServiceRoutes service={service} onRefresh={() => {}} />);
    await userEvent.click(screen.getAllByRole('button').find(b => b.querySelector('svg') && !b.textContent && b.className.includes('hover:text-content-primary'))!);
    // the edit (pencil) button sits between toggle and delete in each row: pick by the form appearing
    if (!screen.queryByText('services:routes.editRoute')) {
      const buttons = screen.getAllByRole('button');
      await userEvent.click(buttons[buttons.length - 2]);
    }
    expect(screen.getByText('services:routes.editRoute')).toBeInTheDocument();
    expect(screen.getByLabelText('common:enabled')).toBeChecked();                  // kept on edit
    await userEvent.click(screen.getByLabelText('services:routes.stripPrefix'));
    await userEvent.click(screen.getByLabelText('services:routes.passHostHeader'));
    await save();

    await waitFor(() => expect(api.updateRoute).toHaveBeenCalledTimes(1));
    expect(api.updateRoute.mock.calls[0][1]).toEqual({
      domainId: DOM.id, subdomain: 'api', pathPrefix: '/v1', type: 'HTTP', enabled: true, tlsEnabled: true, websocket: false,
      stripPrefix: true, passHostHeader: false, brandAllErrors: false,
      serviceUrl: 'http://10.0.0.5:3000', serviceName: 'alpha', serviceId: 'svc-1',
    });
  });

  it('« brand all errors »: off by default, the website-only warning shows when ticked, and it is PUT', async () => {
    renderWith(<ServiceRoutes service={service} onRefresh={() => {}} />);
    await userEvent.click(screen.getAllByRole('button').find(b => b.querySelector('svg') && !b.textContent && b.className.includes('hover:text-content-primary'))!);
    if (!screen.queryByText('services:routes.editRoute')) { const buttons = screen.getAllByRole('button'); await userEvent.click(buttons[buttons.length - 2]); }
    expect(screen.getByLabelText('services:routes.brandAllErrors')).not.toBeChecked();
    expect(screen.queryByTestId('brand-all-errors-warning')).toBeNull();
    await userEvent.click(screen.getByLabelText('services:routes.brandAllErrors'));
    expect(screen.getByTestId('brand-all-errors-warning')).toHaveTextContent('services:routes.brandAllErrorsWarning');
    await save();
    await waitFor(() => expect(api.updateRoute).toHaveBeenCalledTimes(1));
    expect(api.updateRoute.mock.calls[0][1]).toMatchObject({ brandAllErrors: true });
  });

  it('creating a route from the tab names it like the wizard and includes the route options', async () => {
    renderWith(<ServiceRoutes service={{ ...service, routes: [] } as unknown as Service} onRefresh={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'services:routes.addARoute' }));
    const domain = await screen.findByDisplayValue('services:routes.selectDomain');
    await waitFor(() => expect((domain as HTMLSelectElement).options.length).toBe(2));
    await userEvent.selectOptions(domain, DOM.id);
    await save();
    await waitFor(() => expect(api.createRoute).toHaveBeenCalledTimes(1));
    expect(api.createRoute.mock.calls[0][0]).toMatchObject({
      name: 'alpha.example.test -> alpha', subdomain: '@', type: 'HTTP', stripPrefix: false, passHostHeader: true, enabled: true,
    });
  });
});
