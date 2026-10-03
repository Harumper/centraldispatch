// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The tour controller: inert by default; active, it follows the REAL navigation and the facts
 * (domain then service created), highlights anchors through Driver.js, offers "Go there" when an
 * anchor is missing, and a user close (Esc / ×) ends the run cleanly.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor, act } from '@testing-library/react';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TourController from './TourController';
import { useTourStore } from './tourStore';

type DriverOpts = { onNextClick: () => void; onDestroyStarted: () => void; onPopoverRender: (p: { footerButtons: HTMLElement }) => void };
const loader = vi.hoisted(() => ({ load: vi.fn() }));
const api = vi.hoisted(() => ({ domains: [] as unknown[], services: [] as unknown[] }));
vi.mock('./loadDriver', () => ({ loadDriver: loader.load }));
const users = vi.hoisted(() => ({ markOnboardingDone: vi.fn(async () => ({ success: true })) }));
vi.mock('../services/api', () => ({ domainApi: { getDomains: async () => ({ data: api.domains }) }, serviceApi: { getServices: async () => ({ data: api.services }) }, usersApi: users }));
const checkAuth = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../stores/authStore', () => ({ useAuthStore: (sel: (s: { checkAuth: () => Promise<void> }) => unknown) => sel({ checkAuth }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));

let opts: DriverOpts[] = [];
const highlight = vi.fn(), destroy = vi.fn();
const nav: { go: NavigateFunction | null } = { go: null };
function NavProbe() { nav.go = useNavigate(); return null; }
const anchor = (name: string) => { const d = document.createElement('div'); d.dataset.tour = name; document.body.append(d); return d; };
const lastCall = () => highlight.mock.calls[highlight.mock.calls.length - 1][0];
const renderAt = (path: string) => render(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[path]}><NavProbe /><TourController /></MemoryRouter></QueryClientProvider>,
);

beforeEach(() => {
  vi.clearAllMocks(); document.body.innerHTML = ''; opts = []; api.domains = []; api.services = [];
  useTourStore.setState({ active: false, acknowledged: [], skippedThisSession: false });
  loader.load.mockResolvedValue((o: DriverOpts) => { opts.push(o); return { highlight, destroy }; });
});
afterEach(() => { vi.useRealTimers(); });

describe('TourController', () => {
  it('inactive (default): never loads Driver.js', async () => {
    renderAt('/');
    await new Promise((r) => setTimeout(r, 30));
    expect(loader.load).not.toHaveBeenCalled();
  });
  it('started on the dashboard: highlights it with Next; Next acknowledges and moves to the Domains nav (a click step, no Next)', async () => {
    const dash = anchor('dashboard'); anchor('nav-domains');
    renderAt('/');
    act(() => useTourStore.getState().start());
    await waitFor(() => expect(highlight).toHaveBeenCalled());
    expect(lastCall()).toMatchObject({ element: dash, popover: { title: 'tour:steps.dashboard.title', showButtons: ['next', 'close'] } });
    act(() => opts[opts.length - 1].onNextClick());
    await waitFor(() => expect(lastCall().popover.title).toBe('tour:steps.nav-domains.title'));
    expect(lastCall().popover.showButtons).toEqual(['close']);
    expect(useTourStore.getState().acknowledged).toEqual(['dashboard']);
  });
  it('follows the real navigation: the click on the nav (route → /domains) moves to the add button', async () => {
    anchor('nav-domains'); anchor('domains-add');
    useTourStore.setState({ active: true, acknowledged: ['dashboard'], skippedThisSession: false });
    renderAt('/');
    await waitFor(() => expect(lastCall().popover.title).toBe('tour:steps.nav-domains.title'));
    act(() => nav.go!('/domains'));
    await waitFor(() => expect(lastCall().popover.title).toBe('tour:steps.domains-add.title'));
    expect(destroy).toHaveBeenCalled(); // previous popover cleaned up
  });
  it('advances on FACTS: the domain gets created (polled) → service step; the service too → canvas', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    anchor('nav-services'); anchor('nav-canvas');
    useTourStore.setState({ active: true, acknowledged: ['dashboard', 'domain-name', 'domain-instance'], skippedThisSession: false });
    renderAt('/domains/new');
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(highlight).not.toHaveBeenCalled(); // idle while the user fills the wizard — nothing filled for them
    api.domains = [{ id: 'd1' }];
    act(() => nav.go!('/domains/d1'));
    await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
    await waitFor(() => expect(lastCall().popover.title).toBe('tour:steps.nav-services.title'));
    api.services = [{ id: 's1' }];
    await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
    await waitFor(() => expect(lastCall().popover.title).toBe('tour:steps.nav-canvas.title'));
  });
  it('last step (canvas) offers Finish; acknowledging it ends the run', async () => {
    anchor('canvas'); api.domains = [{}]; api.services = [{}];
    useTourStore.setState({ active: true, acknowledged: ['dashboard'], skippedThisSession: false });
    renderAt('/canvas');
    await waitFor(() => expect(lastCall().popover.title).toBe('tour:steps.canvas.title'));
    expect(lastCall().popover.nextBtnText).toBe('tour:finish');
    act(() => opts[opts.length - 1].onNextClick());
    await waitFor(() => expect(useTourStore.getState().active).toBe(false));
    // T3: only Finish (and "Don't show again") record the tour as done for this user
    await waitFor(() => expect(users.markOnboardingDone).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(checkAuth).toHaveBeenCalled());
  });
  it('"Don\'t show again" ends the run AND records it as done; Skip ends it without recording', async () => {
    anchor('dashboard');
    renderAt('/');
    act(() => useTourStore.getState().start());
    await waitFor(() => expect(highlight).toHaveBeenCalled());
    const footer = document.createElement('div');
    opts[opts.length - 1].onPopoverRender({ footerButtons: footer });
    (footer.querySelector('[data-testid="tour-skip"]') as HTMLButtonElement).click();
    expect(useTourStore.getState()).toMatchObject({ active: false, skippedThisSession: true });
    expect(users.markOnboardingDone).not.toHaveBeenCalled();
    act(() => useTourStore.getState().start());
    await waitFor(() => expect(highlight).toHaveBeenCalledTimes(2));
    const footer2 = document.createElement('div');
    opts[opts.length - 1].onPopoverRender({ footerButtons: footer2 });
    (footer2.querySelector('[data-testid="tour-dismiss"]') as HTMLButtonElement).click();
    expect(useTourStore.getState().active).toBe(false);
    await waitFor(() => expect(users.markOnboardingDone).toHaveBeenCalledTimes(1));
  });
  it('anchor missing → centred popover with "Go there" leading to the step route', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    useTourStore.setState({ active: true, acknowledged: ['dashboard'], skippedThisSession: false });
    renderAt('/settings');
    await act(async () => { await vi.advanceTimersByTimeAsync(4500); });
    await waitFor(() => expect(highlight).toHaveBeenCalled());
    expect(lastCall()).not.toHaveProperty('element');
    const footer = document.createElement('div');
    opts[opts.length - 1].onPopoverRender({ footerButtons: footer });
    const go = footer.querySelector('[data-testid="tour-go"]') as HTMLButtonElement;
    expect(go).not.toBeNull();
    anchor('domains-add');
    act(() => go.click());
    await waitFor(() => expect(lastCall().popover.title).toBe('tour:steps.domains-add.title'));
  });
  it('Esc / × (user close) destroys Driver.js and ends the run; "Skip" too; no residue', async () => {
    anchor('dashboard');
    renderAt('/');
    act(() => useTourStore.getState().start());
    await waitFor(() => expect(highlight).toHaveBeenCalled());
    act(() => opts[opts.length - 1].onDestroyStarted());
    expect(destroy).toHaveBeenCalled();
    expect(useTourStore.getState()).toMatchObject({ active: false, skippedThisSession: true });
    expect(users.markOnboardingDone).not.toHaveBeenCalled(); // Esc keeps the tour re-offerable
    // relaunching from the wizard starts afresh
    act(() => useTourStore.getState().start());
    expect(useTourStore.getState()).toMatchObject({ active: true, skippedThisSession: false, acknowledged: [] });
  });
});
