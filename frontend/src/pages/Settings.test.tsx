// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings — each section under the right sub-route (refonte lot 1: `/settings/<key>`, contents unchanged);
 * Technitium out of Certificates; image/Prometheus out of General.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import Settings from './Settings';
import CertificatesSection from './settings/CertificatesSection';

const { stub } = vi.hoisted(() => ({ stub: (id: string) => ({ default: () => <div data-testid={id} /> }) }));
vi.mock('./settings/GeneralTab', () => stub('general'));
vi.mock('./settings/AcmeSection', () => stub('acme'));
vi.mock('./settings/certManager/CertManagerSection', () => stub('cert-manager'));
vi.mock('./settings/certManager/MasterTlsPanel', () => stub('master-tls'));
vi.mock('./settings/DnsCredentialsEntry', () => stub('dns-credentials-entry'));
vi.mock('./settings/DnsSettingsSection', () => stub('dns-settings'));
vi.mock('./settings/LocalZonesSection', () => stub('local-zones'));
vi.mock('./settings/LocalDnsMonitoringSection', () => stub('local-dns-monitoring'));
vi.mock('./settings/MaintenanceSection', () => ({ default: ({ groups }: { groups?: string[] }) => <div data-testid={`maintenance-${(groups ?? []).join('+')}`} /> }));
vi.mock('./settings/ContainerUpdatesSection', () => stub('container-updates'));
vi.mock('./settings/TraefikImageSection', () => stub('traefik-image'));
vi.mock('./settings/PrometheusSdSection', () => stub('prometheus'));
vi.mock('./settings/KeycloakSection', () => stub('keycloak'));
vi.mock('./settings/GlobalpingSection', () => stub('globalping'));
vi.mock('./settings/ImportExportSection', () => stub('import-export'));
vi.mock('./settings/SnapshotsSection', () => stub('snapshots'));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
const features = vi.hoisted(() => ({ ready: true, vpn: false, delegation: false, masterHa: false }));
vi.mock('../hooks/useFeatures', () => ({ useFeatures: () => features }));
vi.mock('../eeModules', () => ({ eeLazy: (_m: string, name: string) => () => <div data-testid={`ee-${name}`} /> })); // lot UI-4a: the Pro screens stubbed by name

function Where() { const l = useLocation(); return <div data-testid="where">{l.pathname + l.search}</div>; }
const renderAt = (url: string) => render(
  <MemoryRouter initialEntries={[url]}>
    <Routes>
      <Route path="/settings" element={<Settings />} /><Route path="/settings/:section" element={<Settings />} />
      <Route path="/settings/:section/:subsection" element={<Settings />} />
    </Routes>
  </MemoryRouter>,
);
const present = (...ids: string[]) => { for (const id of ids) expect(screen.getByTestId(id)).toBeInTheDocument(); };
const absent = (...ids: string[]) => { for (const id of ids) expect(screen.queryByTestId(id)).toBeNull(); };
const ALL = ['general', 'container-updates', 'traefik-image', 'acme', 'cert-manager', 'master-tls', 'maintenance-certs', 'dns-settings', 'local-zones',
  'local-dns-monitoring', 'import-export', 'snapshots', 'maintenance-backups+logs', 'keycloak', 'prometheus', 'ee-HaStatusSection', 'ee-CertConsumersSection'];
/** Exactly these panels, none of the others: one SHORT view per sub-section. */
const only = (...ids: string[]) => { present(...ids); absent(...ALL.filter((id) => !ids.includes(id))); };

describe('Settings composition — one short view per sub-section', () => {
  it('no tabs; entering a section opens its first sub-section; the title names the sub-section under its section', async () => {
    renderAt('/settings/system');
    expect(await screen.findByTestId('settings-section-title')).toHaveTextContent('settings:subsections.system.overview');
    // Settings socle: no breadcrumb any more — the H1 and its subtitle
    expect(screen.queryByTestId('settings-breadcrumb')).toBeNull();
    expect(screen.getByTestId('settings-section-subtitle')).toHaveTextContent('settings:subtitles.system.overview');
    expect(screen.queryAllByRole('button')).toEqual([]);
    only('general');
  });

  it.each([
    ['system/overview', ['general']],
    ['system/updates', ['container-updates']],
    ['system/traefik-image', ['traefik-image']],
    ['dns/server', ['dns-settings']],
    ['dns/local-zones', ['local-zones', 'local-dns-monitoring']], // settings socle: the monitoring block on its own save bar
    ['data/import-export', ['import-export']],
    ['data/snapshots', ['snapshots']],
    ['data/backups', ['maintenance-backups+logs']],
  ])('/settings/%s shows only its panels', (path, ids) => {
    renderAt(`/settings/${path}`);
    only(...ids);
  });

  // Maison TLS: Certificates' views are shown by the TLS home (TlsSettings renders this same CertificatesSection).
  it.each([
    ['emission', ['acme']],
    ['engine', ['cert-manager']],
    ['master-tls', ['master-tls']],
    ['monitoring', ['maintenance-certs+backendProbe']], // + the backend TLS probe (Track 2 brique 2-bis)
  ])('Certificates › %s (CertificatesSection) shows only its panels', (sub, ids) => {
    render(<CertificatesSection subsection={sub} />);
    only(...ids);
  });

  it('maison TLS: /settings/certificates/<sub> leads to the TLS home\'s Settings view, its sub-section kept', () => {
    render(
      <MemoryRouter initialEntries={['/settings/certificates/engine']}>
        <Routes>
          <Route path="/settings/:section/:subsection" element={<Settings />} />
          <Route path="/certificates" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId('where')).toHaveTextContent('/certificates?view=settings&sub=engine');
  });

  it('DNS server: its panel only (the Technitium UI link now sits in its Resolution section — DnsSettingsSection.test)', () => {
    renderAt('/settings/dns/server');
    expect(screen.getByTestId('dns-settings')).toBeInTheDocument();
  });

  it.each([
    ['auth', ['keycloak', 'maintenance-emergency', 'access-users-link']],
    ['monitoring', ['prometheus', 'globalping', 'maintenance-health']],
  ])('short section %s stays one view with its historical content', (section, ids) => {
    renderAt(`/settings/${section}`);
    present(...ids);
    if (section === 'auth') expect(screen.getByTestId('access-users-link').querySelector('a')).toHaveAttribute('href', '/users');
  });

  it('gating per sub-section: Consumers (delegation) and HA (masterHa) only with their Pro module', async () => {
    features.delegation = true; features.masterHa = true;
    const a = render(<CertificatesSection subsection="consumers" />);
    expect(await screen.findByTestId('ee-CertConsumersSection')).toBeInTheDocument();
    a.unmount();
    renderAt('/settings/system/ha');
    expect(await screen.findByTestId('ee-HaStatusSection')).toBeInTheDocument();
    features.delegation = false; features.masterHa = false;
  });
});
