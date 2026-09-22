/**
 * Lot 1b — the creation page wired on the shared model must POST exactly what
 * it posted before. The form is driven through the DOM (real steps, real
 * BackendInput), the API client is mocked, and the captured payloads are
 * compared with the verbatim legacy builders in src/test/legacyServicePayloads.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import ServiceNew from './ServiceNew';
import type { Backend, Domain } from '../../types/models';
import {
  LEGACY_DEFAULT_FORM_DATA, legacyCreateService, legacyCreateRoute, type LegacyWizardFormData,
} from '../../test/legacyServicePayloads';

const BE = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', host: '10.0.0.5', name: 'nas' };
const DOM = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', name: 'app-demo.fr', provider: 'OVH' };
const BACKENDS = [BE] as unknown as Backend[];
const DOMAINS = [DOM] as unknown as Domain[];

const api = vi.hoisted(() => ({
  createService: vi.fn(async (data: Record<string, unknown>) => ({ data: { id: 'svc-1', ...data } })),
  createRoute: vi.fn(async (data: Record<string, unknown>) => ({ data: { id: 'r-1', ...data } })),
}));
vi.mock('../../services/api', () => ({
  serviceApi: { createService: api.createService },
  routeApi: { createRoute: api.createRoute },
  domainApi: { getDomains: async () => ({ data: DOMAINS }) },
  backendApi: { list: async () => ({ data: BACKENDS }), get: async () => ({ data: BE }) },
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    // Fallback text with {{var}} interpolation, like the real t() for keys without a bundle.
    t: (k: string, d?: string | Record<string, unknown>, opts?: Record<string, unknown>) => {
      const text = typeof d === 'string' ? d : k;
      const vars = (typeof d === 'object' ? d : opts) ?? {};
      return text.replace(/\{\{(\w+)\}\}/g, (_m, n: string) => String(vars[n] ?? ''));
    },
  }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/services/new']}>
        <Routes>
          <Route path="/services/new" element={<ServiceNew />} />
          <Route path="*" element={<div data-testid="elsewhere" />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

/** Legacy wizard form for a scenario; `lbHealthCheck` follows the path (lot 1c decision 5). */
const legacy = (over: Partial<LegacyWizardFormData>): LegacyWizardFormData => {
  const f = { ...LEGACY_DEFAULT_FORM_DATA, ...over };
  return { ...f, lbHealthCheck: f.lbHealthPath.trim() !== '' };
};
const nameInput = () => screen.getByPlaceholderText('services:wizardInfo.namePlaceholder') as HTMLInputElement;
const domainSelect = () => screen.getByDisplayValue('services:wizardDomain.noDomainOption') as HTMLSelectElement;
const submit = () => userEvent.click(screen.getByRole('button', { name: 'services:wizard.createService' }));
/** Controlled number inputs coerce '' to a fallback on change, so set them in one event like a paste. */
const setNumber = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });

/** Type a free host into the n-th BackendInput and pick the one-off option. */
async function typeHost(rowButton: HTMLElement, host: string) {
  await userEvent.click(rowButton);
  await userEvent.type(screen.getByPlaceholderText('Nom d’un backend, ou IP / hôte (ex. 10.0.20.5)'), host);
  await userEvent.click(screen.getByRole('button', { name: new RegExp(`Utiliser « ${host} »`) }));
}

beforeEach(() => {
  sessionStorage.clear();
  api.createService.mockClear();
  api.createRoute.mockClear();
});

describe('ServiceNew on the shared model — payload equality with the legacy page', () => {
  it('simple service (managed backend claimed from /backends/new) with an apex TLS route', async () => {
    sessionStorage.setItem('pendingBackendId', BE.id);
    renderPage();
    await userEvent.type(nameInput(), 'app-demo');
    setNumber(screen.getByPlaceholderText('Port'), '3000');
    await waitFor(() => expect(domainSelect().options.length).toBe(2));
    await userEvent.selectOptions(domainSelect(), DOM.id);
    await submit();

    await waitFor(() => expect(api.createRoute).toHaveBeenCalledTimes(1));
    const form = legacy({ name: 'app-demo', domainId: DOM.id, backends: [{ backendId: BE.id, host: '', port: 3000, protocol: 'http', weight: 1, ephemeral: false }] });
    expect(api.createService).toHaveBeenCalledWith(legacyCreateService(form));
    expect(api.createRoute).toHaveBeenCalledWith(legacyCreateRoute(form, DOMAINS, 'svc-1', BACKENDS));
  });

  it('load balancer WEIGHTED with a Quick IP row and an empty row silently dropped', async () => {
    sessionStorage.setItem('pendingBackendId', BE.id);
    const { container } = renderPage();
    await userEvent.type(nameInput(), 'api');
    await userEvent.click(screen.getByLabelText('services:wizardInfo.enableLoadBalancer'));
    await userEvent.selectOptions(screen.getByDisplayValue('Round-Robin'), 'WEIGHTED');
    const addRow = screen.getByRole('button', { name: 'services:backends.addBackend' });
    await userEvent.click(addRow); await userEvent.click(addRow);
    const rows = container.querySelectorAll('.grid.grid-cols-\\[1fr_80px_100px_60px_40px\\]');
    expect(rows).toHaveLength(3);
    const r0 = within(rows[0] as HTMLElement), r1 = within(rows[1] as HTMLElement);
    setNumber(r0.getByPlaceholderText('Port'), '8080');
    await userEvent.selectOptions(r0.getByDisplayValue('http'), 'h2c');
    setNumber(r0.getByTitle('services:backends.weight'), '3');
    await typeHost(rows[1].querySelector('button')!, '10.0.0.7');
    setNumber(r1.getByPlaceholderText('Port'), '8080');
    await waitFor(() => expect(domainSelect().options.length).toBe(2));
    await userEvent.selectOptions(domainSelect(), DOM.id);
    const sub = screen.getByPlaceholderText('@ for root, or api, www, etc.');
    await userEvent.clear(sub); await userEvent.type(sub, 'api');
    await userEvent.type(screen.getByPlaceholderText('/api, /v1, etc.'), '/v1');
    await userEvent.click(screen.getByLabelText('services:routes.stripPrefix'));
    await userEvent.click(screen.getByLabelText(/services:wizardOptions.enableTls/));
    await submit();

    await waitFor(() => expect(api.createRoute).toHaveBeenCalledTimes(1));
    const form = legacy({
      name: 'api', loadBalancer: true, lbStrategy: 'WEIGHTED', domainId: DOM.id, subdomain: 'api', pathPrefix: '/v1', stripPrefix: true, tlsEnabled: false,
      backends: [
        { backendId: BE.id, host: '', port: 8080, protocol: 'h2c', weight: 3, ephemeral: false },
        { backendId: null, host: '10.0.0.7', port: 8080, protocol: 'http', weight: 1, ephemeral: true },
        { backendId: null, host: '', port: 80, protocol: 'http', weight: 1 },
      ],
    });
    expect(api.createService).toHaveBeenCalledWith(legacyCreateService(form));
    expect((api.createService.mock.calls[0][0].backends as unknown[]).length).toBe(2);
    expect(api.createRoute).toHaveBeenCalledWith(legacyCreateRoute(form, DOMAINS, 'svc-1', BACKENDS));
  });

  it('Quick IP one-off, https + skip TLS verify, GET monitoring, no domain → no route', async () => {
    const { container } = renderPage();
    await userEvent.type(nameInput(), 'idrac');
    await typeHost(container.querySelector('.grid.grid-cols-\\[1fr_100px_120px\\] button')!, '10.0.0.9');
    setNumber(screen.getByPlaceholderText('Port'), '443');
    await userEvent.selectOptions(screen.getByDisplayValue('http'), 'https');
    await userEvent.click(screen.getByRole('checkbox', { name: /services:general.skipTlsVerify/ }));
    await userEvent.selectOptions(screen.getByDisplayValue('services:monitoring.methodTcp'), 'GET');
    await userEvent.type(screen.getByPlaceholderText('services:monitoring.endpointPlaceholder'), '/status');
    await submit();

    await waitFor(() => expect(api.createService).toHaveBeenCalledTimes(1));
    const form = legacy({
      name: 'idrac', insecureSkipVerify: true, healthCheckMethod: 'GET', healthEndpoint: '/status',
      backends: [{ backendId: null, host: '10.0.0.9', port: 443, protocol: 'https', weight: 1, ephemeral: true }],
    });
    expect(api.createService).toHaveBeenCalledWith(legacyCreateService(form));
    expect(api.createRoute).not.toHaveBeenCalled();
  });

  it('toggling the load balancer off keeps every backend row (lot 1c decision 6: display-only flag)', async () => {
    sessionStorage.setItem('pendingBackendId', BE.id);
    const { container } = renderPage();
    await userEvent.type(nameInput(), 'keep');
    const lb = screen.getByLabelText('services:wizardInfo.enableLoadBalancer');
    await userEvent.click(lb);
    await userEvent.click(screen.getByRole('button', { name: 'services:backends.addBackend' }));
    const rows = container.querySelectorAll('.grid.grid-cols-\\[1fr_80px_100px_60px_40px\\]');
    await typeHost(rows[1].querySelector('button')!, '10.0.0.7');
    await userEvent.click(lb); // back to single-backend display
    await submit();

    await waitFor(() => expect(api.createService).toHaveBeenCalledTimes(1));
    const sent = api.createService.mock.calls[0][0];
    expect(sent.loadBalancer).toBe(false);
    expect(sent.backends).toEqual([
      { backendId: BE.id, port: 80, protocol: 'http', weight: 1 },
      { host: '10.0.0.7', port: 80, protocol: 'http', weight: 1, ephemeral: true },
    ]);
  });

  it('refuses to submit without a name, then without a usable backend (same two gates as before)', async () => {
    renderPage();
    await submit();
    expect(api.createService).not.toHaveBeenCalled();
    await userEvent.type(nameInput(), 'x');
    await submit();
    expect(api.createService).not.toHaveBeenCalled();
  });
});

describe('ServiceNew — draft and return flows', () => {
  it('coming back from /domains/new preselects the pending domain', async () => {
    sessionStorage.setItem('pendingDomainId', DOM.id);
    renderPage();
    await waitFor(() => expect(screen.getByPlaceholderText('@ for root, or api, www, etc.')).toBeInTheDocument());
    // 2nd combobox in DOM order: protocol (step 1), then the domain select (step 2).
    await waitFor(() => expect((screen.getAllByRole('combobox')[1] as HTMLSelectElement).value).toBe(DOM.id));
    expect(sessionStorage.getItem('pendingDomainId')).toBeNull();
  });

  it('persists a draft via useFormDraft, offers it back in the banner, and resumes it', async () => {
    const first = renderPage();
    await userEvent.type(nameInput(), 'draft-me');
    await waitFor(() => expect(JSON.parse(sessionStorage.getItem('serviceNew.draft')!).service.name).toBe('draft-me'));
    first.unmount();

    renderPage();
    expect(screen.getByText('services:newPage.draftBanner')).toBeInTheDocument();
    expect(nameInput().value).toBe('');
    await userEvent.click(screen.getByRole('button', { name: 'services:newPage.resumeDraft' }));
    expect(nameInput().value).toBe('draft-me');
    expect(screen.queryByText('services:newPage.draftBanner')).toBeNull();
  });

  it('resumes silently (no banner) when a pending backend is being claimed', async () => {
    const first = renderPage();
    await userEvent.type(nameInput(), 'silent');
    first.unmount();
    sessionStorage.setItem('pendingBackendId', BE.id);
    renderPage();
    expect(screen.queryByText('services:newPage.draftBanner')).toBeNull();
    expect(nameInput().value).toBe('silent');
  });

  it('clears the draft on successful submit', async () => {
    sessionStorage.setItem('pendingBackendId', BE.id);
    renderPage();
    await userEvent.type(nameInput(), 'done');
    await submit();
    await waitFor(() => expect(api.createService).toHaveBeenCalled());
    await waitFor(() => expect(sessionStorage.getItem('serviceNew.draft')).toBeNull());
  });
});
