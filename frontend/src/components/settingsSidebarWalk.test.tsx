// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The settings walked like a user would — the REAL Layout (its contextual sidebar) over the REAL routes
 * (settingsRoutes.tsx, rendered by App.tsx): enter /settings, click every section, then every sub-section of
 * it; each click must render its view, and the router must never warn (« No routes matched »).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Layout from './Layout';
import { mountSettingsRoutes, watchRouterWarnings } from '../test/settingsRouter';
import { SETTINGS_SECTIONS } from '../lib/settingsSections';

vi.mock('../stores/authStore', () => ({
  useAuthStore: (sel?: (s: unknown) => unknown) => {
    const s = { user: { role: 'ADMIN', scoped: false, name: 'Ada', email: 'ada@example.test' }, logout: () => {} };
    return sel ? sel(s) : s;
  },
}));
vi.mock('../hooks/useTopologyEvents', () => ({ useTopologyEvents: () => {} }));
vi.mock('../onboarding/TourController', () => ({ default: () => null }));
// Every module on: every section and sub-section is reachable.
vi.mock('../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: true, delegation: true, masterHa: true, agent: true }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
vi.mock('../pages/certificates/Certificates', () => ({ default: () => <div data-testid="tls-home" /> })); // maison TLS: where Certificates now leads
vi.mock('../pages/settings/SettingsSectionContent', () => ({ default: ({ section, subsection }: { section: string; subsection?: string }) => <div data-testid="view">{`${section}/${subsection ?? '-'}`}</div> }));

let warnings: () => string[] = () => [];
const view = () => screen.getByTestId('view').textContent;
const where = () => screen.getByTestId('where').textContent;

describe('settings — walked through the real sidebar and routes', () => {
  beforeEach(() => { sessionStorage.clear(); warnings = watchRouterWarnings(); });
  afterEach(() => { expect(warnings()).toEqual([]); vi.restoreAllMocks(); });

  it('/settings renders System → Overview', () => {
    mountSettingsRoutes('/settings', () => <Layout />);
    expect(where()).toBe('/settings/system/overview');
    expect(view()).toBe('system/overview');
  });

  it('every section, then every one of its sub-sections, renders on click', async () => {
    const user = userEvent.setup();
    mountSettingsRoutes('/settings', () => <Layout />);
    for (const s of SETTINGS_SECTIONS) {
      await user.click(screen.getByTestId(`settings-nav-${s.key}`));
      const subs = s.subsections ?? [];
      expect(view()).toBe(`${s.key}/${subs[0]?.key ?? '-'}`);
      for (const sub of subs) {
        if (sub.navHidden) { expect(within(screen.getByTestId(`settings-subnav-${s.key}`)).queryByTestId(`settings-nav-${s.key}-${sub.key}`)).toBeNull(); continue; } // deferred out of the nav (Consumers): reached by URL only
        await user.click(within(screen.getByTestId(`settings-subnav-${s.key}`)).getByTestId(`settings-nav-${s.key}-${sub.key}`));
        if (s.key === 'certificates' && sub.key === 'dns-credentials') { expect(where()).toBe('/settings/certificates/dns-credentials'); continue; } // the credentials list page
        expect([where(), view()]).toEqual([`/settings/${s.key}/${sub.key}`, `${s.key}/${sub.key}`]);
      }
    }
    // the global TLS settings are walked like any section above (Certificates' views render in the settings)
  });
});
