// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte lot 5 — the DNS credentials moved under Settings → Certificates: every former `/ovh` link
 * (bookmark, old link) redirects with its query and hash; every in-app link, read from its REAL source, now
 * points at the new home; the standalone sidebar entry is gone (delegated accounts never had it).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen } from '@testing-library/react';
import { legacyOvhTarget } from '../lib/dnsCredentialsPaths';
import { CLIENT_NAV_KEYS, SCOPED_NAV_KEYS } from '../lib/clientNav';
import { SETTINGS_ROUTES } from '../settingsRoutes';
import { mountSettingsRoutes, watchRouterWarnings } from '../test/settingsRouter';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
vi.mock('./OvhCredentials', () => ({ default: () => <div data-testid="page-list" /> }));
vi.mock('./ovhCredentials/OvhCredentialNew', () => ({ default: () => <div data-testid="page-new" /> }));
vi.mock('./ovhCredentials/OvhCredentialDetail', () => ({ default: () => <div data-testid="page-detail" /> }));
vi.mock('./Settings', () => ({ default: () => <div data-testid="settings-page" /> }));
vi.mock('./account/AccountPage', () => ({ default: () => null }));

const SOURCES = import.meta.glob(['/src/**/*.ts', '/src/**/*.tsx', '!/src/**/*.test.ts', '!/src/**/*.test.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

// The REAL routes (settingsRoutes.tsx, rendered by App.tsx).
const follow = (url: string) => mountSettingsRoutes(url);
let warnings: () => string[] = () => [];

describe('DNS credentials — new home and redirects', () => {
  beforeEach(() => { warnings = watchRouterWarnings(); });
  afterEach(() => { expect(warnings()).toEqual([]); vi.restoreAllMocks(); });

  it('the shared routes declare the new home and the /ovh redirect, and nothing else under /ovh', () => {
    const paths = SETTINGS_ROUTES.map((r) => r.path);
    for (const p of ['settings/certificates/dns-credentials', 'settings/certificates/dns-credentials/new', 'settings/certificates/dns-credentials/:id', 'ovh/*']) expect(paths).toContain(p);
    expect(paths.filter((p) => p.startsWith('ovh'))).toEqual(['ovh/*']);
  });

  it.each([
    ['/ovh', '/settings/certificates/dns-credentials', 'page-list'],
    ['/ovh/', '/settings/certificates/dns-credentials', 'page-list'],
    ['/ovh/new?returnTo=%2Fdomains%2Fnew', '/settings/certificates/dns-credentials/new?returnTo=%2Fdomains%2Fnew', 'page-new'],
    ['/ovh/k1#secrets', '/settings/certificates/dns-credentials/k1#secrets', 'page-detail'],
  ])('%s → %s', (from, to, page) => {
    follow(from);
    expect(screen.getByTestId('where')).toHaveTextContent(new RegExp(`^${to.replace(/[?#]/g, '\\$&')}$`));
    expect(screen.getByTestId(page)).toBeInTheDocument();
  });

  it('legacyOvhTarget keeps the rest of the path, the query and the hash', () => {
    expect([legacyOvhTarget(undefined), legacyOvhTarget('k1/', '?a=1', '#x')]).toEqual(['/settings/certificates/dns-credentials', '/settings/certificates/dns-credentials/k1?a=1#x']);
  });

  it.each([
    ['/src/pages/setup/StepDone.tsx', 'to: DNS_CREDENTIALS_PATH'],
    ['/src/pages/OvhCredentials.tsx', 'to: DNS_CREDENTIAL_NEW_PATH'],
    ['/src/pages/ovhCredentials/OvhListItem.tsx', 'dnsCredentialPath(c.id)'],
    ['/src/pages/ovhCredentials/OvhGridItem.tsx', 'dnsCredentialPath(c.id)'],
    ['/src/pages/ovhCredentials/OvhCredentialNew.tsx', 'navigate(newId ? dnsCredentialPath(newId) : DNS_CREDENTIALS_PATH)'],
    ['/src/pages/ovhCredentials/OvhCredentialDetail.tsx', 'navigate(DNS_CREDENTIALS_PATH)'],
    ['/src/pages/settings/DnsCredentialsEntry.tsx', 'to={DNS_CREDENTIALS_PATH}'],
  ])('%s links to the new home (%s)', (file, marker) => {
    expect(SOURCES[file], `source not found: ${file}`).toContain(marker);
  });

  it('no source links to /ovh any more (API endpoints and the redirect aside); no standalone sidebar entry', () => {
    const offenders = Object.entries(SOURCES)
      .filter(([f]) => !['/src/services/api.ts', '/src/lib/dnsCredentialsPaths.ts', '/src/pages/ovhCredentials/LegacyOvhRedirect.tsx', '/src/App.tsx'].includes(f))
      .filter(([, s]) => /['"`]\/ovh(\/|['"`?])/.test(s))
      .map(([f]) => f);
    expect(offenders).toEqual([]);
    expect(SOURCES['/src/components/Layout.tsx']).not.toContain('ovhCredentials');
    expect([...CLIENT_NAV_KEYS, ...SCOPED_NAV_KEYS]).not.toContain('ovhCredentials'); // delegated accounts never had it: no regression
  });
});
