// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings Lot 1 — six tabs, each section under the right one; Technitium out of Certificates; image/Prometheus out of General. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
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
vi.mock('./settings/AccountTab', () => stub('account'));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
// VPN module off: the tab list must stay exactly the historical eight.
const features = vi.hoisted(() => ({ ready: true, vpn: false, delegation: false, masterHa: false }));
vi.mock('../hooks/useFeatures', () => ({ useFeatures: () => features }));
vi.mock('../eeModules', () => ({ eeLazy: (_m: string, name: string) => () => <div data-testid={`ee-${name}`} /> })); // lot UI-4a: the Pro screens stubbed by name

const tab = (key: string) => screen.getByRole('button', { name: `settings:tabs.${key}` });

describe('Settings composition', () => {
  it('nine themed tabs in order (night lot 3: + Advanced); General has nothing but its own tab', () => {
    render(<MemoryRouter><Settings /></MemoryRouter>);
    expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual(['general', 'auth', 'certificates', 'dns', 'containers', 'monitoring', 'data', 'advanced', 'account'].map(k => `settings:tabs.${k}`));
    expect(screen.getByTestId('general')).toBeInTheDocument();
    expect(screen.queryByTestId('traefik-image')).toBeNull();
    expect(screen.queryByTestId('prometheus')).toBeNull();
  });

  it('Certificates = ACME + the cert-manager (lot CM); DNS = Technitium settings + split-DNS surveillance + Technitium link', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><Settings /></MemoryRouter>);
    await user.click(tab('certificates'));
    expect(screen.getByTestId('acme')).toBeInTheDocument();
    expect(screen.getByTestId('cert-manager')).toBeInTheDocument();
    expect(screen.getByTestId('maintenance-certs')).toBeInTheDocument(); // Lot 4: sweep settings live with the certificates
    expect(screen.queryByTestId('master-tls')).toBeNull(); // night lot 3: demoted to Advanced
    expect(screen.queryByTestId('dns-settings')).toBeNull();
    expect(screen.queryByTestId('maintenance-localDns')).toBeNull();
    expect(screen.queryByTestId('local-zones')).toBeNull();
    await user.click(tab('dns'));
    expect(screen.getByTestId('dns-settings')).toBeInTheDocument();
    expect(screen.getByTestId('maintenance-localDns')).toBeInTheDocument();
    expect(screen.getByTestId('local-zones')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /dnsTab\.technitiumUi/ })).toHaveAttribute('href', expect.stringContaining(':23080'));
    expect(screen.queryByTestId('acme')).toBeNull();
    expect(screen.queryByTestId('cert-manager')).toBeNull();
  });

  it('themed tabs: Data = import/export + snapshots + backups/logs; Auth = Keycloak + emergency; Containers = updates + image; Monitoring = Prometheus + Globalping + health', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><Settings /></MemoryRouter>);
    await user.click(tab('data'));
    for (const id of ['import-export', 'snapshots', 'maintenance-backups+logs']) expect(screen.getByTestId(id)).toBeInTheDocument();
    await user.click(tab('auth'));
    for (const id of ['keycloak', 'maintenance-emergency']) expect(screen.getByTestId(id)).toBeInTheDocument();
    await user.click(tab('containers'));
    for (const id of ['container-updates', 'traefik-image']) expect(screen.getByTestId(id)).toBeInTheDocument();
    expect(screen.queryByTestId('prometheus')).toBeNull();
    await user.click(tab('monitoring'));
    for (const id of ['prometheus', 'globalping', 'maintenance-health']) expect(screen.getByTestId(id)).toBeInTheDocument();
    await user.click(tab('account'));
    expect(screen.getByTestId('account')).toBeInTheDocument();
  });

  it('lot UI-4a: the certificate consumers (Pro) appear in Certificates only while delegation is enabled', async () => {
    const user = userEvent.setup();
    const first = render(<MemoryRouter><Settings /></MemoryRouter>);
    await user.click(tab('certificates'));
    expect(screen.queryByTestId('ee-CertConsumersSection')).toBeNull();
    first.unmount();
    features.delegation = true;
    render(<MemoryRouter><Settings /></MemoryRouter>);
    await user.click(tab('certificates'));
    expect(await screen.findByTestId('ee-CertConsumersSection')).toBeInTheDocument();
    expect(screen.queryByTestId('ee-HaStatusSection')).toBeNull();
    features.delegation = false;
  });

  it('night lot 3: Advanced = the Master TLS source switch (demoted, still there) + the HA state (Pro) only when the edition carries Master HA', async () => {
    const user = userEvent.setup();
    const first = render(<MemoryRouter><Settings /></MemoryRouter>);
    await user.click(tab('advanced'));
    expect(screen.getByTestId('master-tls')).toBeInTheDocument();
    expect(screen.queryByTestId('ee-HaStatusSection')).toBeNull();
    first.unmount();
    features.masterHa = true;
    render(<MemoryRouter initialEntries={['/settings?tab=advanced']}><Settings /></MemoryRouter>);
    expect(await screen.findByTestId('ee-HaStatusSection')).toBeInTheDocument();
    expect(screen.getByTestId('master-tls')).toBeInTheDocument();
    features.masterHa = false;
  });
});
