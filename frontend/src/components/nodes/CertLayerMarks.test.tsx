// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-3a — the certificate layer on a domain block: nothing while it is off; on, the key location
 * without any selection (CD central / the Dispatcher isolated), where TLS ends, the handover pill when
 * wish ≠ now, a failing renewal. The existing CertStateBadge (the daily scan) stays.
 */
import '../../i18n';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ReactFlowProvider } from 'reactflow';
import type { NodeProps } from 'reactflow';
import DomainBlockNode from './DomainBlockNode';
import { CertLayerContext, type CertLayer } from '../../pages/canvas/certLayer';

type Data = Parameters<typeof DomainBlockNode>[0]['data'];
const base = { id: 'd1', name: 'shop.example.net', certificateType: 'LETSENCRYPT', serviceCount: 1, onlineCount: 1, offlineCount: 0, routeCount: 1 } as Data;
const props = (data: Partial<Data>): NodeProps<Data> => ({ id: 'n', data: { ...base, ...data } as Data, selected: false, type: 'domainBlockNode', isConnectable: false, xPos: 0, yPos: 0, zIndex: 0, dragging: false });
const on = (over: Partial<CertLayer> = {}): CertLayer => ({ on: true, masterTlsSource: 'CD_FILES', failing: new Set(), ...over });
const renderNode = (data: Partial<Data>, layer: CertLayer) => render(
  <MemoryRouter><ReactFlowProvider><CertLayerContext.Provider value={layer}><DomainBlockNode {...props(data)} /></CertLayerContext.Provider></ReactFlowProvider></MemoryRouter>, // T4: the domain lock navigates
);

describe('the certificate layer on a domain block (lot UI-3a)', () => {
  it('off: no mark — the scan\'s badge is still there', () => {
    renderNode({ certCheckStatus: 'EXPIRING', certNotAfter: new Date(Date.now() + 5 * 86_400_000).toISOString() }, { on: false, masterTlsSource: null, failing: new Set() });
    expect(screen.queryByTestId('cert-layer-marks')).toBeNull();
    expect(screen.getByText(/expir/i)).toBeInTheDocument();
  });
  it('ends at the Master in files mode: CD holds the key — no key mark (shown by exception), « TLS: Master » still said', () => {
    renderNode({ tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER' }, on());
    expect(screen.getByTestId('cert-layer-marks')).toBeInTheDocument();
    expect(screen.queryByTestId('cert-key-holder')).toBeNull();
    expect(screen.getByTestId('cert-terminates')).toHaveTextContent('TLS: Master');
    expect(screen.queryByTestId('cert-handover')).toBeNull();
  });
  it('the exception, Master side: the Master on its own Traefik ACME → « Key: Master » is shown', () => {
    renderNode({ tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER' }, on({ masterTlsSource: 'TRAEFIK_ACME' }));
    expect(screen.getByTestId('cert-key-holder')).toHaveTextContent('Key: Master');
    expect(screen.getByTestId('cert-key-holder')).toHaveAttribute('data-holder', 'MASTER_ACME');
  });
  it('a CENTRAL Dispatcher: CD holds the key → no key mark either, « TLS: Dispatcher »', () => {
    renderNode({ tlsTermination: 'DISPATCHER', tlsTerminationActive: 'DISPATCHER', dispatcherCustody: 'CENTRAL' }, on());
    expect(screen.queryByTestId('cert-key-holder')).toBeNull();
    expect(screen.getByTestId('cert-terminates')).toHaveTextContent('TLS: Dispatcher');
  });
  it('the exception, Dispatcher side: an isolated Dispatcher → « Key: Dispatcher » is shown, the key never transits', () => {
    renderNode({ tlsTermination: 'DISPATCHER', tlsTerminationActive: 'DISPATCHER', dispatcherCustody: 'ISOLATED' }, on());
    expect(screen.getByTestId('cert-key-holder')).toHaveTextContent('Key: Dispatcher');
    expect(screen.getByTestId('cert-key-holder')).toHaveAttribute('title', expect.stringContaining('never transits'));
    expect(screen.getByTestId('cert-terminates')).toHaveTextContent('TLS: Dispatcher');
  });
  it('a handover (wish ≠ now): its pill, TLS still on the Master; a failing renewal flagged', () => {
    renderNode({ tlsTermination: 'DISPATCHER', tlsTerminationActive: 'MASTER', dispatcherCustody: 'ISOLATED' }, on({ failing: new Set(['d1']) }));
    expect(screen.getByTestId('cert-handover')).toHaveTextContent('Handover in progress');
    expect(screen.getByTestId('cert-handover')).toHaveAttribute('title', expect.stringContaining('TLS still ends on TLS: Master'));
    expect(screen.getByTestId('cert-terminates')).toHaveTextContent('TLS: Master');
    expect(screen.getByTestId('cert-renewal-failing')).toHaveTextContent('Renewal failing');
  });
});
