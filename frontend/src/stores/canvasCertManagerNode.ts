// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-3b — the cert-manager (cd-certs) as a canvas node under the certificate layer: the anchor of
 * « who issues ». A root of its own in the top row (layer 0, beside Internet), with no permanent edge
 * (the tree layout stays the topology's); the issuance path of a selected domain is drawn from it.
 * Its state is the cert-manager's health (written with every heartbeat) — no probe.
 * Lot 2 (night): an INTERNAL engine — no published port, no Docker socket, nothing comes IN — whose only
 * link goes OUT, to the CA it issues from (the ACME directory, DNS-01 through the DNS provider): a CA
 * node beside it (a layout « satellite », placed after the tree: the topology does not move) and an
 * outgoing arrow. Only once the cert-manager has reported at least once (never provisioned → nothing).
 * Placement fix: cd-certs talks to the OUTSIDE (ACME DNS-01 toward the CA) — the cluster cd-certs → CA is
 * anchored beside the Internet node (cd-certs right next to it, the CA beyond, outward), or — no Internet
 * node — beside the outer edge (the rightmost Master), instead of floating after the whole tree. Still no
 * incoming link, no probe; the other nodes keep their positions (satellites are placed after the tree).
 */
import { MarkerType, type Edge, type Node } from 'reactflow';
import type { CertManagerStatus } from '../services/certManagerApi';

export const CERT_MANAGER_NODE_ID = 'cert-manager';
export const CA_NODE_ID = 'cert-ca';

export interface CertManagerNodeData {
  alive: boolean;
  active: boolean;
  drift: boolean;
  failing: number;
  pendingJobs: number;
  masterTlsSource: string | null;
  /** The ACME directory it issues from (its health), for the CA node. */
  directory?: string | null;
}

/** The node's data from the status (only what it shows: a heartbeat alone does not rebuild the canvas). */
export function certManagerNodeData(status: CertManagerStatus | undefined): CertManagerNodeData | null {
  if (!status?.state) return null; // lot 2: a cert-manager that never reported is not drawn
  const h = status.state.summary;
  return {
    alive: status.alive, active: !!status.state?.active, drift: !!status.state?.driftReason,
    failing: h?.failing.length ?? 0, pendingJobs: h?.pendingJobs ?? 0, masterTlsSource: h?.masterTlsSource ?? null, directory: h?.directory ?? null,
  };
}

/** `anchorId`: the node it sits beside (certClusterAnchor); none → a root of its own, as before. */
export function certManagerNode(data: CertManagerNodeData, anchorId: string | null = null): Node {
  return { id: CERT_MANAGER_NODE_ID, type: 'certManagerNode', position: { x: 0, y: 0 }, data: anchorId ? { ...data, satelliteOf: anchorId } : data };
}

const isMaster = (n: Node) => (n.type === 'traefikNode' || n.type === 'silhouetteNode') && !(n.data as { parentId?: string | null } | undefined)?.parentId;

/**
 * Where the cd-certs → CA cluster is anchored: the Internet node (the outside) when shown, else the outer edge
 * — the LAST Master in order, i.e. the rightmost (roots are laid out left to right), so nothing sits to its right.
 */
export function certClusterAnchor(nodes: readonly Node[]): string | null {
  if (nodes.some((n) => n.type === 'internetNode')) return nodes.find((n) => n.type === 'internetNode')!.id;
  return [...nodes].reverse().find(isMaster)?.id ?? null;
}

/** Lot 2 — the CA it issues from: a satellite of the cd-certs node (beside it, after the layout), never connectable. */
export function caNode(directory: string | null | undefined): Node {
  return { id: CA_NODE_ID, type: 'caNode', position: { x: 0, y: 0 }, data: { directory: directory ?? null, satelliteOf: CERT_MANAGER_NODE_ID }, connectable: false };
}

/** Lot 2 — cd-certs' only link: OUTGOING, to the CA (an arrow toward it). */
export function caEdge(): Edge {
  return { id: 'edge-cert-ca', source: CERT_MANAGER_NODE_ID, target: CA_NODE_ID, sourceHandle: 'right', targetHandle: 'left', type: 'smoothstep', markerEnd: { type: MarkerType.ArrowClosed }, style: { stroke: '#22d3ee', strokeDasharray: '4 4' }, focusable: false, deletable: false };
}
