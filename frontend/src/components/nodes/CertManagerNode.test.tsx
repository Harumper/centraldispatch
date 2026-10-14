// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot UI-3b — the cd-certs node: down / idle / active from its health and heartbeat, drift, failing renewals, queued jobs. */
import '../../i18n';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlowProvider } from 'reactflow';
import type { NodeProps } from 'reactflow';
import CertManagerNode from './CertManagerNode';
import { certManagerNodeData, type CertManagerNodeData } from '../../stores/canvasCertManagerNode';
import type { CertManagerStatus } from '../../services/certManagerApi';

const props = (data: Partial<CertManagerNodeData>): NodeProps<CertManagerNodeData> => ({
  id: 'cert-manager', data: { alive: true, active: true, drift: false, failing: 0, pendingJobs: 0, masterTlsSource: 'CD_FILES', ...data }, selected: false, type: 'certManagerNode', isConnectable: false, xPos: 0, yPos: 0, zIndex: 0, dragging: false,
});
const renderNode = (data: Partial<CertManagerNodeData>) => render(<ReactFlowProvider><CertManagerNode {...props(data)} /></ReactFlowProvider>);

describe('CertManagerNode (lot UI-3b)', () => {
  it('active / idle (issuer off) / not responding', () => {
    const { unmount } = renderNode({});
    expect(screen.getByTestId('cert-manager-node')).toHaveAttribute('data-state', 'active');
    expect(screen.getByTestId('cert-manager-state')).toHaveTextContent('Active');
    unmount();
    const idle = renderNode({ active: false });
    expect(screen.getByTestId('cert-manager-state')).toHaveTextContent('Idle (issuer off)');
    idle.unmount();
    renderNode({ alive: false });
    expect(screen.getByTestId('cert-manager-node')).toHaveAttribute('data-state', 'down');
  });
  it('T3 — domain view: « issues its own » only when this domain\'s terminating node issues for itself', () => {
    const a = renderNode({});
    expect(screen.queryByTestId('cert-manager-self-issued')).toBeNull();
    a.unmount();
    renderNode({ domainSelfIssued: true });
    expect(screen.getByTestId('cert-manager-self-issued')).toBeInTheDocument();
  });
  it('lot 2 — drawn as an internal engine (no published port, nothing comes in)', () => {
    renderNode({});
    expect(screen.getByTestId('cert-manager-internal')).toHaveTextContent('no published port');
  });
  it('drift, failing renewals and queued jobs shown', () => {
    renderNode({ drift: true, failing: 2, pendingJobs: 1 });
    const node = screen.getByTestId('cert-manager-node');
    expect(node).toHaveTextContent('Drift');
    expect(node).toHaveTextContent('2 failing');
    expect(node).toHaveTextContent('1 job');
  });
  it('its data is what it shows — the heartbeat time is not in it (no rebuild per beat)', () => {
    const status = { alive: true, state: { active: false, beatAt: '2026-10-12T10:00:00Z', startedAt: '', driftReason: 'image differs', summary: { failing: [{}, {}], pendingJobs: 3, masterTlsSource: 'TRAEFIK_ACME' } }, certificates: [], jobs: [] } as unknown as CertManagerStatus;
    expect(certManagerNodeData(status)).toEqual({ alive: true, active: false, drift: true, failing: 2, pendingJobs: 3, masterTlsSource: 'TRAEFIK_ACME', directory: null });
    expect(certManagerNodeData({ alive: false, state: null, certificates: [], jobs: [] } as unknown as CertManagerStatus)).toBeNull(); // lot 2: never reported → not drawn
    expect(certManagerNodeData(undefined)).toBeNull();
  });
});
