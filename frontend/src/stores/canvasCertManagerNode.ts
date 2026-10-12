// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-3b — the cert-manager (cd-certs) as a canvas node under the certificate layer: the anchor of
 * « who issues ». A root of its own in the top row (layer 0, beside Internet), with no permanent edge
 * (the tree layout stays the topology's); the issuance path of a selected domain is drawn from it.
 * Its state is the cert-manager's health (written with every heartbeat) — no probe.
 */
import type { Node } from 'reactflow';
import type { CertManagerStatus } from '../services/certManagerApi';

export const CERT_MANAGER_NODE_ID = 'cert-manager';

export interface CertManagerNodeData {
  alive: boolean;
  active: boolean;
  drift: boolean;
  failing: number;
  pendingJobs: number;
  masterTlsSource: string | null;
}

/** The node's data from the status (only what it shows: a heartbeat alone does not rebuild the canvas). */
export function certManagerNodeData(status: CertManagerStatus | undefined): CertManagerNodeData | null {
  if (!status) return null;
  const h = status.state?.summary;
  return {
    alive: status.alive, active: !!status.state?.active, drift: !!status.state?.driftReason,
    failing: h?.failing.length ?? 0, pendingJobs: h?.pendingJobs ?? 0, masterTlsSource: h?.masterTlsSource ?? null,
  };
}

export function certManagerNode(data: CertManagerNodeData): Node {
  return { id: CERT_MANAGER_NODE_ID, type: 'certManagerNode', position: { x: 0, y: 0 }, data };
}
