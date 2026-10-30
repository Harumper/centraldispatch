// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot IA-0b — the inventory's owner filter also offers the Dispatchers and the standby hosts: the server filters the
 * machine identities (its route unchanged: CD / CONSUMER / AGENT), the page narrows to the chosen kind.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const st = vi.hoisted(() => ({ calls: [] as Array<Record<string, unknown>> }));
const row = (id: string, kind: string) => ({ id, nameKey: id, names: [`${id}.example.net`], challenge: 'DNS01', custody: 'CENTRAL', directory: 'x', state: 'VALID', daysLeft: 60, notAfter: '2027-01-01T00:00:00Z', staging: false, owner: { kind, consumerId: kind === 'CD' ? null : 'k', name: kind === 'CD' ? null : `${id}-owner` }, cran: { kind: 'MASTER', wish: null, active: null, handover: false, domain: null } });
const ROWS = [row('cd', 'CD'), row('disp', 'DISPATCHER'), row('standby', 'STANDBY'), row('client', 'CONSUMER'), row('agent', 'AGENT')];
vi.mock('../../services/certManagerApi', async (orig) => ({ ...(await orig<object>()), certManagerApi: {
  getStatus: async () => ({ alive: true, state: null }),
  inventory: async (f: Record<string, unknown>) => { st.calls.push(f); return f.owner === 'CONSUMER' ? ROWS.filter((r) => !['CD'].includes(r.owner.kind)) : ROWS; },
} }));
vi.mock('./useCertRedundancy', () => ({ useCertRedundancy: () => ({ byId: new Map(), nameKeys: new Set() }) }));
vi.mock('./useIdentitiesTab', () => ({ useIdentitiesTab: () => false }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
const { default: CertInventory } = await import('./CertInventory');

const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><CertInventory /></MemoryRouter></QueryClientProvider>);
const shown = () => screen.getAllByTestId('cert-inventory-row').map((r) => r.textContent ?? '').map((t) => t.split('.example.net')[0]);

beforeEach(() => { st.calls = []; });

describe('lot IA-0b — inventory owner filter', () => {
  it('offers CD / machine identities / agents / Dispatchers / standby hosts', async () => {
    renderIt();
    const select = await screen.findByLabelText('filters.owner') as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(['', 'CD', 'CONSUMER', 'AGENT', 'DISPATCHER', 'STANDBY']);
  });

  it.each([['DISPATCHER', ['disp']], ['STANDBY', ['standby']]])('%s: the server filters the machine identities, the page narrows to that kind', async (kind, expected) => {
    renderIt();
    await waitFor(() => expect(shown()).toHaveLength(5));
    fireEvent.change(screen.getByLabelText('filters.owner'), { target: { value: kind } });
    await waitFor(() => expect(shown()).toEqual(expected));
    expect(st.calls[st.calls.length - 1]).toMatchObject({ owner: 'CONSUMER' }); // the route's own values only
    expect((screen.getByLabelText('filters.owner') as HTMLSelectElement).value).toBe(kind);
  });

  it('back to a server owner (agents) → no client narrowing left', async () => {
    renderIt();
    fireEvent.change(await screen.findByLabelText('filters.owner'), { target: { value: 'STANDBY' } });
    await waitFor(() => expect(shown()).toEqual(['standby']));
    fireEvent.change(screen.getByLabelText('filters.owner'), { target: { value: 'CONSUMER' } });
    await waitFor(() => expect(shown()).toHaveLength(4));
  });
});
