// SPDX-License-Identifier: AGPL-3.0-or-later
/** The VPN tab exists only when the server reports the opt-in feature (VPN_ENABLED). */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const status = vi.hoisted(() => ({ data: undefined as undefined | { features?: { vpn?: boolean } } }));
vi.mock('../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: !!status.data?.features?.vpn }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
for (const m of ['GeneralTab', 'AcmeSection', 'ContainerUpdatesSection', 'ImportExportSection', 'SnapshotsSection', 'DnsSettingsSection', 'MaintenanceSection',
  'LocalZonesSection', 'TraefikImageSection', 'PrometheusSdSection', 'KeycloakSection', 'GlobalpingSection', 'AccountTab']) {
  vi.doMock(`./settings/${m}`, () => ({ default: () => null }));
}
vi.mock('../eeModules', () => ({ eeLazy: () => () => <div>vpn-section</div>, isEeAvailable: () => true }));

const { default: Settings } = await import('./Settings');
const renderAt = (url = '/settings') => render(<MemoryRouter initialEntries={[url]}><Settings /></MemoryRouter>);

describe('Settings — VPN tab gate', () => {
  it('feature off (or unknown): no VPN tab', () => {
    status.data = { features: { vpn: false } };
    const a = renderAt(); expect(screen.queryByRole('button', { name: /settings:tabs.vpn/ })).toBeNull(); a.unmount();
    status.data = undefined;
    renderAt('/settings?tab=vpn'); expect(screen.queryByText('vpn-section')).toBeNull();
  });
  it('feature on: VPN tab present and its lazy section renders', async () => {
    status.data = { features: { vpn: true } };
    renderAt('/settings?tab=vpn');
    expect(screen.getByRole('button', { name: /settings:tabs.vpn/ })).toBeInTheDocument();
    expect(await screen.findByText('vpn-section')).toBeInTheDocument();
  });
});
