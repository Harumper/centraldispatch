// SPDX-License-Identifier: AGPL-3.0-or-later
/** T3 — « View the TLS transit » from a domain view of the canvas: to the domain's Certificate tab; not for a client. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ReactFlowProvider } from 'reactflow';
import CanvasToolbar from './CanvasToolbar';

const role = vi.hoisted(() => ({ value: 'ADMIN' }));
vi.mock('../../stores/authStore', () => ({ useAuthStore: (sel: (s: unknown) => unknown) => sel({ user: { role: role.value } }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const props = (selectedDomain: string) => ({
  selectedDomain, setSelectedDomain: () => {}, domains: [{ id: 'd1', name: 'example.net' }] as never, showInternet: true, setShowInternet: () => {},
  pendingChanges: undefined, applyAllChanges: { mutate: () => {}, isPending: false } as never, onRefresh: () => {},
  legendOpen: false, onToggleLegend: () => {}, certLayerOn: false, onToggleCertLayer: () => {},
});
const renderAt = (selectedDomain: string) => render(<MemoryRouter><ReactFlowProvider><CanvasToolbar {...props(selectedDomain)} /></ReactFlowProvider></MemoryRouter>);

describe('CanvasToolbar — view the TLS transit', () => {
  it('domain view: a link to the domain\'s Certificate tab, its transit section', () => {
    renderAt('d1');
    expect(screen.getByTestId('canvas-transit-link')).toHaveAttribute('href', '/certificates/domain/d1?tab=diagnostic#transit-tls');
  });
  it('global view: no link; a client (no domain page): none either', () => {
    const a = renderAt('global');
    expect(screen.queryByTestId('canvas-transit-link')).toBeNull();
    a.unmount();
    role.value = 'CLIENT';
    renderAt('d1');
    expect(screen.queryByTestId('canvas-transit-link')).toBeNull();
    role.value = 'ADMIN';
  });
});
