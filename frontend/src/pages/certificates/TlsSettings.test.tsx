// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS C3 — the TLS settings in the TLS home are Settings → Certificates' OWN views (CertificatesSection, the
 * same components and routes), per sub-section; shown to whoever sees Settings, not to a client nor a scoped account.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useAuthStore } from '../../stores/authStore';
import Certificates from './Certificates';

const section = vi.hoisted(() => vi.fn());
vi.mock('../settings/CertificatesSection', () => ({ default: (p: { subsection?: string }) => { section(p.subsection); return <div data-testid="cert-section">{p.subsection}</div>; } }));
vi.mock('./TlsDomains', () => ({ default: () => <div data-testid="tls-domains" /> }));
vi.mock('./CertInventory', () => ({ default: () => <div data-testid="cert-inventory" /> }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, delegation: false, agent: false, masterHa: false }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));

function Where() { const l = useLocation(); return <p data-testid="where">{l.search}</p>; }
const renderAt = (url: string) => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[url]}><Routes><Route path="/certificates" element={<><Certificates /><Where /></>} /></Routes></MemoryRouter></QueryClientProvider>);
const asRole = (role: string, scoped = false) => useAuthStore.setState({ user: { id: 'u', username: 'x', role, scoped, permissions: [] } as never, isAuthenticated: true, isLoading: false });

describe('TLS settings in the TLS home', () => {
  beforeEach(() => { section.mockClear(); asRole('ADMIN'); });

  it('« Settings » shows Settings → Certificates\' own views, sub-section by sub-section (Emission first)', () => {
    renderAt('/certificates?view=settings');
    expect(screen.getByTestId('tls-settings')).toBeInTheDocument();
    expect(section).toHaveBeenLastCalledWith('emission');
    expect(['emission', 'engine', 'master-tls', 'monitoring'].every((k) => screen.getByTestId(`tls-settings-${k}`))).toBe(true);
    expect(screen.queryByTestId('tls-settings-consumers')).toBeNull(); // Pro only (delegation)
    fireEvent.click(screen.getByTestId('tls-settings-monitoring'));
    expect(section).toHaveBeenLastCalledWith('monitoring');
    expect(screen.getByTestId('where')).toHaveTextContent('view=settings&sub=monitoring');
    renderAt('/certificates?view=settings&sub=master-tls');
    expect(section).toHaveBeenLastCalledWith('master-tls');
  });

  it('a Pro sub-section asked without its module (Settings → Certificates › Consumers, redirected) → its first view', () => {
    renderAt('/certificates?view=settings&sub=consumers');
    expect(section).toHaveBeenLastCalledWith('emission');
  });

  it('a client or a scoped account: no « Settings » view (asked for it → the domain view)', () => {
    for (const [role, scoped] of [['CLIENT', false], ['OPERATOR', true]] as const) {
      asRole(role, scoped);
      const { unmount } = renderAt('/certificates?view=settings');
      expect(screen.queryByTestId('tls-view-settings')).toBeNull();
      expect(screen.queryByTestId('tls-settings')).toBeNull();
      expect(screen.getByTestId('tls-domains')).toBeInTheDocument();
      unmount();
    }
  });
});
