// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation — the admin perimeter section. CLIENT (D5, unchanged): dispatchers only (never a Master),
 * save = sessions revoked, legacy Master flagged. VIEWER / OPERATOR: none checked = « Full access »,
 * said explicitly; checked = scoped.
 * Lot C5: the checkboxes come from one query (the instances) and their state from another (the grants);
 * every test waits until BOTH have settled before asserting or clicking — never for an element alone,
 * which appears with the first query (the flake: a checkbox found before its grant had arrived, or a
 * click overwritten by the grants landing after it).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import i18n from '../../i18n';

const api = vi.hoisted(() => ({ grants: vi.fn(), setGrants: vi.fn(), getInstances: vi.fn() }));
vi.mock('./delegationApi', () => ({ delegationApi: { grants: api.grants, setGrants: api.setGrants } }));
vi.mock('../../services/api', () => ({ traefikApi: { getInstances: api.getInstances } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
const { default: ScopeSection } = await import('./ScopeSection');

const INSTANCES = [
  { id: 'm1', name: 'master-prod', role: 'MASTER', containerName: 'traefik-master' },
  { id: 'd1', name: 'disp-a', role: 'DISPATCHER', containerName: 'traefik-disp-a', parentId: 'm1' },
  { id: 'd2', name: 'disp-b', role: 'DISPATCHER', containerName: 'traefik-disp-b', parentId: 'm1' },
];
/** Rendered, and resolved only once its queries (instances AND grants) have settled. */
const renderIt = async (role: 'CLIENT' | 'VIEWER' | 'OPERATOR' = 'CLIENT', userId = 'c1') => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><ScopeSection userId={userId} role={role} /></QueryClientProvider>);
  await waitFor(() => { expect(api.grants).toHaveBeenCalled(); expect(api.getInstances).toHaveBeenCalled(); expect(client.isFetching()).toBe(0); });
};
beforeEach(async () => { vi.clearAllMocks(); await i18n.changeLanguage('en'); api.getInstances.mockResolvedValue({ data: INSTANCES }); });

describe('ScopeSection — CLIENT (unchanged)', () => {
  it('offers the dispatchers only (a Master is never offered) with the current grants checked', async () => {
    api.grants.mockResolvedValue([{ traefikId: 'd1', name: 'disp-a', role: 'DISPATCHER', grantedAt: '' }]);
    await renderIt();
    expect(await screen.findByRole('checkbox', { name: /disp-a/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /disp-b/ })).not.toBeChecked();
    expect(screen.queryByRole('checkbox', { name: /master-prod/ })).toBeNull();
    expect(screen.getByText(/signs the client out/)).toBeInTheDocument();
  });
  it('saving a new set calls the API and says the client sessions were revoked', async () => {
    api.grants.mockResolvedValue([]);
    api.setGrants.mockResolvedValue({ grants: [], changed: true });
    await renderIt();
    await userEvent.click(await screen.findByRole('checkbox', { name: /disp-b/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save the assignment' }));
    expect(api.setGrants).toHaveBeenCalledWith('c1', ['d2']);
    expect(toast.success).toHaveBeenCalledWith("Assignment saved — the client's sessions were revoked.");
  });
  it('a Master granted before D5 is flagged and dropped on save; a refusal by the API is explained', async () => {
    api.grants.mockResolvedValue([{ traefikId: 'm1', name: 'master-prod', role: 'MASTER', grantedAt: '' }]);
    api.setGrants.mockRejectedValue({ response: { data: { code: 'CANNOT_GRANT_MASTER' } } });
    await renderIt();
    expect(await screen.findByRole('alert')).toHaveTextContent('master-prod is a Master');
    await userEvent.click(screen.getByRole('button', { name: 'Save the assignment' }));
    expect(api.setGrants).toHaveBeenCalledWith('c1', []);
    expect(toast.error).toHaveBeenCalledWith('A Master can never be granted to a client.');
  });
});

describe('ScopeSection — VIEWER / OPERATOR perimeter', () => {
  it('no container = « Full access », said explicitly; checking one turns it into a scoped perimeter', async () => {
    api.grants.mockResolvedValue([]);
    await renderIt('OPERATOR', 'o1');
    expect(await screen.findByText('Perimeter (containers)')).toBeInTheDocument();
    expect(screen.getByTestId('scope-state')).toHaveTextContent('Full access');
    expect(screen.getByText(/creates, edits, deletes and deploys only/)).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('checkbox', { name: /disp-a/ }));
    expect(screen.getByTestId('scope-state')).toHaveTextContent('Perimeter: 1 container');
    expect(screen.queryByRole('checkbox', { name: /master-prod/ })).toBeNull();
  });
  it('saving the perimeter calls the API and says the account was signed out; emptying it restores full access', async () => {
    api.grants.mockResolvedValue([{ traefikId: 'd1', name: 'disp-a', role: 'DISPATCHER', grantedAt: '' }]);
    api.setGrants.mockResolvedValue({ grants: [], changed: true });
    await renderIt('VIEWER', 'v1');
    expect(await screen.findByText(/sees only its perimeter: these containers/)).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('checkbox', { name: /disp-a/ }));
    expect(screen.getByTestId('scope-state')).toHaveTextContent('Full access');
    await userEvent.click(screen.getByRole('button', { name: 'Save the perimeter' }));
    expect(api.setGrants).toHaveBeenCalledWith('v1', []);
    expect(toast.success).toHaveBeenCalledWith("Perimeter saved — the account's sessions were revoked.");
  });
  it('lot G — a grid of one card per container (checked = primary border, container name under it), grouped under its Master, N / M; All / None write the same state (« none » = full access)', async () => {
    api.grants.mockResolvedValue([{ traefikId: 'd1', name: 'disp-a', role: 'DISPATCHER', grantedAt: '' }]);
    await renderIt('OPERATOR', 'o1');
    const a = await screen.findByRole('checkbox', { name: /disp-a/ });
    const card = a.closest('label')!;
    expect(card).toHaveClass('border-primary-500');
    expect(card.closest('ul')!.className).toContain('[grid-template-columns:repeat(auto-fill,minmax(14rem,1fr))]');
    expect(screen.getByRole('checkbox', { name: /disp-b/ }).closest('label')).not.toHaveClass('border-primary-500');
    expect(screen.getAllByTestId('scope-group')[0]).toHaveTextContent('master-prod');
    expect(screen.getByTestId('scope-counter')).toHaveTextContent('1 / 2 selected');
    await userEvent.click(screen.getByTestId('scope-all'));
    expect(screen.getByTestId('scope-counter')).toHaveTextContent('2 / 2 selected');
    expect(screen.getByTestId('scope-state')).toHaveTextContent('Perimeter: 2 containers');
    await userEvent.click(screen.getByTestId('scope-none'));
    expect(screen.getByTestId('scope-state')).toHaveTextContent('Full access');
    expect(screen.getByTestId('scope-none')).toHaveAttribute('title', '« None » = full access');
    api.setGrants.mockResolvedValue({ grants: [], changed: true });
    await userEvent.click(screen.getByRole('button', { name: 'Save the perimeter' }));
    expect(api.setGrants).toHaveBeenCalledWith('o1', []); // the same save, the same API
  });
  it('lot G — theme tokens only (no raw green / amber / purple)', async () => {
    api.grants.mockResolvedValue([]);
    await renderIt('VIEWER', 'v1');
    await screen.findByTestId('scope-state');
    expect(screen.getByTestId('scope-section').innerHTML).not.toMatch(/bg-green-500|bg-amber-500|text-purple-300/);
  });
});
