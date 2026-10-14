// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificates top refonte lot 2 — « Run the sweep now » in Settings → Certificates → Surveillance: it calls the
 * existing POST /cert-manager/check, shows « in progress » while it runs, its count after; the last sweep's
 * finish time is shown; an account that may not write sees the time, not the button.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import CertSweepNow from './CertSweepNow';

const api = vi.hoisted(() => ({ check: vi.fn() }));
vi.mock('../../services/api', () => ({ certManagerApi: api }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }), initReactI18next: { type: '3rdParty', init: () => {} } }));
const perms = vi.hoisted(() => ({ write: true }));
vi.mock('../../stores/authStore', () => ({ useAuthStore: (sel: (s: unknown) => unknown) => sel({ hasPermission: () => perms.write }) }));

const renderIt = (lastRunAt: string | null) => render(<QueryClientProvider client={new QueryClient()}><CertSweepNow lastRunAt={lastRunAt} /></QueryClientProvider>);

describe('CertSweepNow', () => {
  beforeEach(() => { api.check.mockReset(); perms.write = true; });

  it('calls the existing check route, « in progress » while it runs, then its count', async () => {
    let release: (v: unknown) => void = () => {};
    api.check.mockImplementation(() => new Promise((r) => { release = r; }));
    renderIt(null);
    await userEvent.click(screen.getByTestId('cert-sweep-run'));
    expect(api.check).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('cert-sweep-run')).toBeDisabled();
    expect(screen.getByTestId('cert-sweep-run')).toHaveTextContent('maintenance.certs.sweep.running');
    release({ checked: 3, statuses: { OK: 2, EXPIRING: 1 }, notified: 0 });
    expect(await screen.findByTestId('cert-sweep-result')).toHaveTextContent('"count":3');
    expect(screen.getByTestId('cert-sweep-run')).toBeEnabled();
  });

  it('the last sweep: its date and how long ago; never → said so', () => {
    const a = renderIt('2026-10-14T05:00:00Z');
    expect(screen.getByTestId('cert-sweep-last')).toHaveTextContent('maintenance.certs.sweep.last');
    expect(screen.getByTestId('cert-sweep-last').textContent).toMatch(/"ago":"[^"]+"/);
    a.unmount();
    renderIt(null);
    expect(screen.getByTestId('cert-sweep-last')).toHaveTextContent('maintenance.certs.sweep.never');
  });

  it('an account that may not write: the time, no button', () => {
    perms.write = false;
    renderIt('2026-10-14T05:00:00Z');
    expect(screen.queryByTestId('cert-sweep-run')).toBeNull();
    expect(screen.getByTestId('cert-sweep-last')).toBeInTheDocument();
  });
});
