// SPDX-License-Identifier: AGPL-3.0-or-later
/** T3 — the dashboard offer is wired to the real facts: admin, not done, NO domain; an existing install never sees it. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TourOffer from './TourOffer';
import { useTourStore } from './tourStore';

const api = vi.hoisted(() => ({ domains: [] as unknown[], getDomains: vi.fn(), markOnboardingDone: vi.fn(async () => ({ success: true })) }));
vi.mock('../services/api', () => ({ domainApi: { getDomains: api.getDomains }, usersApi: { markOnboardingDone: api.markOnboardingDone } }));
const auth = vi.hoisted(() => ({ user: { role: 'ADMIN', onboardingDone: false } as { role: string; onboardingDone?: boolean } | null, checkAuth: vi.fn(async () => {}) }));
vi.mock('../stores/authStore', () => ({ useAuthStore: () => auth }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const renderOffer = () => render(<QueryClientProvider client={new QueryClient()}><TourOffer /></QueryClientProvider>);
beforeEach(() => {
  vi.clearAllMocks(); api.domains = [];
  api.getDomains.mockImplementation(async () => ({ data: api.domains }));
  auth.user = { role: 'ADMIN', onboardingDone: false };
  useTourStore.setState({ active: false, acknowledged: [], skippedThisSession: false });
});

describe('TourOffer', () => {
  it('admin, not done, no domain → discreet prompt; "Take the tour" starts it', async () => {
    renderOffer();
    expect(await screen.findByTestId('tour-offer')).toBeInTheDocument();
    await userEvent.click(screen.getByText('tour:offer.start'));
    expect(useTourStore.getState().active).toBe(true);
  });
  it('an existing install (domains present) never sees it', async () => {
    api.domains = [{ id: 'd1' }];
    renderOffer();
    await waitFor(() => expect(api.getDomains).toHaveBeenCalled());
    expect(screen.queryByTestId('tour-offer')).not.toBeInTheDocument();
  });
  it('already done, not an admin, a tour running, or skipped this session → nothing (and no request for non-candidates)', async () => {
    for (const setup of [
      () => { auth.user = { role: 'ADMIN', onboardingDone: true }; },
      () => { auth.user = { role: 'OPERATOR', onboardingDone: false }; },
      () => { useTourStore.setState({ active: true }); },
      () => { useTourStore.setState({ skippedThisSession: true }); },
    ]) {
      setup();
      const { unmount } = renderOffer();
      await new Promise((r) => setTimeout(r, 20));
      expect(screen.queryByTestId('tour-offer')).not.toBeInTheDocument();
      unmount();
      auth.user = { role: 'ADMIN', onboardingDone: false };
      useTourStore.setState({ active: false, skippedThisSession: false });
    }
    expect(api.getDomains).not.toHaveBeenCalled();
  });
  it('"Don\'t show again" records the tour as done for this user', async () => {
    renderOffer();
    await userEvent.click(await screen.findByText('tour:dismiss'));
    await waitFor(() => expect(api.markOnboardingDone).toHaveBeenCalledTimes(1));
    expect(auth.checkAuth).toHaveBeenCalled();
  });
});
