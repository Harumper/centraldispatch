// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte — every existing deep link into the settings still lands where it should: the link is
 * read from the REAL source (so a changed link fails here), then followed through the real routes.
 * Lot 1: `?tab=<x>` → `/settings/<x>`. Lot 2: the account tab → `/account`. Lot 4: General / Containers →
 * System, « Advanced » → Certificates' Master TLS source. Sub-sections: a long section opens its first short
 * view `/settings/<x>/<sub>`; lot 3's `#cert-<key>` anchors → their sub-section. Maison TLS: Certificates is managed
 * in the TLS home — every Certificates link lands on its « Settings » view (`/certificates?view=settings&sub=<key>`).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen } from '@testing-library/react';
import { PASSWORD_CHANGE_PATH } from '../services/apiInterceptors';
import { mountSettingsRoutes, watchRouterWarnings } from '../test/settingsRouter';
import { SETTINGS_SECTIONS, settingsPath, subsectionPath, certSettingsPath } from '../lib/settingsSections';

vi.mock('./settings/SettingsSectionContent', () => ({ default: ({ section, subsection }: { section: string; subsection?: string }) => <div data-testid={`content-${section}`}>{subsection ?? '-'}</div> }));
// The TLS home (its own redirect of the former ?view=settings is tested in Certificates.test): a probe.
vi.mock('./certificates/Certificates', () => ({ default: () => <div data-testid="tls-home-probe" /> }));
vi.mock('./account/AccountPage', () => ({ default: () => <div data-testid="content-account-page" /> }));
vi.mock('./OvhCredentials', () => ({ default: () => <div data-testid="page-list" /> }));
vi.mock('./ovhCredentials/OvhCredentialNew', () => ({ default: () => <div data-testid="page-new" /> }));
vi.mock('./ovhCredentials/OvhCredentialDetail', () => ({ default: () => <div data-testid="page-detail" /> }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
const features = vi.hoisted(() => ({ ready: true, vpn: true, delegation: false, masterHa: false, agent: false }));
vi.mock('../hooks/useFeatures', () => ({ useFeatures: () => features }));

// Component sources as raw text (Vite); the ee ones are absent from the core edition (ee/ removed).
const SOURCES = import.meta.glob(['./**/*.tsx', '../ee/**/*.tsx', '../components/**/*.tsx', '../App.tsx', '!./**/*.test.tsx', '!../ee/**/*.test.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

// The REAL routes (settingsRoutes.tsx, rendered by App.tsx) — never a table of the test's own.
const follow = (url: string) => mountSettingsRoutes(url);
let warnings: () => string[] = () => [];
const landsOn = (path: string, section: string, sub = '-') => {
  expect(screen.getByTestId('where')).toHaveTextContent(new RegExp(`^${path.replace(/[?]/g, '\\?')}$`));
  expect(screen.getByTestId(`content-${section}`)).toHaveTextContent(sub);
};

/** Certificates' views: now the TLS home's « Settings » view. */
const tls = (sub: string) => certSettingsPath(sub);

const LINKS: { from: string; link: string; to: string; section: string; sub?: string; ee?: boolean }[] = [
  { from: './canvas/InternetPopover.tsx', link: '/settings?tab=monitoring', to: '/settings/monitoring/health', section: 'monitoring', sub: 'health' },
  { from: './setup/StepDone.tsx', link: '/settings?tab=dns', to: '/settings/dns/server', section: 'dns', sub: 'server' },
  { from: './setup/StepDone.tsx', link: '/settings?tab=data', to: '/settings/data/import-export', section: 'data', sub: 'import-export' },
  { from: '../ee/vpn/RemoteBackendWizard.tsx', link: '/settings?tab=vpn', to: '/settings/vpn', section: 'vpn', ee: true },
  { from: './containers/InstanceAcmeCard.tsx', link: '"/settings/certificates/emission"', to: tls('emission'), section: 'certificates', sub: 'emission' }, // T4
  { from: './domains/wizard/StepChallenge.tsx', link: '"/settings"', to: '/settings/system/overview', section: 'system', sub: 'overview' },
  { from: '../components/Layout.tsx', link: "'/settings'", to: '/settings/system/overview', section: 'system', sub: 'overview' },
  { from: './Users.tsx', link: '"/settings/auth"', to: '/settings/auth/methods', section: 'auth', sub: 'methods' },
];

describe('settings deep links', () => {
  beforeEach(() => { features.ready = true; features.delegation = false; features.masterHa = false; warnings = watchRouterWarnings(); });
  afterEach(() => { expect(warnings()).toEqual([]); vi.restoreAllMocks(); }); // zero « No routes matched », in every test

  it('App.tsx renders the shared settings routes under its "/" layout route — and declares none of its own', () => {
    const app = SOURCES['../App.tsx'];
    expect(app).toContain('{SETTINGS_ROUTES.map((r) => <Route key={r.path} path={r.path} element={r.element} />)}');
    expect(app).not.toMatch(/path="(settings|ovh|account)/);
  });

  it('every section and every sub-section (Pro modules on) RENDERS through the real routes', () => {
    features.delegation = true; features.masterHa = true;
    for (const s of SETTINGS_SECTIONS) {
      const subs = s.subsections ?? [];
      const targets = subs.length ? subs.map((x) => [subsectionPath(s.key, x.key), x.key]) : [[settingsPath(s.key), '-']];
      for (const [path, sub] of targets) {
        const r = follow(path);
        // the DNS credentials view IS the credentials list page (a static route above :subsection)
        if (path === '/settings/certificates/dns-credentials') expect(screen.getByTestId('page-list')).toBeInTheDocument();
        else landsOn(path, s.key, sub);
        r.unmount();
      }
    }
  });

  it.each([
    ['/settings/certificates/dns-credentials', 'page-list'], ['/settings/certificates/dns-credentials/new', 'page-new'],
    ['/settings/certificates/dns-credentials/k1', 'page-detail'], ['/ovh/k1', 'page-detail'], ['/account', 'content-account-page'],
  ])('%s renders its page (static segments above :subsection)', (path, page) => {
    follow(path);
    expect(screen.getByTestId(page)).toBeInTheDocument();
  });

  it.each(LINKS)('$from → $link lands on $to', ({ from, link, to, section, sub, ee }) => {
    const src = SOURCES[from];
    if (src === undefined && ee) return; // core edition: the Pro source is not shipped (the redirect is still covered below)
    expect(src, `source not found: ${from}`).toBeDefined();
    expect(src).toContain(link);
    follow(link.replace(/["']/g, ''));
    landsOn(to, section, sub);
  });

  it('lot 2 — the forced password change (interceptor + login) goes straight to /account; the former account tab redirects there', () => {
    expect(PASSWORD_CHANGE_PATH).toBe('/account');
    expect(SOURCES['./Login.tsx'].match(/navigate\(.*mustChangePassword \? PASSWORD_CHANGE_PATH : '\/'\)/g)).toHaveLength(2);
    for (const url of ['/settings?tab=account', '/settings/account']) {
      const r = follow(url);
      expect(screen.getByTestId('content-account-page')).toBeInTheDocument();
      r.unmount();
    }
  });

  it.each([
    ['/settings?tab=general', '/settings/system/overview', 'system', 'overview'],
    ['/settings/general', '/settings/system/overview', 'system', 'overview'],
    ['/settings?tab=containers', '/settings/system/updates', 'system', 'updates'],
    ['/settings/containers', '/settings/system/updates', 'system', 'updates'],
    ['/settings?tab=advanced', tls('master-tls'), 'certificates', 'master-tls'],
    ['/settings/advanced', tls('master-tls'), 'certificates', 'master-tls'],
    ['/settings?tab=auth', '/settings/auth/methods', 'auth', 'methods'],
  ])('lot 4 — the former %s lands on %s', (from, to, section, sub) => {
    follow(from);
    landsOn(to, section, sub);
  });

  it.each([
    ['#cert-emission', 'emission'], ['#cert-engine', 'engine'], ['#cert-masterTls', 'master-tls'], ['#cert-monitoring', 'monitoring'],
  ])('lot 3 anchor /settings/certificates%s → its Settings › Certificates sub-view %s', (hash, sub) => {
    features.delegation = true;
    follow(`/settings/certificates${hash}`);
    landsOn(tls(sub), 'certificates', sub);
  });

  it('NAV-2, agent removal — the former Consumers sub-view and its #cert-consumers anchor land on the TLS page (no dead link; no identities tab any more)', () => {
    for (const from of ['/settings/certificates/consumers', '/settings/certificates#cert-consumers']) {
      const r = follow(from);
      expect(screen.getByTestId('where')).toHaveTextContent(/^\/certificates$/);
      expect(screen.getByTestId('tls-home-probe')).toBeInTheDocument();
      expect(screen.queryByTestId('content-certificates')).toBeNull();
      r.unmount();
    }
  });

  it('agent removal — the former /agents and /agents/:id pages land on the TLS page (no dead link)', () => {
    for (const from of ['/agents', '/agents/22222222-2222-4222-8222-222222222222']) {
      const r = follow(from);
      expect(screen.getByTestId('where')).toHaveTextContent(/^\/certificates$/);
      expect(screen.getByTestId('tls-home-probe')).toBeInTheDocument();
      r.unmount();
    }
  });

  it('global TLS settings back home — the legacy ?tab=certificates lands on Settings › Certificates (its first view)', () => {
    follow('/settings?tab=certificates');
    landsOn(tls('emission'), 'certificates', 'emission');
  });

  it('global TLS settings back home — /settings/certificates opens its first view, a sub-view renders in the settings; the DNS credentials pages stay', () => {
    const a = follow('/settings/certificates');
    landsOn(tls('emission'), 'certificates', 'emission');
    a.unmount();
    const b = follow('/settings/certificates/engine');
    landsOn(tls('engine'), 'certificates', 'engine');
    b.unmount();
    follow('/settings/certificates/dns-credentials');
    expect(screen.getByTestId('page-list')).toBeInTheDocument();
  });

  it('a gated sub-section (Pro module off) falls back to the section\'s first view once the features are known — never on a guess', () => {
    features.ready = false;
    const a = follow('/settings/system/ha');
    expect(screen.getByTestId('where')).toHaveTextContent('/settings/system/ha');
    expect(screen.queryByTestId('content-system')).toBeNull();
    a.unmount();
    features.ready = true;
    follow('/settings/dns/nope');
    landsOn('/settings/dns/server', 'dns', 'server');
  });

  it.each([
    ['/settings?tab=nope', '/settings/system/overview', 'system', 'overview'],
    ['/settings/nope', '/settings/system/overview', 'system', 'overview'],
    ['/settings', '/settings/system/overview', 'system', 'overview'],
    ['/settings/dns/nope', '/settings/dns/server', 'dns', 'server'],
    ['/settings/monitoring/whatever', '/settings/monitoring/health', 'monitoring', 'health'],
  ])('%s falls back to %s', (from, to, section, sub) => {
    follow(from);
    landsOn(to, section, sub);
  });
});
