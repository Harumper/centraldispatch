// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The TLS home's routes (relative to the app's "/" layout route), in ONE place like the settings' (settingsRoutes):
 * App.tsx renders them, and the settings deep-link tests mount them too — Settings → Certificates now leads here
 * (`/certificates?view=settings`), so a redirect into the TLS home must land on a real route.
 */
import Certificates from './pages/certificates/Certificates';
import CertificateDetail from './pages/certificates/CertificateDetail';
import TlsDomainDetail from './pages/certificates/TlsDomainDetail';

export const TLS_ROUTES: ReadonlyArray<{ path: string; element: React.ReactElement }> = [
  { path: 'certificates', element: <Certificates /> },
  { path: 'certificates/domain/:id', element: <TlsDomainDetail /> },
  { path: 'certificates/:id', element: <CertificateDetail /> },
];
