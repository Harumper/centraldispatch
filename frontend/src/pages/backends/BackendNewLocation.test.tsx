// SPDX-License-Identifier: AGPL-3.0-or-later
/** VPN L3 — the backend wizard: LAN only when the VPN module is off; LAN / off-LAN choice when on. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../i18n';
import BackendNew from './BackendNew';

const features = vi.hoisted(() => ({ vpn: false }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: features.vpn }) }));
vi.mock('../../modules/vpn/OffLanBackendForm', () => ({ default: () => <div>offlan-module-form</div> }));

const renderIt = () => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><BackendNew /></MemoryRouter></QueryClientProvider>);

describe('BackendNew — location choice', () => {
  it('VPN off: no choice, the historical LAN form only (host field present)', async () => {
    await i18n.changeLanguage('en'); features.vpn = false; sessionStorage.clear();
    renderIt();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getByLabelText(/Host/)).toBeInTheDocument();
  });
  it('VPN on: two cards; « outside the local network » swaps in the module form', async () => {
    await i18n.changeLanguage('fr'); features.vpn = true; sessionStorage.clear();
    renderIt();
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.textContent)).toEqual([expect.stringContaining('Backend sur le réseau local'), expect.stringContaining('Backend hors réseau local (via VPN)')]);
    expect(radios[0]).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(radios[1]);
    expect(await screen.findByText('offlan-module-form')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Hôte/)).toBeNull();
  });
});
