// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lots NAV-1, IA-3a, R4 — the machine identities are TLS operations: a TLS / SSL tab (`?view=identities`), a CORE shell of
 * the certificate agents' section (agent module; lot R4: the DNS-01 broker's clients are gone with the broker). It shows
 * for an ADMIN or an OPERATOR (lot T6c) with the module ON and its Pro code PRESENT. A viewer, a client, no module — or
 * the core edition — never get the tab: it is ABSENT, not empty. Client delegation alone no longer opens it.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Layout from '../../components/Layout';
import { identitySections, identitiesTabVisible } from '../../lib/clientNav';

const st = vi.hoisted(() => ({ role: 'ADMIN', features: { agent: true, delegation: false }, ee: { agent: true, delegation: true } as Record<string, boolean> }));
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
vi.mock('../../eeModules', () => ({ isEeAvailable: (m: string) => st.ee[m], eeLazy: (_m: string, name: string) => () => <div data-testid={`ee-${name}`} /> }));
vi.mock('./TlsDomains', () => ({ default: () => <div data-testid="tls-domains" /> }));
vi.mock('./CertInventory', () => ({ default: () => <div data-testid="tls-inventory" /> }));
const { default: Certificates } = await import('./Certificates');

const tls = (url = '/certificates') => render(<MemoryRouter initialEntries={[url]}><Routes><Route path="/certificates" element={<Certificates />} /></Routes></MemoryRouter>);

describe('machine identities — a TLS / SSL tab, no menu entry', () => {
  beforeEach(() => { st.role = 'ADMIN'; st.features = { agent: true, delegation: false }; st.ee = { agent: true, delegation: true }; });

  it('the main navigation has no « Machine identities » entry any more', () => {
    render(<MemoryRouter initialEntries={['/domains']}><Routes><Route path="/" element={<Layout />}><Route path="*" element={null} /></Route></Routes></MemoryRouter>);
    expect(document.querySelector('[data-tour="nav-agents"]')).toBeNull();
    expect(document.querySelector('[data-tour="nav-certificates"]')).not.toBeNull();
  });

  it('the agents\' section only (lot R4: no broker section, even with client delegation on)', async () => {
    st.features = { agent: true, delegation: true };
    tls('/certificates?view=identities');
    expect(screen.getByTestId('tls-view-identities')).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByTestId('ee-AgentIdentities')).toBeInTheDocument();
    expect(screen.queryByTestId('ee-CertConsumersSection')).toBeNull();
    expect(screen.getByTestId('identities-intro')).toHaveTextContent('identities.subtitle');
  });

  it('a viewer, a client, no module, a module without its Pro code, the core edition: NO tab — ?view=identities falls back to « By domain »', () => {
    const cases: Array<() => void> = [
      () => { st.role = 'CLIENT'; }, () => { st.role = 'VIEWER'; },
      () => { st.features = { agent: false, delegation: false }; },
      () => { st.features = { agent: false, delegation: true }; st.ee = { agent: false, delegation: true }; }, // lot R4: client delegation alone opens nothing
      () => { st.ee = { agent: false, delegation: true }; }, // the agent module on, its code absent
      () => { st.features = { agent: true, delegation: true }; st.ee = { agent: false, delegation: false }; }, // core edition
    ];
    for (const set of cases) {
      st.role = 'ADMIN'; st.features = { agent: true, delegation: false }; st.ee = { agent: true, delegation: true }; set();
      const { unmount } = tls('/certificates?view=identities');
      expect(screen.queryByTestId('tls-view-identities')).toBeNull();
      expect(screen.getByTestId('tls-domains')).toBeInTheDocument();
      expect(screen.queryByTestId('identities-view')).toBeNull();
      unmount();
    }
  });

  it('the rule itself: admin or operator (T6c) + agent module + Pro code; the tab when the section exists', () => {
    const code = { agent: true };
    expect(identitySections('ADMIN', { agent: true }, code)).toEqual({ agents: true });
    expect(identitySections('OPERATOR', { agent: true }, code)).toEqual({ agents: true }); // lot T6c: its agents (server-filtered)
    expect(identitySections('VIEWER', { agent: true }, code)).toEqual({ agents: false });
    expect(identitySections('ADMIN', { agent: false }, code)).toEqual({ agents: false });
    expect(identitiesTabVisible(identitySections('ADMIN', { agent: true }, { agent: false }))).toBe(false); // core edition
    expect(identitiesTabVisible(identitySections(undefined, { agent: true }, code))).toBe(false);
  });
});
