// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot passthrough P4 (option (ii)) — « On the backend (passthrough) », per host: shown only once an agent is attached to
 * the domain; HTTP hosts only, each describing itself — its switch on iff the matrix lets it, else greyed with its reasons
 * BY NAME (turning one off always allowed); a switch saves at once (PUT), outside the save bar; a host in passthrough says
 * what is moot for it (error pages, HTTP health, www/apex for the apex or www) with links — forceHttps is never among them.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { PassthroughState } from './agentApi';

const st = vi.hoisted(() => ({
  coverage: {} as Record<string, unknown[]>, states: {} as Record<string, PassthroughState>,
  set: vi.fn(async (id: string, enabled: boolean) => ({ id, tlsPassthrough: enabled })),
}));
vi.mock('./agentApi', async (orig) => ({ ...(await orig<typeof import('./agentApi')>()), agentApi: {
  coverage: async () => st.coverage, passthrough: async (id: string) => st.states[id],
  setPassthrough: async (id: string, enabled: boolean) => { const out = await st.set(id, enabled); st.states[id] = { ...st.states[id], tlsPassthrough: enabled }; return out; },
} }));
vi.mock('react-i18next', () => ({ initReactI18next: { type: '3rdParty', init: () => {} }, useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
const { default: HostPassthrough } = await import('./HostPassthrough');

const route = (id: string, subdomain: string, over: object = {}) => ({ id, type: 'HTTP', subdomain, pathPrefix: null, serviceId: `svc-${id}`, enabled: true, ...over });
const ROUTES = [route('r-apex', '@'), route('r-nas', 'nas'), route('r-api', 'api', { pathPrefix: '/v1' }), route('r-tcp', 'db', { type: 'TCP' })];
const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>
  <HostPassthrough domainId="d1" domainName="example.net" routes={ROUTES} />
</MemoryRouter></QueryClientProvider>);
const row = async (host: string) => (await screen.findAllByTestId('passthrough-host')).find((r) => r.getAttribute('data-host') === host)!;

beforeEach(() => {
  st.set.mockClear();
  st.coverage = { d1: [{ deploymentId: 'dep1', names: ['example.net'], agent: { id: 'a1', name: 'agent:web', health: 'healthy' }, backend: { id: 'b1', name: 'web' } }] };
  st.states = { 'r-apex': { tlsPassthrough: false, blockers: [] }, 'r-nas': { tlsPassthrough: false, blockers: ['NO_HTTPS_JUNCTION'] }, 'r-api': { tlsPassthrough: false, blockers: ['PATH_PREFIX'] } };
});

describe('lot passthrough P4 — per host', () => {
  it('no agent attached to the domain: nothing (the base prerequisite)', async () => {
    st.coverage = {};
    const { container } = renderIt();
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('the HTTP hosts, each describing itself: eligible → its switch on; blocked → greyed WITH its reasons by name; TCP not listed', async () => {
    renderIt();
    expect((await screen.findAllByTestId('passthrough-host')).map((r) => r.getAttribute('data-host'))).toEqual(['example.net', 'nas.example.net', 'api.example.net/v1']);
    await waitFor(() => expect(within(screen.getAllByTestId('passthrough-host')[0]).getByRole('switch')).toBeEnabled());
    const nas = await row('nas.example.net');
    expect(within(nas).getByRole('switch')).toBeDisabled();
    expect(within(nas).getByTestId('passthrough-reasons')).toHaveTextContent('passthrough.blocker.NO_HTTPS_JUNCTION');
    expect(within(await row('api.example.net/v1')).getByTestId('passthrough-reasons').querySelector('[data-blocker]')).toHaveAttribute('data-blocker', 'PATH_PREFIX');
  });

  it('a switch saves AT ONCE (PUT), then the host says what is moot for it — error pages, HTTP health, www/apex for the apex — never forceHttps', async () => {
    renderIt();
    const apex = await row('example.net');
    await waitFor(() => expect(within(apex).getByRole('switch')).toBeEnabled());
    await userEvent.click(within(apex).getByRole('switch'));
    expect(st.set).toHaveBeenCalledWith('r-apex', true);
    const moot = await within(await row('example.net')).findByTestId('passthrough-moot');
    expect(within(moot).getByTestId('passthrough-moot-errors')).toHaveAttribute('href', '/services/svc-r-apex?tab=routes');
    expect(within(moot).getByTestId('passthrough-moot-health')).toHaveAttribute('href', '/services/svc-r-apex?tab=general');
    expect(within(moot).getByTestId('passthrough-moot-www')).toHaveAttribute('href', '/certificates/domain/d1?tab=protections');
    expect(moot.textContent).not.toMatch(/forceHttps|redirect/i); // :80 stays CD's: forceHttps is not moot
  });

  it('a host on whose state drifted (now blocked): turning it OFF stays allowed; no www/apex mention for a sub-host', async () => {
    st.states['r-nas'] = { tlsPassthrough: true, blockers: ['WAF'] };
    renderIt();
    const nas = await row('nas.example.net');
    await waitFor(() => expect(within(nas).getByRole('switch')).toBeChecked());
    expect(within(nas).getByRole('switch')).toBeEnabled();
    expect(within(nas).queryByTestId('passthrough-moot-www')).toBeNull();
    await userEvent.click(within(nas).getByRole('switch'));
    expect(st.set).toHaveBeenCalledWith('r-nas', false);
  });
});
