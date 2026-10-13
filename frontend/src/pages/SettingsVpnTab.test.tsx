// SPDX-License-Identifier: AGPL-3.0-or-later
/** The VPN section exists only when the server reports the opt-in feature (VPN_ENABLED). */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const status = vi.hoisted(() => ({ data: undefined as undefined | { features?: { vpn?: boolean } } }));
vi.mock('../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: !!status.data?.features?.vpn }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
for (const m of ['GeneralTab', 'AcmeSection', 'ContainerUpdatesSection', 'ImportExportSection', 'SnapshotsSection', 'DnsSettingsSection', 'MaintenanceSection',
  'LocalZonesSection', 'TraefikImageSection', 'PrometheusSdSection', 'KeycloakSection', 'GlobalpingSection', 'AccountTab']) {
  vi.doMock(`./settings/${m}`, () => ({ default: () => null }));
}
vi.mock('../eeModules', () => ({ eeLazy: () => () => <div>vpn-section</div>, isEeAvailable: () => true }));

const { default: Settings } = await import('./Settings');
const { default: SettingsSidebarNav } = await import('../components/SettingsSidebarNav');
const renderAt = (url: string) => render(
  <MemoryRouter initialEntries={[url]}>
    <SettingsSidebarNav />
    <Routes><Route path="/settings" element={<Settings />} /><Route path="/settings/:section" element={<Settings />} /></Routes>
  </MemoryRouter>,
);

describe('Settings — VPN section gate', () => {
  it('feature off (or unknown): no VPN entry in the sidebar, nothing rendered on the deep link', () => {
    status.data = { features: { vpn: false } };
    const a = renderAt('/settings/general'); expect(screen.queryByTestId('settings-nav-vpn')).toBeNull(); a.unmount();
    status.data = undefined;
    renderAt('/settings?tab=vpn'); expect(screen.queryByText('vpn-section')).toBeNull();
  });
  it('feature on: VPN entry present and its lazy section renders', async () => {
    status.data = { features: { vpn: true } };
    renderAt('/settings?tab=vpn');
    expect(screen.getByTestId('settings-nav-vpn')).toHaveAttribute('href', '/settings/vpn');
    expect(await screen.findByText('vpn-section')).toBeInTheDocument();
  });
});
