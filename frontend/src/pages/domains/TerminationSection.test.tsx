// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot 5: TLS termination — offered only behind a Master, refused behind a WAF, saves only its two update fields. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import TerminationSection from './TerminationSection';
import { useAuthStore } from '../../stores/authStore';
import type { Domain } from '../../types/models';

const api = vi.hoisted(() => ({ instances: [] as Array<Record<string, unknown>>, update: vi.fn(async () => ({ data: {} })) }));
vi.mock('../../services/api', () => ({
  traefikApi: { getInstances: async () => ({ data: api.instances }) },
  domainApi: { updateDomain: api.update },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const domain = { id: 'd1', name: 'lab.example.fr', traefikId: 'lab', certificateType: 'LETSENCRYPT', tlsTermination: 'MASTER', dispatcherCustody: 'ISOLATED' } as unknown as Domain;
const renderIt = () => render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TerminationSection domain={domain} /></QueryClientProvider></MemoryRouter>);

describe('TerminationSection', () => {
  beforeEach(() => { api.update.mockClear(); useAuthStore.setState({ user: { role: 'ADMIN' } as never }); });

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
  it('Dispatcher behind a Master: choose DISPATCHER + CENTRAL, the save sends ONLY those two fields', async () => {
    api.instances = [{ id: 'lab', name: 'lab', role: 'DISPATCHER', parentId: 'm', wafEnabled: false }];
    renderIt();
    await userEvent.selectOptions(await screen.findByLabelText('domains:termination.label'), 'DISPATCHER');
    await userEvent.selectOptions(screen.getByLabelText('domains:termination.custody'), 'CENTRAL');
    expect(screen.getByTestId('termination-handover-hint')).toHaveTextContent('domains:termination.handoverToDispatcher'); // automatic now: no « recreate » by hand
    await userEvent.click(screen.getByRole('button', { name: 'domains:termination.save' }));
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('d1', { tlsTermination: 'DISPATCHER', dispatcherCustody: 'CENTRAL' }));
  });
  it('lot C3 (decision 1): a non-admin sees the setting read-only with the reason, and no save', async () => {
    useAuthStore.setState({ user: { role: 'OPERATOR' } as never });
    api.instances = [{ id: 'lab', name: 'lab', role: 'DISPATCHER', parentId: 'm', wafEnabled: false }];
    renderIt();
    expect(await screen.findByLabelText('domains:termination.label')).toBeDisabled();
    expect(screen.getByTestId('termination-admin-only')).toHaveTextContent('domains:termination.adminOnly');
    expect(screen.queryByRole('button', { name: 'domains:termination.save' })).toBeNull();
  });
});
