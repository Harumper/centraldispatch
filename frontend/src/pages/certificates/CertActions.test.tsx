// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-2a — the inventory's action: the re-check runs the probe sweep and shows its count; absent for an
 * account that may not write. Trim / certificates top refonte lot 1: no issuing action is offered any more.
 */
import '../../i18n';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '../../stores/authStore';
import CertActions from './CertActions';

const api = vi.hoisted(() => ({ check: vi.fn() }));
vi.mock('../../services/api', () => ({ certManagerApi: api }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CertActions /></QueryClientProvider>);
const as = (permissions: string[]) => useAuthStore.setState({ user: { id: 'u', email: 'a@b.c', role: 'OPERATOR', permissions } } as never);

describe('CertActions (lot UI-2a)', () => {
  beforeEach(() => { vi.clearAllMocks(); as(['settings:read', 'settings:write']); });

  it('trim + certificates top refonte lot 1: neither « Issue… » nor « Issue the missing ones » — only the re-check', () => {
    renderIt();
    expect(screen.queryByRole('button', { name: /^Issue/ })).toBeNull();
    expect(screen.queryByTestId('issue-form')).toBeNull();
    expect(screen.getByTestId('cert-recheck')).toBeInTheDocument();
  });

  it('the re-check runs (the API\'s sweep — the cert-manager is not needed) and shows its count', async () => {
    api.check.mockResolvedValue({ checked: 3, statuses: { OK: 2, EXPIRING: 1 }, notified: 0 });
    renderIt();
    await userEvent.click(screen.getByTestId('cert-recheck'));
    expect(await screen.findByTestId('check-result')).toHaveTextContent('3 domains checked, 2 OK');
  });

  it('an account that may not write jobs sees no action', () => {
    as(['settings:read']);
    const { container } = renderIt();
    expect(container).toBeEmptyDOMElement();
  });
});
