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
    renderAt('/settings/general');
    expect(screen.getByTestId('settings-back')).toHaveAttribute('href', '/');
  });

  it('the search filters the sections and says when nothing matches', async () => {
    const user = userEvent.setup();
    renderAt('/settings/general');
    const search = screen.getByRole('searchbox');
    await user.type(search, 'cert');
    expect(screen.getByTestId('settings-nav-certificates')).toBeInTheDocument();
    expect(screen.queryByTestId('settings-nav-dns')).toBeNull();
    await user.clear(search); await user.type(search, 'zzz');
    expect(screen.getByRole('status')).toHaveTextContent('settings:nav.noMatch');
  });

  it('lot 2 — the user menu leads to the personal page /account; the settings no longer list Account', () => {
    renderAt('/settings/general');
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
});
