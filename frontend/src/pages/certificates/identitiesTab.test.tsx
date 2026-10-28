// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot agent-2 — the Pro « Agents » entry of the main navigation: an ADMIN with the agent or delegation module on sees
 * it (→ /agents); an operator, a viewer, a scoped or client account never does; no module on → no entry.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Layout from './Layout';
import { agentsNavVisible } from '../lib/clientNav';

const st = vi.hoisted(() => ({ role: 'ADMIN', scoped: false, features: { agent: true, delegation: false } }));
vi.mock('../stores/authStore', () => ({
  useAuthStore: (sel?: (s: unknown) => unknown) => {
    const s = { user: { role: st.role, scoped: st.scoped, name: 'Ada', email: 'ada@example.test' }, logout: () => {} };
    return sel ? sel(s) : s;
  },
}));
vi.mock('../hooks/useTopologyEvents', () => ({ useTopologyEvents: () => {} }));
vi.mock('../onboarding/TourController', () => ({ default: () => null }));
vi.mock('../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, masterHa: false, ...st.features }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const entry = () => {
  render(<MemoryRouter initialEntries={['/domains']}><Routes><Route path="/" element={<Layout />}><Route path="*" element={null} /></Route></Routes></MemoryRouter>);
  return document.querySelector('[data-tour="nav-agents"]');
};

describe('main navigation — the agents entry', () => {
  beforeEach(() => { st.role = 'ADMIN'; st.scoped = false; st.features = { agent: true, delegation: false }; });

  it('an admin with the agent module: the entry, to /agents', () => {
    expect(entry()).toHaveAttribute('href', '/agents');
  });

  it('an admin with delegation only (the broker consumers live there): the entry too', () => {
    st.features = { agent: false, delegation: true };
    expect(entry()).not.toBeNull();
  });

  it('never for an operator, a viewer, a scoped or client account; never without a module', () => {
    for (const role of ['OPERATOR', 'VIEWER', 'CLIENT']) { st.role = role; expect(entry()).toBeNull(); document.body.innerHTML = ''; }
    st.role = 'OPERATOR'; st.scoped = true; expect(entry()).toBeNull(); document.body.innerHTML = '';
    st.role = 'ADMIN'; st.scoped = false; st.features = { agent: false, delegation: false }; expect(entry()).toBeNull();
  });

  it('the rule itself', () => {
    expect([agentsNavVisible('ADMIN', { agent: true, delegation: false }), agentsNavVisible('ADMIN', { agent: false, delegation: false }), agentsNavVisible('OPERATOR', { agent: true, delegation: true }), agentsNavVisible(undefined, { agent: true, delegation: true })]).toEqual([true, false, false, false]);
  });
});
