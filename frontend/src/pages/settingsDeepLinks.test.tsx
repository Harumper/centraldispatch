// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte — every existing deep link into the settings still lands where it should: the link is
 * read from the REAL source (so a changed link fails here), then followed through the real routes.
 * Lot 1: `?tab=<x>` → `/settings/<x>`. Lot 2: the account tab → `/account` (old links included).
 * Lot 4: General / Containers → System, « Advanced » → Certificates' Master TLS source.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import Settings from './Settings';
import { PASSWORD_CHANGE_PATH } from '../services/apiInterceptors';
import { certAnchor } from './settings/certSubsections';

vi.mock('./settings/SettingsSectionContent', () => ({ default: ({ section }: { section: string }) => <div data-testid={`content-${section}`} /> }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));

// Component sources as raw text (Vite); the ee ones are absent from the core edition (ee/ removed).
const SOURCES = import.meta.glob(['./**/*.tsx', '../ee/**/*.tsx', '../components/**/*.tsx', '!./**/*.test.tsx', '!../ee/**/*.test.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

function Where() { const l = useLocation(); return <div data-testid="where">{l.pathname + l.search + l.hash}</div>; }
const follow = (url: string) => render(
  <MemoryRouter initialEntries={[url]}>
    <Routes>
      <Route path="/settings" element={<Settings />} /><Route path="/settings/:section" element={<Settings />} />
      <Route path="/account" element={<div data-testid="content-account-page" />} />
    </Routes>
    <Where />
  </MemoryRouter>,
);

const LINKS: { from: string; link: string; section: string; ee?: boolean }[] = [
  { from: './canvas/InternetPopover.tsx', link: '/settings?tab=monitoring', section: 'monitoring' },
  { from: './setup/StepDone.tsx', link: '/settings?tab=dns', section: 'dns' },
  { from: './setup/StepDone.tsx', link: '/settings?tab=data', section: 'data' },
  { from: '../ee/vpn/RemoteBackendWizard.tsx', link: '/settings?tab=vpn', section: 'vpn', ee: true },
  { from: './canvas/CertManagerPopover.tsx', link: '/settings?tab=certificates', section: 'certificates' },
  { from: './containers/InstanceAcmeCard.tsx', link: '"/settings"', section: 'system' },
  { from: './domains/wizard/StepChallenge.tsx', link: '"/settings"', section: 'system' },
  { from: '../components/Layout.tsx', link: "'/settings'", section: 'system' },
];

describe('settings deep links', () => {
  it.each(LINKS)('$from → $link lands on /settings/$section', ({ from, link, section, ee }) => {
    const src = SOURCES[from];
    if (src === undefined && ee) return; // core edition: the Pro source is not shipped (the redirect is still covered below)
    expect(src, `source not found: ${from}`).toBeDefined();
    expect(src).toContain(link);
    follow(link.replace(/["']/g, ''));
    expect(screen.getByTestId('where')).toHaveTextContent(`/settings/${section}`);
    expect(screen.getByTestId(`content-${section}`)).toBeInTheDocument();
  });

  it('lot 2 — the forced password change (interceptor + login) goes straight to /account', () => {
    expect(PASSWORD_CHANGE_PATH).toBe('/account');
    expect(SOURCES['./Login.tsx'].match(/navigate\(.*mustChangePassword \? PASSWORD_CHANGE_PATH : '\/'\)/g)).toHaveLength(2);
  });

  it('lot 3 — the Certificates page\'s « Configure » points at Settings → Certificates', () => {
    expect(SOURCES['./certificates/Certificates.tsx']).toContain('to="/settings/certificates"');
    follow('/settings/certificates');
    expect(screen.getByTestId('content-certificates')).toBeInTheDocument();
  });

  it('cross-link — the Users page opens Settings → Access (auth config); Access links back to Users', () => {
    expect(SOURCES['./Users.tsx']).toContain('to="/settings/auth"');
    expect(SOURCES['./settings/SettingsSectionContent.tsx']).toContain('to="/users"');
    follow('/settings/auth');
    expect(screen.getByTestId('content-auth')).toBeInTheDocument();
  });

  it('lot 4 — « Advanced » dissolved: ?tab=advanced and /settings/advanced open the Master TLS source in Certificates', () => {
    for (const url of ['/settings?tab=advanced', '/settings/advanced']) {
      const r = follow(url);
      expect(screen.getByTestId('where')).toHaveTextContent(new RegExp(`^/settings/certificates#${certAnchor('masterTls')}$`));
      expect(screen.getByTestId('content-certificates')).toBeInTheDocument();
      r.unmount();
    }
  });

  it.each(['?tab=general', '?tab=containers', '/general', '/containers'])('lot 4 — the former %s lands on System', (suffix) => {
    follow(`/settings${suffix}`);
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/settings\/system$/);
    expect(screen.getByTestId('content-system')).toBeInTheDocument();
  });

  it.each(['/settings?tab=account', '/settings/account'])('lot 2 — the former account tab %s redirects to /account', (url) => {
    follow(url);
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/account$/);
    expect(screen.getByTestId('content-account-page')).toBeInTheDocument();
  });

  it.each(['auth', 'certificates', 'dns', 'monitoring', 'vpn', 'data'])('?tab=%s (every historical tab that is still a section) redirects to /settings/%s', (tab) => {
    follow(`/settings?tab=${tab}`);
    expect(screen.getByTestId('where')).toHaveTextContent(new RegExp(`^/settings/${tab}$`));
  });

  it.each(['/settings?tab=nope', '/settings/nope', '/settings'])('%s falls back to the System section', (url) => {
    follow(url);
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/settings\/system$/);
  });
});
