// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Creation wizard on the shared model. Driven through the DOM (real steps,
 * real BackendInput), API client mocked. The final POST /services (+ /routes)
 * is compared with the verbatim legacy builders in src/test/legacyServicePayloads:
 * the wizard shell must not change what is sent.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { render, screen, waitFor, within, fireEvent, act } from '@testing-library/react';
import { STEP_SETTLE_MS } from '../../hooks/useStepSettle';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import ServiceNew from './ServiceNew';
import type { Backend, Domain } from '../../types/models';
import {
  LEGACY_DEFAULT_FORM_DATA, legacyCreateService, legacyCreateRoute, type LegacyWizardFormData,
} from '../../test/legacyServicePayloads';

const BE = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', host: '10.0.0.5', name: 'nas' };
const DOM = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', name: 'alpha.example.test' };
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
const next = () => userEvent.click(screen.getByRole('button', { name: 'services:wizard.next' }));
const previous = () => userEvent.click(screen.getByRole('button', { name: 'services:wizard.previous' }));
// The Create button is disabled for a short settle window after reaching Options (double-click guard).
const create = async () => { await waitFor(() => expect(screen.getByRole('button', { name: 'services:wizard.createService' })).toBeEnabled(), { timeout: 2000 }); await userEvent.click(screen.getByRole('button', { name: 'services:wizard.createService' })); };
const onStep = (n: number) => screen.getByRole('button', { current: 'step' }).textContent?.startsWith(String(n));
const setNumber = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });

async function typeHost(rowButton: HTMLElement, host: string) {
  await userEvent.click(rowButton);
  await userEvent.type(screen.getByPlaceholderText('Nom d’un backend, ou IP / hôte (ex. 10.0.20.5)'), host);
  await userEvent.click(screen.getByRole('button', { name: new RegExp(`Utiliser « ${host} »`) }));
}
async function pickDomain() {
  await waitFor(() => expect(domainSelect().options.length).toBe(2));
  await userEvent.selectOptions(domainSelect(), DOM.id);
}

beforeEach(() => {
  sessionStorage.clear();
  api.createService.mockClear();
  api.createRoute.mockClear();
});

describe('regression: ONE click on Next must never submit the wizard', () => {
  it('the node that received the click on step 2 is NOT reused as the submit button: it stays type=button and leaves the DOM', async () => {
    sessionStorage.setItem('pendingBackendId', BE.id);
    renderPage();
    await userEvent.type(nameInput(), 'alpha');
    setNumber(screen.getByPlaceholderText('Port'), '3000');
    await next();
    await pickDomain();
    const nextNode = screen.getByRole('button', { name: 'services:wizard.next' }) as HTMLButtonElement;
    fireEvent.click(nextNode); // the navigation click
    expect(onStep(3)).toBe(true);
    const createNode = screen.getByRole('button', { name: 'services:wizard.createService' }) as HTMLButtonElement;
    // In a browser the activation behaviour of THIS click runs after React re-rendered and reads the node's
    // current type: with a reused node it would be "submit" → form submitted. It must be a different node.
    expect(createNode).not.toBe(nextNode);
    expect(nextNode.isConnected).toBe(false);
    expect(nextNode.type).toBe('button');
    expect(api.createService).not.toHaveBeenCalled();
  });

  it('a submit fired right after the step change (same gesture) is refused synchronously; Create works once settled', async () => {
    sessionStorage.setItem('pendingBackendId', BE.id);
    renderPage();
    await userEvent.type(nameInput(), 'alpha');
    setNumber(screen.getByPlaceholderText('Port'), '3000');
    await next();
    await pickDomain();
    // C5-ter: the guard measures its window on the WALL CLOCK (useStepSettle: Date.now()). « The same gesture »
    // must be the same instant: the clock is frozen while the test fires it — under load, the role queries
    // between the step change and the submit used to outlast the 600 ms window, and the guard rightly let it through.
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(Date.now() - STEP_SETTLE_MS); // frozen one window in the past: back on the real clock, the window IS over
    // first click swaps Next for the submit-typed Create at the same spot; the second click of a double click hits it
    fireEvent.click(screen.getByRole('button', { name: 'services:wizard.next' }));
    const createBtn = screen.getByRole('button', { name: 'services:wizard.createService' });
    expect(createBtn).toBeDisabled();
    fireEvent.click(createBtn); fireEvent.submit(createBtn.closest('form')!);
    expect(onStep(3)).toBe(true);
    act(() => { vi.advanceTimersByTime(STEP_SETTLE_MS); }); // the button's own timer: the window is over — explicitly, not by waiting
    vi.useRealTimers();
    await act(async () => {}); // a submit the guard had let through would have reached the API by now
    expect(api.createService).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'services:wizard.createService' })).toBeEnabled();
    await create();
    await waitFor(() => expect(api.createService).toHaveBeenCalledTimes(1));
  });
});

describe('wizard walk-through — payload equality with the legacy page', () => {
  it('simple service (managed backend claimed from /backends/new) with an apex TLS route', async () => {
    sessionStorage.setItem('pendingBackendId', BE.id);
    renderPage();
    expect(onStep(1)).toBe(true);
    await userEvent.type(nameInput(), 'alpha');
    setNumber(screen.getByPlaceholderText('Port'), '3000');
    await next();
    await pickDomain();
    await next();
    expect(onStep(3)).toBe(true);
    await create();

    await waitFor(() => expect(api.createRoute).toHaveBeenCalledTimes(1));
    const form = legacy({ name: 'alpha', domainId: DOM.id, backends: [{ backendId: BE.id, host: '', port: 3000, protocol: 'http', weight: 1, ephemeral: false }] });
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
    const rows = container.querySelectorAll('.grid.grid-cols-\\[1fr_5rem_6\\.25rem_3\\.75rem_2\\.5rem\\]');
    expect(rows).toHaveLength(3);
    const r0 = within(rows[0] as HTMLElement), r1 = within(rows[1] as HTMLElement);
    setNumber(r0.getByPlaceholderText('Port'), '8080');
    await userEvent.selectOptions(r0.getByDisplayValue('http'), 'h2c');
    setNumber(r0.getByTitle('services:backends.weight'), '3');
    await typeHost(rows[1].querySelector('button')!, '10.0.0.7');
    setNumber(r1.getByPlaceholderText('Port'), '8080');
    await next();
    await pickDomain();
    const sub = screen.getByPlaceholderText('@ for root, or api, www, etc.');
    await userEvent.clear(sub); await userEvent.type(sub, 'api');
    await userEvent.type(screen.getByPlaceholderText('/api, /v1, etc.'), '/v1');
    await next();
    await userEvent.click(screen.getByLabelText('services:routes.stripPrefix'));
    await userEvent.click(screen.getByLabelText(/services:wizardOptions.enableTls/));
    await create();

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
    expect(api.createRoute).toHaveBeenCalledWith(legacyCreateRoute(form, DOMAINS, 'svc-1', BACKENDS));
  });

  it('Quick IP one-off, https + skip TLS verify, GET monitoring, no domain → step 2 is free, no route', async () => {
    const { container } = renderPage();
    await userEvent.type(nameInput(), 'idrac');
    await typeHost(container.querySelector('.grid.grid-cols-\\[1fr_6\\.25rem_7\\.5rem\\] button')!, '10.0.0.9');
    setNumber(screen.getByPlaceholderText('Port'), '443');
    await userEvent.selectOptions(screen.getByDisplayValue('http'), 'https');
    await userEvent.click(screen.getByRole('checkbox', { name: /services:general.skipTlsVerify/ }));
    await next();
    await next(); // no domain picked → nothing to validate
    await userEvent.selectOptions(screen.getByDisplayValue('services:monitoring.methodTcp'), 'GET');
    await userEvent.type(screen.getByPlaceholderText('services:monitoring.endpointPlaceholder'), '/status');
    await create();

    await waitFor(() => expect(api.createService).toHaveBeenCalledTimes(1));
    const form = legacy({
      name: 'idrac', insecureSkipVerify: true, healthCheckMethod: 'GET', healthEndpoint: '/status',
      backends: [{ backendId: null, host: '10.0.0.9', port: 443, protocol: 'https', weight: 1, ephemeral: true }],
    });
    expect(api.createService).toHaveBeenCalledWith(legacyCreateService(form));
    expect(api.createRoute).not.toHaveBeenCalled();
  });

  it('toggling the load balancer off keeps every backend row (display-only flag)', async () => {
    sessionStorage.setItem('pendingBackendId', BE.id);
    const { container } = renderPage();
    await userEvent.type(nameInput(), 'keep');
    const lb = screen.getByLabelText('services:wizardInfo.enableLoadBalancer');
    await userEvent.click(lb);
    await userEvent.click(screen.getByRole('button', { name: 'services:backends.addBackend' }));
    const rows = container.querySelectorAll('.grid.grid-cols-\\[1fr_5rem_6\\.25rem_3\\.75rem_2\\.5rem\\]');
    await typeHost(rows[1].querySelector('button')!, '10.0.0.7');
    await userEvent.click(lb);
    await next(); await next(); await create();

    await waitFor(() => expect(api.createService).toHaveBeenCalledTimes(1));
    const sent = api.createService.mock.calls[0][0];
    expect(sent.loadBalancer).toBe(false);
    expect(sent.backends).toEqual([
      { backendId: BE.id, port: 80, protocol: 'http', weight: 1 },
      { host: '10.0.0.7', port: 80, protocol: 'http', weight: 1, ephemeral: true },
    ]);
  });
});

describe('wizard navigation and validation', () => {
  it('the form card does not clip overflow: the backend picker dropdown (24rem) must spill past the short steps', () => {
    const { container } = renderPage();
    const form = container.querySelector('form');
    expect(form).not.toBeNull();
    expect(form!.className).not.toMatch(/overflow-hidden/);
    // No other ancestor of the step content clips either.
    let el: HTMLElement | null = form!.querySelector('section');
    while (el) { expect(el.className).not.toMatch(/overflow-(hidden|auto|clip)/); el = el.parentElement; }
  });

  it('step 1 blocks Next without a name, then without a usable backend', async () => {
    renderPage();
    await next();
    expect(onStep(1)).toBe(true);
    await userEvent.type(nameInput(), 'x');
    await next();
    expect(onStep(1)).toBe(true);
    expect(api.createService).not.toHaveBeenCalled();
  });

  it('step 2 validates the route only when a domain is chosen', async () => {
    sessionStorage.setItem('pendingBackendId', BE.id);
    renderPage();
    await userEvent.type(nameInput(), 'x');
    await next();
    await pickDomain();
    const sub = screen.getByPlaceholderText('@ for root, or api, www, etc.');
    await userEvent.clear(sub); await userEvent.type(sub, 'bad label!');
    await next();
    expect(onStep(2)).toBe(true);
    await userEvent.clear(sub); await userEvent.type(sub, 'api');
    await next();
    expect(onStep(3)).toBe(true);
  });

  it('Previous keeps what was typed, and completed steps are reachable from the stepper', async () => {
    sessionStorage.setItem('pendingBackendId', BE.id);
    renderPage();
    await userEvent.type(nameInput(), 'remember-me');
    await next();
    await previous();
    expect(nameInput().value).toBe('remember-me');
    await next(); await next();
    await userEvent.click(screen.getByRole('button', { name: 'services:wizard.stepService' })); // completed step shows a check, not "1"
    expect(nameInput().value).toBe('remember-me');
  });
});

describe('draft and return flows', () => {
  it('coming back from /domains/new lands on step 2 with the pending domain selected', async () => {
    sessionStorage.setItem('pendingDomainId', DOM.id);
    renderPage();
    expect(onStep(2)).toBe(true);
    await waitFor(() => expect((screen.getAllByRole('combobox')[0] as HTMLSelectElement).value).toBe(DOM.id));
    expect(sessionStorage.getItem('pendingDomainId')).toBeNull();
  });

  it('resuming a draft restores the values AND the step', async () => {
    sessionStorage.setItem('pendingBackendId', BE.id);
    const first = renderPage();
    await userEvent.type(nameInput(), 'draft-me');
    await next();
    await waitFor(() => expect(sessionStorage.getItem('serviceNew.step')).toBe('1'));
    first.unmount();

    renderPage();
    expect(screen.getByText('services:newPage.draftBanner')).toBeInTheDocument();
    expect(onStep(1)).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'services:newPage.resumeDraft' }));
    expect(onStep(2)).toBe(true);
    await previous();
    expect(nameInput().value).toBe('draft-me');
  });

  it('resumes silently at the saved step when a pending backend is being claimed', async () => {
    const first = renderPage();
    await userEvent.type(nameInput(), 'silent');
    first.unmount();
    sessionStorage.setItem('pendingBackendId', BE.id);
    renderPage();
    expect(screen.queryByText('services:newPage.draftBanner')).toBeNull();
    expect(nameInput().value).toBe('silent');
  });

  it('clears the draft and the step on successful submit', async () => {
    sessionStorage.setItem('pendingBackendId', BE.id);
    renderPage();
    await userEvent.type(nameInput(), 'done');
    await next(); await next(); await create();
    await waitFor(() => expect(api.createService).toHaveBeenCalled());
    await waitFor(() => expect(sessionStorage.getItem('serviceNew.draft')).toBeNull());
    expect(sessionStorage.getItem('serviceNew.step')).toBeNull();
  });
});
