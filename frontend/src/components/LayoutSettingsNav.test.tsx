// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte lot 1 — the contextual sidebar: inside /settings the single sidebar swaps the main
 * navigation for the settings sections (no second rail); "back" returns to the last page outside them.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import Layout from './Layout';

const auth = vi.hoisted(() => ({ role: 'ADMIN', scoped: false }));
vi.mock('../stores/authStore', () => ({
  useAuthStore: (sel?: (s: unknown) => unknown) => {
    const s = { user: { role: auth.role, scoped: auth.scoped, name: 'Ada', email: 'ada@example.test' }, logout: () => {} };
    return sel ? sel(s) : s;
  },
}));
vi.mock('../hooks/useTopologyEvents', () => ({ useTopologyEvents: () => {} }));
vi.mock('../onboarding/TourController', () => ({ default: () => null }));
vi.mock('../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));

function Where() { const l = useLocation(); return <div data-testid="where">{l.pathname + l.search}</div>; }
const renderAt = (url: string) => render(
  <MemoryRouter initialEntries={[url]}>
    <Routes><Route path="/" element={<Layout />}><Route path="*" element={<Where />} /></Route></Routes>
  </MemoryRouter>,
);

describe('Layout — contextual settings sidebar', () => {
  beforeEach(() => { sessionStorage.clear(); auth.role = 'ADMIN'; auth.scoped = false; });

  it('outside the settings: the main navigation, no settings sections', () => {
    renderAt('/domains');
    expect(document.querySelector('[data-tour="nav-domains"]')).not.toBeNull();
    expect(screen.queryByTestId('settings-nav')).toBeNull();
  });

  it('inside the settings: the SAME sidebar shows the sections instead (main nav gone); back returns to the last page outside', async () => {
    const user = userEvent.setup();
    renderAt('/domains/d1?tab=dns');
    await user.click(screen.getByText('settings'));
    expect(screen.getByTestId('where')).toHaveTextContent('/settings');
    const nav = screen.getByTestId('settings-nav');
    expect(document.querySelector('[data-tour="nav-domains"]')).toBeNull();
    expect(document.querySelectorAll('aside nav')).toHaveLength(1);
    expect(within(nav).getByTestId('settings-nav-dns')).toHaveAttribute('href', '/settings/dns');
    await user.click(within(nav).getByTestId('settings-nav-dns'));
    expect(screen.getByTestId('settings-back')).toHaveAttribute('href', '/domains/d1?tab=dns');
    await user.click(screen.getByTestId('settings-back'));
    expect(screen.getByTestId('where')).toHaveTextContent('/domains/d1?tab=dns');
    expect(screen.queryByTestId('settings-nav')).toBeNull();
  });

  it('entered directly (no page before): back falls back to the dashboard', () => {
    renderAt('/settings/system');
    expect(screen.getByTestId('settings-back')).toHaveAttribute('href', '/');
  });

  it('the search filters the sections and says when nothing matches', async () => {
    const user = userEvent.setup();
    renderAt('/settings/system');
    const search = screen.getByRole('searchbox');
    await user.type(search, 'cert');
    expect(screen.getByTestId('settings-nav-certificates')).toBeInTheDocument();
    expect(screen.queryByTestId('settings-nav-dns')).toBeNull();
    await user.clear(search); await user.type(search, 'zzz');
    expect(screen.getByRole('status')).toHaveTextContent('settings:nav.noMatch');
  });

  it('accordion: only the active section unfolds its sub-sections, the current one marked', () => {
    renderAt('/settings/dns/local-zones');
    const subs = screen.getByTestId('settings-subnav-dns');
    expect(within(subs).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/settings/dns/server', '/settings/dns/local-zones']);
    expect(screen.getByTestId('settings-nav-dns-local-zones')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('settings-nav-dns')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('settings-nav-certificates')).toHaveAttribute('aria-expanded', 'false'); // Certificates has its sub-views again (folded while another section is active)
    expect(screen.queryByTestId('settings-subnav-system')).toBeNull();
    expect(screen.queryByTestId('settings-subnav-monitoring')).toBeNull(); // another section stays folded (Monitoring has sub-views since the settings socle)
  });

  it('a click on another section unfolds it alone', async () => {
    const user = userEvent.setup();
    renderAt('/settings/dns/server');
    await user.click(screen.getByTestId('settings-nav-system'));
    expect(screen.getByTestId('where')).toHaveTextContent('/settings/system');
    expect(screen.getByTestId('settings-subnav-system')).toBeInTheDocument();
    expect(screen.queryByTestId('settings-subnav-dns')).toBeNull();
  });

  it('lot 5 sub-page (DNS credentials) keeps the Certificates entry marked (settings socle: no sub-items any more)', () => {
    renderAt('/settings/certificates/dns-credentials/k1');
    expect(screen.getByTestId('settings-nav-certificates')).toHaveAttribute('aria-current', 'page');
  });

  it('search on a sub-section label unfolds its section to show where it is', async () => {
    const user = userEvent.setup();
    renderAt('/settings/system/overview');
    await user.type(screen.getByRole('searchbox'), 'localZones');
    expect(within(screen.getByTestId('settings-subnav-dns')).getAllByRole('link').map((l) => l.textContent)).toEqual(['settings:subsections.dns.localZones']);
  });

  it('lot 2 — the user menu leads to the personal page /account; the settings no longer list Account', () => {
    renderAt('/settings/system');
    expect(screen.queryByTestId('settings-nav-account')).toBeNull();
    expect(screen.getByTestId('user-menu-account')).toHaveAttribute('href', '/account');
  });

  it.each([['CLIENT', false], ['VIEWER', true]])('lot 2 — a delegated account (%s) reaches /account (own password) instead of being sent home', (role, scoped) => {
    auth.role = role; auth.scoped = scoped;
    renderAt('/account');
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/account$/);
  });

  it('narrow screens: a hamburger controls the sidebar drawer', async () => {
    const user = userEvent.setup();
    renderAt('/domains');
    const burger = screen.getByTestId('nav-hamburger');
    expect(burger).toHaveAttribute('aria-expanded', 'false');
    await user.click(burger);
    expect(burger).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById('main-sidebar')?.className).toContain('translate-x-0');
    await user.click(screen.getByRole('button', { name: 'closeMenu' }));
    expect(burger).toHaveAttribute('aria-expanded', 'false');
  });

  it('lot F — the shell is bounded to the window (h-dvh, never px): <main> is the scroller, a column, the page sits in a box filling what the narrow-screen bar leaves', () => {
    const { container } = renderAt('/domains');
    expect(container.firstElementChild).toHaveClass('h-dvh');
    expect(container.firstElementChild).not.toHaveClass('min-h-screen');
    const main = document.getElementById('main-content')!;
    expect(main).toHaveClass('overflow-auto', 'flex', 'flex-col');
    const box = screen.getByTestId('page-box');
    expect(box).toHaveClass('flex-1', 'min-h-0');
    expect(box.parentElement).toBe(main);
    expect(within(box).getByTestId('where')).toHaveTextContent('/domains');
  });
});
