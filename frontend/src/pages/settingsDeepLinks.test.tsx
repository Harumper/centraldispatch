// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte lot 1 — every existing deep link into the settings still lands on its section: the link
 * is read from the REAL source (so a changed link fails here), then followed through the real routes.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import Settings from './Settings';
import { PASSWORD_CHANGE_PATH } from '../services/apiInterceptors';

vi.mock('./settings/SettingsSectionContent', () => ({ default: ({ section }: { section: string }) => <div data-testid={`content-${section}`} /> }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));

// Component sources as raw text (Vite); the ee ones are absent from the core edition (ee/ removed).
const SOURCES = import.meta.glob(['./**/*.tsx', '../ee/**/*.tsx', '../components/**/*.tsx', '!./**/*.test.tsx', '!../ee/**/*.test.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

function Where() { const l = useLocation(); return <div data-testid="where">{l.pathname + l.search}</div>; }
const follow = (url: string) => render(
  <MemoryRouter initialEntries={[url]}>
    <Routes><Route path="/settings" element={<Settings />} /><Route path="/settings/:section" element={<Settings />} /></Routes>
    <Where />
  </MemoryRouter>,
);

const LINKS: { from: string; link: string; section: string; ee?: boolean }[] = [
  { from: './Login.tsx', link: '/settings?tab=account', section: 'account' },
  { from: './canvas/InternetPopover.tsx', link: '/settings?tab=monitoring', section: 'monitoring' },
  { from: './setup/StepDone.tsx', link: '/settings?tab=dns', section: 'dns' },
  { from: './setup/StepDone.tsx', link: '/settings?tab=data', section: 'data' },
  { from: '../ee/vpn/RemoteBackendWizard.tsx', link: '/settings?tab=vpn', section: 'vpn', ee: true },
  { from: './canvas/CertManagerPopover.tsx', link: '/settings?tab=certificates', section: 'certificates' },
  { from: './containers/InstanceAcmeCard.tsx', link: '"/settings"', section: 'general' },
  { from: './domains/wizard/StepChallenge.tsx', link: '"/settings"', section: 'general' },
  { from: '../components/Layout.tsx', link: "'/settings'", section: 'general' },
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

  it('the forced password change (interceptor + login) lands on the account section', () => {
    expect(PASSWORD_CHANGE_PATH).toBe('/settings?tab=account');
    follow(PASSWORD_CHANGE_PATH);
    expect(screen.getByTestId('where')).toHaveTextContent('/settings/account');
    expect(screen.getByTestId('content-account')).toBeInTheDocument();
  });

  it.each(['general', 'auth', 'certificates', 'dns', 'containers', 'monitoring', 'vpn', 'data', 'advanced', 'account'])('?tab=%s (every historical tab) redirects to /settings/%s', (tab) => {
    follow(`/settings?tab=${tab}`);
    expect(screen.getByTestId('where')).toHaveTextContent(new RegExp(`^/settings/${tab}$`));
  });

  it.each(['/settings?tab=nope', '/settings/nope', '/settings'])('%s falls back to the General section', (url) => {
    follow(url);
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/settings\/general$/);
  });
});
