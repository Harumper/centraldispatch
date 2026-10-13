// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte lot 5 — the DNS credentials moved under Settings → Certificates: every former `/ovh` link
 * (bookmark, old link) redirects with its query and hash; every in-app link, read from its REAL source, now
 * points at the new home; the standalone sidebar entry is gone (delegated accounts never had it).
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import LegacyOvhRedirect from './ovhCredentials/LegacyOvhRedirect';
import { legacyOvhTarget } from '../lib/dnsCredentialsPaths';
import { CLIENT_NAV_KEYS, SCOPED_NAV_KEYS } from '../lib/clientNav';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const SOURCES = import.meta.glob(['/src/**/*.ts', '/src/**/*.tsx', '!/src/**/*.test.ts', '!/src/**/*.test.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

function Where() { const l = useLocation(); return <div data-testid="where">{l.pathname + l.search + l.hash}</div>; }
// The routes as App.tsx declares them (checked against its source below).
const follow = (url: string) => render(
  <MemoryRouter initialEntries={[url]}>
    <Routes>
      <Route path="/ovh/*" element={<LegacyOvhRedirect />} />
      <Route path="/settings/certificates/dns-credentials" element={<div data-testid="page-list" />} />
      <Route path="/settings/certificates/dns-credentials/new" element={<div data-testid="page-new" />} />
      <Route path="/settings/certificates/dns-credentials/:id" element={<div data-testid="page-detail" />} />
    </Routes>
    <Where />
  </MemoryRouter>,
);

describe('DNS credentials — new home and redirects', () => {
  it('App declares the new routes and the /ovh redirect, and nothing else under /ovh', () => {
    const app = SOURCES['/src/App.tsx'];
    for (const r of ['path="settings/certificates/dns-credentials"', 'path="settings/certificates/dns-credentials/new"', 'path="settings/certificates/dns-credentials/:id"', 'path="ovh/*" element={<LegacyOvhRedirect />}']) expect(app).toContain(r);
    expect(app.match(/path="ovh/g)).toHaveLength(1);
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
