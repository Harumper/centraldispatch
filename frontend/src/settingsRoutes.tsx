// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The settings' routes (relative to the app's "/" layout route), in ONE place: App.tsx renders them and the
 * deep-link tests mount these very routes, so a destination the redirects compute but no route matches
 * fails a test (it once did: `/settings/:section/:subsection` was computed and never declared).
 */
import Settings from './pages/Settings';
import AccountPage from './pages/account/AccountPage';
import OvhCredentials from './pages/OvhCredentials';
import OvhCredentialDetail from './pages/ovhCredentials/OvhCredentialDetail';
import OvhCredentialNew from './pages/ovhCredentials/OvhCredentialNew';
import LegacyOvhRedirect from './pages/ovhCredentials/LegacyOvhRedirect';
import { Navigate } from 'react-router-dom';
import { IDENTITIES_PATH } from './lib/clientNav';

export const SETTINGS_ROUTES: ReadonlyArray<{ path: string; element: React.ReactElement }> = [
  // `/settings` → its default section; `/settings/<section>` → its first sub-section (or its single view).
  { path: 'settings', element: <Settings /> },
  { path: 'settings/:section', element: <Settings /> },
  { path: 'settings/:section/:subsection', element: <Settings /> },
  // Lot 5: the DNS credentials under Settings → Certificates (static segments rank above :subsection).
  { path: 'settings/certificates/dns-credentials', element: <OvhCredentials /> },
  { path: 'settings/certificates/dns-credentials/new', element: <OvhCredentialNew /> },
  { path: 'settings/certificates/dns-credentials/:id', element: <OvhCredentialDetail /> },
  { path: 'ovh/*', element: <LegacyOvhRedirect /> },
  // Lot NAV-2: the former Consumers sub-view (and its #cert-consumers anchor, via the sub-route) → the TLS page's
  // « Machine identities » tab, its only home now (a static segment ranks above :subsection).
  { path: 'settings/certificates/consumers', element: <Navigate to={IDENTITIES_PATH} replace /> },
  // Lot 2: the personal page, out of the settings.
  { path: 'account', element: <AccountPage /> },
];
