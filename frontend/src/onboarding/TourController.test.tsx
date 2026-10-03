// SPDX-License-Identifier: AGPL-3.0-or-later
/** T1 — the controller is inert by default (no Driver.js load, no API call); started, it highlights the anchor or offers "Go there". */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TourController from './TourController';
import { useTourStore } from './tourStore';

const loader = vi.hoisted(() => ({ load: vi.fn() }));
const api = vi.hoisted(() => ({ getDomains: vi.fn(async () => ({ data: [] })), getServices: vi.fn(async () => ({ data: [] })) }));
vi.mock('./loadDriver', () => ({ loadDriver: loader.load }));
vi.mock('../services/api', () => ({ domainApi: { getDomains: api.getDomains }, serviceApi: { getServices: api.getServices } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const highlight = vi.fn(), destroy = vi.fn();
const renderAt = (path: string) => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[path]}><TourController done={false} /></MemoryRouter></QueryClientProvider>);

beforeEach(() => {
  vi.clearAllMocks(); document.body.innerHTML = '';
  useTourStore.setState({ active: false, acknowledged: [], skippedThisSession: false });
  loader.load.mockResolvedValue(() => ({ highlight, destroy }));
});

describe('TourController', () => {
  it('inactive (default): never loads Driver.js nor fetches anything', async () => {
    renderAt('/');
    await new Promise((r) => setTimeout(r, 30));
    expect(loader.load).not.toHaveBeenCalled();
    expect(api.getDomains).not.toHaveBeenCalled();
  });
  it('started on the dashboard: highlights the dashboard anchor with the step texts', async () => {
    const anchor = document.createElement('div'); anchor.dataset.tour = 'dashboard'; document.body.append(anchor);
    renderAt('/');
    act(() => useTourStore.getState().start());
    await waitFor(() => expect(highlight).toHaveBeenCalled());
    expect(highlight.mock.calls[0][0]).toMatchObject({ element: anchor, popover: { title: 'tour:steps.dashboard.title', description: 'tour:steps.dashboard.body' } });
  });
  it('anchor missing → centred popover (no element) instead of a dead end', async () => {
    useTourStore.setState({ active: true, acknowledged: ['dashboard'], skippedThisSession: false });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAt('/settings');
    await act(async () => { await vi.advanceTimersByTimeAsync(4500); });
    await waitFor(() => expect(highlight).toHaveBeenCalled());
    expect(highlight.mock.calls[0][0]).not.toHaveProperty('element');
    expect(highlight.mock.calls[0][0].popover.title).toBe('tour:steps.nav-domains.title');
    vi.useRealTimers();
  });
});
