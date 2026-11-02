// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Lot UI-4c — the HA state view: off said; on with the edge's drift, the replicas, a standby, a rolling; the edge recreate an admin's, confirmed. */
import '../../i18n';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore';
import HaStatusSection from './HaStatusSection';
import type { HaStatus } from './haApi';

const api = vi.hoisted(() => ({ status: vi.fn(), edgeRecreate: vi.fn(), revokeStandby: vi.fn(async () => ({ ok: true })) }));
vi.mock('./haApi', async (orig) => ({ ...(await orig<object>()), haApi: api }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const on: HaStatus = {
  active: true, masterTlsSource: 'CD_FILES', masterReplicas: 2, edgeSubnet: 's', rolling: { master: 'traefik-master', startedAt: '', step: 'Draining r2 at the edge' },
  masters: [{ id: 'm1', name: 'master', containerName: 'traefik-master', edge: { name: 'traefik-master-edge', state: 'running', drift: 'image differs' },
    replicas: [{ name: 'traefik-master', server: 'r1', state: 'running', edge: ['UP'] }, { name: 'traefik-master-r2', server: 'r2', state: 'running', edge: ['MAINT'] }],
    standby: [{ id: 's1', name: 'standby-b', online: false, revoked: false, agentVersion: null, host: null, lastSeenAt: null, lastSyncAt: null, lastError: 'digest mismatch' }] }],
};
const renderIt = () => render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><HaStatusSection /></QueryClientProvider></MemoryRouter>);
const as = (role: string) => useAuthStore.setState({ user: { id: 'u', email: 'a@b.c', role } } as never);

describe('HaStatusSection (lot UI-4c)', () => {
  beforeEach(() => { vi.clearAllMocks(); as('ADMIN'); });

  it('off: said (enabled from the CLI); no edge, no recreate', async () => {
    api.status.mockResolvedValue({ ...on, active: false, masterReplicas: 1, rolling: null, masters: [{ ...on.masters[0], replicas: [on.masters[0].replicas[0]], standby: [] }] });
    renderIt();
    expect(await screen.findByTestId('ha-active')).toHaveTextContent('Off: a single Master holds the public ports');
    expect(screen.queryByTestId('ha-edge')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Recreate the edge…' })).toBeNull();
  });

  it('on: the edge\'s drift, the replicas as the edge sees them, the standby host, the rolling under way', async () => {
    api.status.mockResolvedValue(on);
    renderIt();
    expect(await screen.findByTestId('ha-edge-drift')).toHaveTextContent('Drift: image differs');
    expect(screen.getByTestId('ha-replicas')).toHaveTextContent('r2 · MAINT');
    expect(screen.getByTestId('ha-standby')).toHaveTextContent('standby-b — offline');
    expect(screen.getByTestId('ha-standby')).toHaveTextContent('digest mismatch');
    expect(screen.getByTestId('ha-rolling')).toHaveTextContent('Rolling recreate under way on traefik-master: Draining r2 at the edge');
  });

  it('the edge recreate: an admin\'s, only after a confirmation; any other role is told so', async () => {
    api.status.mockResolvedValue(on);
    api.edgeRecreate.mockResolvedValue(on);
    const first = renderIt();
    await userEvent.click(await screen.findByRole('button', { name: 'Recreate the edge…' }));
    expect(api.edgeRecreate).not.toHaveBeenCalled();
    expect(screen.getByTestId('confirm-edge-recreate')).toHaveTextContent('never automatic');
    await userEvent.click(screen.getByRole('button', { name: 'Recreate now' }));
    expect(api.edgeRecreate).toHaveBeenCalledWith('m1');
    first.unmount();
    as('OPERATOR');
    renderIt();
    expect(await screen.findByTestId('ha-admin-only')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Recreate the edge…' })).toBeNull();
  });

  it('settings socle — never a blank page: loading said, then an error said with a retry (403 / 404 / 500)', async () => {
    let fail!: (e: unknown) => void;
    api.status.mockReturnValueOnce(new Promise((_, rej) => { fail = rej; }));
    renderIt();
    expect(screen.getByRole('status')).toHaveTextContent('high-availability');
    fail({ response: { status: 403 } });
    expect(await screen.findByTestId('ha-error')).toBeInTheDocument();
    api.status.mockResolvedValue(on);
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('ha-badge')).toHaveTextContent('Active');
  });

  it('settings socle — inactive is an INTENTIONAL status: the three prerequisites ticked or not, the CLI command named', async () => {
    api.status.mockResolvedValue({ ...on, active: false, masterReplicas: 1, edgeSubnet: null, rolling: null, masters: [] });
    renderIt();
    expect(await screen.findByTestId('ha-badge')).toHaveTextContent('Inactive');
    expect(screen.getByTestId('ha-prereq-tls')).toHaveAttribute('data-ok', 'true');
    expect(screen.getByTestId('ha-prereq-replicas')).toHaveAttribute('data-ok', 'false');
    expect(screen.getByTestId('ha-prereq-subnet')).toHaveAttribute('data-ok', 'false');
    expect(screen.getByTestId('ha-status')).toHaveTextContent('masterHa enable');
  });

  it('settings socle — a standby host says its host, agent and last contact when known; tokens, no raw yellow', async () => {
    api.status.mockResolvedValue({ ...on, masters: [{ ...on.masters[0], standby: [{ ...on.masters[0].standby[0], host: '10.0.0.9', agentVersion: '1.4.0', lastSeenAt: '2026-10-21T08:00:00Z' }] }] });
    renderIt();
    expect(await screen.findByTestId('ha-standby-facts')).toHaveTextContent('10.0.0.9');
    expect(screen.getByTestId('ha-standby-facts')).toHaveTextContent('1.4.0');
    expect(screen.getByTestId('ha-status').innerHTML).not.toMatch(/text-yellow|bg-yellow|text-purple/);
  });

  it('lot R2 — an admin revokes a standby host HERE, after an inline confirmation; no more link to Machine identities', async () => {
    api.status.mockResolvedValue(on);
    renderIt();
    await userEvent.click(await screen.findByTestId('ha-standby-revoke'));
    expect(api.revokeStandby).not.toHaveBeenCalled(); // confirmed first
    await userEvent.click(within(screen.getByTestId('confirm-standby-revoke')).getByRole('button', { name: 'Revoke' }));
    expect(api.revokeStandby).toHaveBeenCalledWith(on.masters[0].standby[0].id);
    expect(screen.queryByTestId('ha-standby-identities')).toBeNull();
  });

  it('lot R2 — no revoke button for a non-admin, nor for a host already revoked', async () => {
    as('OPERATOR');
    api.status.mockResolvedValue(on);
    const { unmount } = renderIt();
    await screen.findByTestId('ha-standby');
    expect(screen.queryByTestId('ha-standby-revoke')).toBeNull();
    unmount();
    as('ADMIN');
    api.status.mockResolvedValue({ ...on, masters: [{ ...on.masters[0], standby: [{ ...on.masters[0].standby[0], revoked: true }] }] });
    renderIt();
    await screen.findByTestId('ha-standby');
    expect(screen.queryByTestId('ha-standby-revoke')).toBeNull();
  });
});
