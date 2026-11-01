// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lots NAV-1, IA-3a — the machine identities are TLS operations: a TLS / SSL tab (`?view=identities`), a CORE shell of two
 * Pro sections each its own module — the certificate agents (agent), the DNS-01 broker's clients (client delegation).
 * A section shows for an ADMIN with its module ON and its Pro code PRESENT; the tab exists when one section does. An
 * operator, a viewer, no module — or the core edition (no Pro code at all) — never get the tab: it is ABSENT, not empty.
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

  it('sections per module: agent only → the agents\' section; client delegation only (even without the agent\'s code) → the broker\'s; both → both, in order', async () => {
    const shown = () => ['ee-AgentIdentities', 'ee-CertConsumersSection'].filter((id) => screen.queryByTestId(id));
    let r = tls('/certificates?view=identities');
    expect(screen.getByTestId('tls-view-identities')).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByTestId('ee-AgentIdentities')).toBeInTheDocument();
    expect(shown()).toEqual(['ee-AgentIdentities']);
    expect(screen.getByTestId('identities-intro')).toHaveTextContent('identities.subtitleAgents');
    r.unmount();
    st.features = { agent: false, delegation: true }; st.ee = { agent: false, delegation: true };
    r = tls('/certificates?view=identities');
    expect(await screen.findByTestId('ee-CertConsumersSection')).toBeInTheDocument();
    expect(shown()).toEqual(['ee-CertConsumersSection']);
    expect(screen.getByTestId('identities-intro')).toHaveTextContent('identities.subtitleBroker'); // never an intro promising the agents
    r.unmount();
    st.features = { agent: true, delegation: true }; st.ee = { agent: true, delegation: true };
    tls('/certificates?view=identities');
    await screen.findByTestId('ee-CertConsumersSection');
    expect(shown()).toEqual(['ee-AgentIdentities', 'ee-CertConsumersSection']);
  });

  it('a viewer, a client, no module, a module without its Pro code, the core edition: NO tab — ?view=identities falls back to « By domain »', () => {
    const cases: Array<() => void> = [
      () => { st.role = 'CLIENT'; }, () => { st.role = 'VIEWER'; },
      () => { st.features = { agent: false, delegation: false }; },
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

  it('the rule itself: admin (agents: or operator, T6c) + module + Pro code, per section; the tab when one section exists', () => {
    const code = { agent: true, delegation: true };
    expect(identitySections('ADMIN', { agent: true, delegation: false }, code)).toEqual({ agents: true, broker: false });
    expect(identitySections('ADMIN', { agent: false, delegation: true }, { agent: false, delegation: true })).toEqual({ agents: false, broker: true });
    expect(identitySections('OPERATOR', { agent: true, delegation: true }, code)).toEqual({ agents: true, broker: false }); // lot T6c: its agents (server-filtered), never the broker's clients
    expect(identitySections('VIEWER', { agent: true, delegation: true }, code)).toEqual({ agents: false, broker: false });
    expect(identitiesTabVisible(identitySections('ADMIN', { agent: true, delegation: true }, { agent: false, delegation: false }))).toBe(false); // core edition
    expect(identitiesTabVisible(identitySections(undefined, { agent: true, delegation: true }, code))).toBe(false);
  });
});
