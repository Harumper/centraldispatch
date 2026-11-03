// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lots 5, IA-2a — Q1 of the Termination block, as cards (Master · Dispatcher · Backend passthrough), CONTROLLED (the TLS
 * home's draft saves it). Every unavailable choice is greyed WITH its reason, computed on the client: no Dispatcher behind
 * a Master; no certificate in the DRAFT; a WAF on the Dispatcher, its domains NAMED with a link (B1); CENTRAL refused for
 * an HTTP-01 draft (A3); the broker said off when client delegation is (A5); passthrough to come. Non-admin: read only.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useState } from 'react';
import TerminationSection, { type TerminationValue } from './TerminationSection';
import { useAuthStore } from '../../stores/authStore';
import type { Domain } from '../../types/models';

const HOST = (over: Record<string, unknown> = {}) => ({ routeId: 'r1', host: 'app.lab.example.fr', tlsPassthrough: false, blockers: [] as string[], ...over });
const api = vi.hoisted(() => ({ instances: [] as Array<Record<string, unknown>>, domains: [] as Array<Record<string, unknown>>, change: vi.fn(), delegation: true, pt: null as unknown }));
vi.mock('../../services/api', () => ({ traefikApi: { getInstances: async () => ({ data: api.instances }) }, domainApi: { getDomains: async () => ({ data: api.domains }), getPassthrough: async () => api.pt } }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, agent: false, masterHa: false, delegation: api.delegation }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, string>) => (o?.domains ? `${k}:${o.domains}` : k) }) }));

const domain = { id: 'd1', name: 'lab.example.fr', traefikId: 'lab', certificateType: 'LETSENCRYPT', tlsTermination: 'MASTER', dispatcherCustody: 'ISOLATED' } as unknown as Domain;
const EDGE = { id: 'lab', name: 'lab', role: 'DISPATCHER', parentId: 'm', wafEnabled: false };
function Host({ draft = { certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD' } }: { draft?: { certificateType: string; certMode: string } }) {
  const [v, setV] = useState({ termination: 'MASTER', backend: false } as TerminationValue);
  return <TerminationSection domain={domain} value={v} draft={draft} onChange={(n) => { api.change(n); setV(n); }} />;
}
const renderIt = (draft?: { certificateType: string; certMode: string }) => render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Host draft={draft} /></QueryClientProvider></MemoryRouter>);
const radio = (name: string) => screen.getByRole('radio', { name });

/** The Dispatcher card, once the instances are read (it is disabled while they load — a click would be lost). */
const enabledDispatcher = async () => { const r = await screen.findByRole('radio', { name: 'domains:termination.DISPATCHER' }); await waitFor(() => expect(r).toBeEnabled()); return r; };

describe('TerminationSection — Q1 cards', () => {
  beforeEach(() => { api.change.mockClear(); api.delegation = true; api.domains = []; api.instances = [EDGE]; api.pt = { enabled: false, partial: false, hosts: [HOST()] }; useAuthStore.setState({ user: { role: 'ADMIN' } as never }); });

  it('three cards: Master (picked), Dispatcher, Backend (lot 1 of the agent\'s removal: the passthrough, agent-free)', async () => {
    renderIt();
    expect(await screen.findByRole('radiogroup', { name: 'domains:termination.label' })).toBeInTheDocument();
    expect(await screen.findByRole('radio', { name: 'domains:termination.DISPATCHER' })).toBeEnabled(); // once the instances are read
    expect(radio('domains:termination.MASTER')).toBeChecked();
    expect(screen.getAllByRole('radio').map((r) => (r as HTMLInputElement).value)).toEqual(['MASTER', 'DISPATCHER', 'BACKEND']);
    await waitFor(() => expect(radio('domains:termination.BACKEND')).toBeEnabled());
  });

  it('Backend picked → the draft carries it (the edge kept: never a termination value); the note says the stream is never decrypted', async () => {
    renderIt();
    await waitFor(() => expect(radio('domains:termination.BACKEND')).toBeEnabled());
    await userEvent.click(radio('domains:termination.BACKEND'));
    expect(api.change).toHaveBeenLastCalledWith({ termination: 'MASTER', backend: true });
    expect(screen.getByTestId('termination-backend-note')).toHaveTextContent('domains:termination.backendNote');
    await userEvent.click(radio('domains:termination.MASTER'));
    expect(api.change).toHaveBeenLastCalledWith({ termination: 'MASTER', backend: false });
  });

  it('Backend greyed WITH the blocked hosts named (their blockers); no HTTP host → said', async () => {
    api.pt = { enabled: false, partial: false, hosts: [HOST(), HOST({ routeId: 'r2', host: 'api.lab.example.fr', blockers: ['NO_HTTPS_JUNCTION'] })] };
    const { unmount } = renderIt();
    expect(await screen.findByTestId('termination-card-backend-reason')).toHaveTextContent('domains:termination.backendWhy.hosts');
    expect(radio('domains:termination.BACKEND')).toBeDisabled();
    unmount();
    api.pt = { enabled: false, partial: false, hosts: [] };
    renderIt();
    expect(await screen.findByTestId('termination-card-backend-reason')).toHaveTextContent('domains:termination.backendWhy.noHost');
  });

  it('Dispatcher picked → the custody SAID, deduced from the draft\'s mode (lot R4: never chosen); the draft handed back; no own save button', async () => {
    renderIt();
    await userEvent.click(await enabledDispatcher());
    expect(api.change).toHaveBeenLastCalledWith({ termination: 'DISPATCHER', backend: false });
    expect(screen.queryByTestId('termination-custody')).toBeNull(); // no custody cards any more
    expect(screen.getByTestId('termination-custody-deduced')).toHaveAttribute('data-custody', 'CENTRAL');
    expect(screen.getByTestId('termination-custody-deduced')).toHaveTextContent('domains:termination.custodyDeduced.CENTRAL');
    expect(screen.getByTestId('termination-handover-hint')).toHaveTextContent('domains:termination.handoverToDispatcher');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('not behind a Master → Dispatcher greyed with its reason', async () => {
    api.instances = [{ id: 'lab', name: 'master', role: 'MASTER', parentId: null, wafEnabled: false }];
    renderIt();
    expect(await screen.findByTestId('termination-card-dispatcher-reason')).toHaveTextContent('domains:termination.why.noDispatcher'); // only once read
    expect(radio('domains:termination.DISPATCHER_ANY')).toBeDisabled();
  });

  it('A4 — judged on the DRAFT: no certificate in the draft → Dispatcher greyed', async () => {
    renderIt({ certificateType: 'NONE', certMode: 'DNS_WILDCARD' });
    await screen.findByRole('radio', { name: 'domains:termination.DISPATCHER' });
    expect(screen.getByTestId('termination-card-dispatcher-reason')).toHaveTextContent('domains:termination.why.noCert');
  });

  it('B1 — a WAF on the Dispatcher: the WAF domains NAMED (computed from the domain list) and a link to its WAF page', async () => {
    api.domains = [{ id: 'd2', name: 'shop.example.fr', traefikId: 'lab', wafEnabled: true }, { id: 'd3', name: 'blog.example.fr', traefikId: 'lab', wafEnabled: true }, { id: 'd4', name: 'x.other', traefikId: 'other', wafEnabled: true }];
    renderIt();
    await screen.findByRole('radio', { name: 'domains:termination.DISPATCHER' });
    await waitFor(() => expect(screen.getByTestId('termination-card-dispatcher-reason')).toHaveTextContent('domains:termination.why.waf:shop.example.fr, blog.example.fr'));
    const reason = screen.getByTestId('termination-card-dispatcher-reason');
    expect(within(reason).getByTestId('termination-waf-link')).toHaveAttribute('href', '/waf/lab?tab=domains');
    expect(radio('domains:termination.DISPATCHER')).toBeDisabled();
  });

  it('lot R4 — an HTTP-01 draft → the custody said ISOLATED (the Dispatcher\'s own HTTP-01); no broker mention, no custody radio', async () => {
    api.delegation = false;
    renderIt({ certificateType: 'LETSENCRYPT', certMode: 'HTTP_PER_HOST' });
    await userEvent.click(await enabledDispatcher());
    expect(screen.getByTestId('termination-custody-deduced')).toHaveAttribute('data-custody', 'ISOLATED');
    expect(screen.queryAllByRole('radio').map((r) => (r as HTMLInputElement).value)).toEqual(['MASTER', 'DISPATCHER', 'BACKEND']);
  });

  it('lot C3 (decision 1): a non-admin sees the choices read-only with the reason, and no save', async () => {
    useAuthStore.setState({ user: { role: 'OPERATOR' } as never });
    renderIt();
    expect(await screen.findByRole('radio', { name: 'domains:termination.DISPATCHER' })).toBeDisabled();
    expect(radio('domains:termination.MASTER')).toBeDisabled();
    expect(screen.getByTestId('termination-admin-only')).toHaveTextContent('domains:termination.adminOnly');
    expect(screen.queryByRole('button')).toBeNull();
  });
});
