// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot 2 ACME: the per-domain OVH credential lives with the OVH_API DynHost; an existing link is shown and preserved. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DynHostOvhApiCredential from './DynHostOvhApiCredential';
import '../../i18n'; // real resources: the EN strings asserted below must resolve
import type { Domain } from '../../types';

const api = vi.hoisted(() => ({
  updateDomain: vi.fn(async () => ({ data: {} })),
  getCredentials: vi.fn(async () => ({ data: [{ id: 'c1', name: 'hub', endpoint: 'ovh-eu' }, { id: 'c2', name: 'frere', endpoint: 'ovh-ca' }] })),
}));
vi.mock('../../services/api', () => ({ domainApi: { updateDomain: api.updateDomain }, ovhApi: { getCredentials: api.getCredentials } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const renderIt = (domain: Partial<Domain>) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <DynHostOvhApiCredential domain={{ id: 'd1', name: 'delta.example.test', ...domain } as Domain} />
  </QueryClientProvider>
);

describe('DynHostOvhApiCredential', () => {
  beforeEach(() => api.updateDomain.mockClear());

  it('existing OVH_API link is preselected and shown; Save disabled until changed', async () => {
    renderIt({ dnsCredentialId: 'c2' });
    const select = await screen.findByLabelText(/Credential OVH API \(DynHost\)/) as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe('c2'));
    expect(await screen.findByText(/Linked: frere \(ovh-ca\)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(api.updateDomain).not.toHaveBeenCalled();
  });

  it('no link → required hint; choosing one saves dnsCredentialId on the domain', async () => {
    renderIt({ dnsCredentialId: null });
    expect(await screen.findByText(/Required before saving/)).toBeInTheDocument();
    const select = await screen.findByLabelText(/Credential OVH API/);
    await waitFor(() => expect((select as HTMLSelectElement).options.length).toBe(3));
    await userEvent.selectOptions(select, 'c1');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.updateDomain).toHaveBeenCalledWith('d1', { dnsCredentialId: 'c1' }));
  });
});
