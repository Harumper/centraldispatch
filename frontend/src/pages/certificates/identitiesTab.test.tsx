// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot NAV-1 — the machine identities are TLS operations: no top-level menu entry any more, a TLS / SSL tab instead
 * (`?view=identities`), offered to an ADMIN when the agent or delegation module is on and the Pro code is present;
 * an operator, a viewer — or the core edition — never get it, and asking for it falls back to « By domain ».
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Layout from '../../components/Layout';
import { agentsNavVisible } from '../../lib/clientNav';

const st = vi.hoisted(() => ({ role: 'ADMIN', features: { agent: true, delegation: false }, ee: true }));
vi.mock('../../stores/authStore', () => ({
  useAuthStore: (sel?: (s: unknown) => unknown) => {
    const s = { user: { role: st.role, scoped: false, name: 'Ada', email: 'ada@example.test' }, logout: () => {} };
    return sel ? sel(s) : s;
  },
}));
vi.mock('../../hooks/useTopologyEvents', () => ({ useTopologyEvents: () => {} }));
vi.mock('../../onboarding/TourController', () => ({ default: () => null }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, masterHa: false, ...st.features }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
vi.mock('../../eeModules', () => ({ isEeAvailable: () => st.ee, eeLazy: (_m: string, name: string) => () => <div data-testid={`ee-${name}`} /> }));
vi.mock('./TlsDomains', () => ({ default: () => <div data-testid="tls-domains" /> }));
vi.mock('./CertInventory', () => ({ default: () => <div data-testid="tls-inventory" /> }));
const { default: Certificates } = await import('./Certificates');

const tls = (url = '/certificates') => render(<MemoryRouter initialEntries={[url]}><Routes><Route path="/certificates" element={<Certificates />} /></Routes></MemoryRouter>);

describe('machine identities — a TLS / SSL tab, no menu entry', () => {
  beforeEach(() => { st.role = 'ADMIN'; st.features = { agent: true, delegation: false }; st.ee = true; });

  it('the main navigation has no « Machine identities » entry any more', () => {
    render(<MemoryRouter initialEntries={['/domains']}><Routes><Route path="/" element={<Layout />}><Route path="*" element={null} /></Route></Routes></MemoryRouter>);
    expect(document.querySelector('[data-tour="nav-agents"]')).toBeNull();
    expect(document.querySelector('[data-tour="nav-certificates"]')).not.toBeNull();
  });

  it('an admin with the agent (or delegation) module: the third tab, opened by ?view=identities', async () => {
    tls('/certificates?view=identities');
    expect(screen.getByTestId('tls-view-identities')).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByTestId('ee-IdentitiesView')).toBeInTheDocument();
    st.features = { agent: false, delegation: true };
    tls();
    expect(screen.getAllByTestId('tls-view-identities').length).toBeGreaterThan(0);
  });

  it('an operator, a viewer, no module, the core edition: no tab — and ?view=identities falls back to « By domain »', () => {
    const cases: Array<() => void> = [
      () => { st.role = 'OPERATOR'; }, () => { st.role = 'VIEWER'; },
      () => { st.features = { agent: false, delegation: false }; }, () => { st.ee = false; },
    ];
    for (const set of cases) {
      st.role = 'ADMIN'; st.features = { agent: true, delegation: false }; st.ee = true; set();
      const { unmount } = tls('/certificates?view=identities');
      expect(screen.queryByTestId('tls-view-identities')).toBeNull();
      expect(screen.getByTestId('tls-domains')).toBeInTheDocument();
      expect(screen.queryByTestId('ee-IdentitiesView')).toBeNull();
      unmount();
    }
  });

  it('the rule itself', () => {
    expect([agentsNavVisible('ADMIN', { agent: true, delegation: false }), agentsNavVisible('ADMIN', { agent: false, delegation: false }), agentsNavVisible('OPERATOR', { agent: true, delegation: true }), agentsNavVisible(undefined, { agent: true, delegation: true })]).toEqual([true, false, false, false]);
  });
});
