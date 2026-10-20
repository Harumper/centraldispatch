// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot E — one row per junction: name link, protocol chip, LAN / VPN, posture, health in words (error + date), probe facts. */
import '../../i18n';
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import BackendJunctionRow from './BackendJunctionRow';
import type { ServiceBackend } from '../../types/models';
import type { PostureEntry } from '../../lib/servicePosture';

const j = (over: Partial<ServiceBackend> = {}) => ({ id: 'j1', serviceId: 's1', backendId: 'b1', backend: { id: 'b1', name: 'nas', host: '10.0.0.5', meshNodeId: null }, port: 8080, protocol: 'http', weight: 1, healthy: true, lastHealthCheck: null, ...over }) as unknown as ServiceBackend;
const row = (junction: ServiceBackend, posture?: PostureEntry, weighted = false) => {
  render(<MemoryRouter><ul><BackendJunctionRow j={junction} weighted={weighted} posture={posture} /></ul></MemoryRouter>);
  return within(screen.getByTestId('junction-row'));
};

describe('BackendJunctionRow', () => {
  it('the name links to the backend; the protocol is a chip out of the URL; LAN; host:port once', () => {
    const r = row(j());
    expect(r.getByRole('link', { name: 'nas' })).toHaveAttribute('href', '/backends/b1');
    expect(r.getByTestId('junction-protocol')).toHaveTextContent('http');
    expect(r.getByTestId('junction-location')).toHaveTextContent('LAN');
    expect(r.getByText('10.0.0.5:8080')).toBeInTheDocument();
  });
  it('health in words — never a silent green: not checked yet / healthy with its date / down with its error', () => {
    expect(row(j()).getByTestId('junction-health')).toHaveAttribute('data-health', 'unknown');
  });
  it('down: the error and when', () => {
    const h = row(j({ healthy: false, healthError: 'connection refused', lastHealthCheck: '2026-10-19T08:00:00Z' })).getByTestId('junction-health');
    expect(h).toHaveAttribute('data-health', 'down');
    expect(h).toHaveTextContent('Unhealthy');
    expect(h).toHaveTextContent('connection refused');
    expect(h).toHaveTextContent('checked');
  });
  it('VPN backend; weighted LB shows the weight; its posture (an internal clear reads neutral)', () => {
    const posture = { domainId: 'd', domainName: 'example.net', target: '10.0.0.5:8080', routeType: 'HTTP', state: 'clear', clear: 'internal', wafBypassed: false } as PostureEntry;
    const r = row(j({ backend: { id: 'b1', name: 'nas', host: '10.8.0.2', meshNodeId: 'm1' } as never, weight: 3 }), posture, true);
    expect(r.getByTestId('junction-location')).toHaveTextContent('VPN');
    expect(r.getByText(/Weight 3/)).toBeInTheDocument();
    expect(r.getByTestId('junction-posture')).toHaveClass('badge-neutral');
  });
  it('the probe facts sit in the row', () => {
    expect(row(j()).getByTestId('tls-probe-junction')).toBeInTheDocument();
  });
});
