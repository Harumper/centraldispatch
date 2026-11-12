// SPDX-License-Identifier: AGPL-3.0-or-later
/** The certificate engine in trouble, surfaced where an operator looks (dashboard, TLS page): a recorded failure or a
 *  silent engine shows; all well, or no settings:read, shows nothing; Recreate for settings:write only. */
import '../../i18n';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '../../stores/authStore';

const api = vi.hoisted(() => ({
  status: { alive: true, state: { beatAt: '', driftReason: null as string | null } as Record<string, unknown> | null },
  getStatus: vi.fn(),
  recreate: vi.fn(async () => ({})),
}));
vi.mock('../../services/api', () => ({ certManagerApi: { getStatus: api.getStatus, recreate: api.recreate } }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
const { default: CertEngineAlert } = await import('./CertEngineAlert');

const as = (permissions: string[]) => useAuthStore.setState({ user: { id: 'u', role: 'ADMIN', permissions } as never });
const renderIt = () => render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CertEngineAlert /></QueryClientProvider></MemoryRouter>);

beforeEach(() => {
  api.status = { alive: true, state: { beatAt: '', driftReason: null } };
  api.getStatus.mockReset().mockImplementation(async () => structuredClone(api.status));
  api.recreate.mockClear();
});

describe('CertEngineAlert', () => {
  it('a recorded failure: shown with its reason, Recreate (settings:write) retries, the engine settings linked', async () => {
    as(['settings:read', 'settings:write']);
    api.status.state!.driftReason = 'cd-certs not brought in line with the API: Conflict';
    renderIt();
    expect(await screen.findByTestId('cert-engine-alert-detail')).toHaveTextContent(/Conflict/);
    expect(screen.getByTestId('cert-engine-alert')).toHaveTextContent('Certificate engine (cd-certs) not in line with the API');
    expect(screen.getByRole('link', { name: /Engine settings/ })).toHaveAttribute('href', '/settings/certificates/engine');
    await userEvent.click(screen.getByRole('button', { name: 'Recreate' }));
    expect(api.recreate).toHaveBeenCalled();
  });
  it('a silent engine (no recent heartbeat) is shown too; read-only: no Recreate', async () => {
    as(['settings:read']);
    api.status.alive = false;
    renderIt();
    expect(await screen.findByTestId('cert-engine-alert')).toHaveTextContent('Certificate engine (cd-certs) not responding');
    expect(screen.queryByRole('button', { name: 'Recreate' })).toBeNull();
  });
  it('all well, or never started yet (no state): nothing', async () => {
    as(['settings:read']);
    const { unmount } = renderIt();
    await waitFor(() => expect(api.getStatus).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20)); // the answer rendered (a failure would show by now — first test)
    expect(screen.queryByTestId('cert-engine-alert')).toBeNull();
    unmount();
    api.status = { alive: false, state: null };
    renderIt();
    await waitFor(() => expect(api.getStatus).toHaveBeenCalledTimes(2));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('cert-engine-alert')).toBeNull();
  });
  it('no settings:read: the status is never asked (the route would refuse it)', async () => {
    as([]);
    renderIt();
    await new Promise((r) => setTimeout(r, 50));
    expect(api.getStatus).not.toHaveBeenCalled();
  });
});
