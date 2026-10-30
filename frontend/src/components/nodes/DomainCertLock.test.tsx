// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * T4 — the single, clickable lock of a domain node, layer on OR off: its colour is the certificate's state, a
 * click opens the domain's TLS transit (never the node's window); a client gets the colour, not the link.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import DomainCertLock from './DomainCertLock';
import { CertLayerContext, type CertLayer } from '../../pages/canvas/certLayer';

const role = vi.hoisted(() => ({ value: 'ADMIN' }));
vi.mock('../../stores/authStore', () => ({ useAuthStore: (sel: (s: unknown) => unknown) => sel({ user: { role: role.value } }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));

function Where() { const l = useLocation(); return <div data-testid="where">{l.pathname + l.search + l.hash}</div>; }
const off: CertLayer = { on: false, masterTlsSource: null, failing: new Set() };
const renderLock = (layer: CertLayer, status: string | null = 'OK', onNodeClick = vi.fn()) => {
  render(
    <MemoryRouter initialEntries={['/canvas']}><CertLayerContext.Provider value={layer}>
      <Routes><Route path="*" element={<div onClick={onNodeClick}><DomainCertLock domain={{ id: 'd1', certificateType: 'LETSENCRYPT', certCheckStatus: status as never }} /><Where /></div>} /></Routes>
    </CertLayerContext.Provider></MemoryRouter>,
  );
  return onNodeClick;
};

describe('DomainCertLock', () => {
  it('visible with the layer OFF; a click opens the TLS transit and never the node\'s window', async () => {
    const nodeClick = renderLock(off);
    const lock = screen.getByTestId('domain-cert-lock');
    expect(lock.tagName).toBe('BUTTON');
    expect(lock.dataset.tone).toBe('ok');
    await userEvent.click(lock);
    expect(screen.getByTestId('where')).toHaveTextContent('/certificates/domain/d1?tab=diagnostic#transit-tls');
    expect(nodeClick).not.toHaveBeenCalled();
  });
  it('layer ON: same lock; a failing renewal turns it red', () => {
    renderLock({ ...off, on: true, failing: new Set(['d1']) });
    expect(screen.getByTestId('domain-cert-lock').dataset.tone).toBe('bad');
  });
  it('a client: the colour, no link', () => {
    role.value = 'CLIENT';
    renderLock(off, 'EXPIRING');
    const lock = screen.getByTestId('domain-cert-lock');
    expect([lock.tagName, lock.dataset.tone]).toEqual(['SPAN', 'warn']);
    role.value = 'ADMIN';
  });
});
