// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings — each section under the right sub-route (refonte lot 1: `/settings/<key>`, contents unchanged);
 * Technitium out of Certificates; image/Prometheus out of General.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Settings from './Settings';

const { stub } = vi.hoisted(() => ({ stub: (id: string) => ({ default: () => <div data-testid={id} /> }) }));
vi.mock('./settings/GeneralTab', () => stub('general'));
vi.mock('./settings/AcmeSection', () => stub('acme'));
vi.mock('./settings/certManager/CertManagerSection', () => stub('cert-manager'));
vi.mock('./settings/certManager/MasterTlsPanel', () => stub('master-tls'));
vi.mock('./settings/DnsSettingsSection', () => stub('dns-settings'));
vi.mock('./settings/LocalZonesSection', () => stub('local-zones'));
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

const renderAt = (url: string) => render(
  <MemoryRouter initialEntries={[url]}>
    <Routes><Route path="/settings" element={<Settings />} /><Route path="/settings/:section" element={<Settings />} /></Routes>
  </MemoryRouter>,
);
const present = (...ids: string[]) => { for (const id of ids) expect(screen.getByTestId(id)).toBeInTheDocument(); };
const absent = (...ids: string[]) => { for (const id of ids) expect(screen.queryByTestId(id)).toBeNull(); };

describe('Settings composition', () => {
  it('no horizontal tabs any more; the section title names the section; General has nothing but its own content', () => {
    renderAt('/settings/general');
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.getByTestId('settings-section-title')).toHaveTextContent('settings:tabs.general');
    present('general');
    absent('traefik-image', 'prometheus');
  });

  it('Certificates = ACME + the cert-manager (lot CM) + the Master TLS source (refonte lot 3); DNS = Technitium settings + split-DNS surveillance + Technitium link', () => {
    const a = renderAt('/settings/certificates');
    present('acme', 'cert-manager', 'maintenance-certs', 'master-tls'); // Lot 4: sweep settings live with the certificates
    absent('dns-settings', 'maintenance-localDns', 'local-zones');
    a.unmount();
    renderAt('/settings/dns');
    present('dns-settings', 'maintenance-localDns', 'local-zones');
    expect(screen.getByRole('link', { name: /dnsTab\.technitiumUi/ })).toHaveAttribute('href', expect.stringContaining(':23080'));
    absent('acme', 'cert-manager');
  });

  it.each([
    ['data', ['import-export', 'snapshots', 'maintenance-backups+logs']],
    ['auth', ['keycloak', 'maintenance-emergency']],
    ['containers', ['container-updates', 'traefik-image']],
    ['monitoring', ['prometheus', 'globalping', 'maintenance-health']],
  ])('themed section %s renders exactly its historical content', (section, ids) => {
    renderAt(`/settings/${section}`);
    present(...ids);
    if (section === 'containers') absent('prometheus');
  });

  it('lot UI-4a: the certificate consumers (Pro) appear in Certificates only while delegation is enabled', async () => {
    const first = renderAt('/settings/certificates');
    absent('ee-CertConsumersSection');
    first.unmount();
    features.delegation = true;
    renderAt('/settings/certificates');
    expect(await screen.findByTestId('ee-CertConsumersSection')).toBeInTheDocument();
    absent('ee-HaStatusSection');
    features.delegation = false;
  });

  it('refonte lot 3: Advanced = a pointer to the Master TLS source (now in Certificates) + the HA state (Pro) only when the edition carries Master HA', async () => {
    const first = renderAt('/settings/advanced');
    absent('master-tls', 'ee-HaStatusSection');
    expect(screen.getByTestId('advanced-master-tls-moved')).toHaveAttribute('href', '/settings/certificates#cert-masterTls');
    first.unmount();
    features.masterHa = true;
    renderAt('/settings/advanced');
    expect(await screen.findByTestId('ee-HaStatusSection')).toBeInTheDocument();
    absent('master-tls');
    features.masterHa = false;
  });
});
