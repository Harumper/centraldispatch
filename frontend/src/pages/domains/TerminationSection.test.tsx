// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 5: TLS termination — offered only behind a Master, refused behind a WAF. Lot IA-0b: CONTROLLED only (its standalone
 * mode with its own save was used nowhere) — it reports the draft, the TLS home's single form saves it.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useState } from 'react';
import TerminationSection, { type TerminationValue } from './TerminationSection';
import { useAuthStore } from '../../stores/authStore';
import type { Domain } from '../../types/models';

const api = vi.hoisted(() => ({ instances: [] as Array<Record<string, unknown>>, change: vi.fn() }));
vi.mock('../../services/api', () => ({ traefikApi: { getInstances: async () => ({ data: api.instances }) } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const domain = { id: 'd1', name: 'lab.example.fr', traefikId: 'lab', certificateType: 'LETSENCRYPT', tlsTermination: 'MASTER', dispatcherCustody: 'ISOLATED' } as unknown as Domain;
/** A controlled host, like TlsAxisA: it keeps the draft and hands it back. */
function Host() {
  const [v, setV] = useState({ termination: 'MASTER', custody: 'ISOLATED' } as TerminationValue);
  return <TerminationSection domain={domain} value={v} onChange={(n) => { api.change(n); setV(n); }} />;
}
const renderIt = () => render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Host /></QueryClientProvider></MemoryRouter>);

describe('TerminationSection', () => {
  beforeEach(() => { api.change.mockClear(); useAuthStore.setState({ user: { role: 'ADMIN' } as never }); });

  it('hidden for a domain the Master serves itself', async () => {
    api.instances = [{ id: 'lab', name: 'master', role: 'MASTER', parentId: null, wafEnabled: false }];
    renderIt();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('termination-section')).toBeNull();
  });
  it('behind a WAF: explained, no choice offered', async () => {
    api.instances = [{ id: 'lab', name: 'lab', role: 'DISPATCHER', parentId: 'm', wafEnabled: true }];
    renderIt();
    expect(await screen.findByTestId('termination-waf')).toBeInTheDocument();
    expect(screen.queryByLabelText('domains:termination.label')).toBeNull();
  });
  it('Dispatcher behind a Master: choose DISPATCHER + CENTRAL → the draft is handed back; no own save button', async () => {
    api.instances = [{ id: 'lab', name: 'lab', role: 'DISPATCHER', parentId: 'm', wafEnabled: false }];
    renderIt();
    await userEvent.selectOptions(await screen.findByLabelText('domains:termination.label'), 'DISPATCHER');
    await userEvent.selectOptions(screen.getByLabelText('domains:termination.custody'), 'CENTRAL');
    expect(screen.getByTestId('termination-handover-hint')).toHaveTextContent('domains:termination.handoverToDispatcher'); // automatic now: no « recreate » by hand
    expect(api.change).toHaveBeenLastCalledWith({ termination: 'DISPATCHER', custody: 'CENTRAL' });
    expect(screen.queryByRole('button')).toBeNull(); // the TLS home's single form saves
  });
  it('lot C3 (decision 1): a non-admin sees the setting read-only with the reason, and no save', async () => {
    useAuthStore.setState({ user: { role: 'OPERATOR' } as never });
    api.instances = [{ id: 'lab', name: 'lab', role: 'DISPATCHER', parentId: 'm', wafEnabled: false }];
    renderIt();
    expect(await screen.findByLabelText('domains:termination.label')).toBeDisabled();
    expect(screen.getByTestId('termination-admin-only')).toHaveTextContent('domains:termination.adminOnly');
    expect(screen.queryByRole('button')).toBeNull();
  });
});
