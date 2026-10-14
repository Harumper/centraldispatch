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
 * Logic fix: the issuance does not go through the Master — cd-certs' ACME wire goes OUT through the Internet
 * boundary to the CA (cd-certs → Internet → CA), and a dashed link goes OUT to each consumer it provisions.
 * Placement fix: cd-certs talks to the OUTSIDE (ACME DNS-01 toward the CA) — the cluster cd-certs → CA is
 * anchored beside the Internet node (cd-certs right next to it, the CA beyond, outward), or — no Internet
 * node — beside the outer edge (the rightmost Master), instead of floating after the whole tree. Still no
 * incoming link, no probe; the other nodes keep their positions (satellites are placed after the tree).
 */
import { MarkerType, type Edge, type Node } from 'reactflow';
import type { CertManagerStatus } from '../services/certManagerApi';
import type { Domain } from '../types/models';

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
  /** T3 (domain view): the node ending THIS domain's TLS issues its own certificate — cd-certs provides nothing here. */
  domainSelfIssued?: boolean;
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

/** Lot 2 — the CA it issues from: a satellite (placed after the layout), never connectable. `side`: of its anchor. */
export function caNode(directory: string | null | undefined, anchorId: string = CERT_MANAGER_NODE_ID, side: 'left' | 'right' = 'right'): Node {
  return { id: CA_NODE_ID, type: 'caNode', position: { x: 0, y: 0 }, data: { directory: directory ?? null, satelliteOf: anchorId, satelliteSide: side }, connectable: false };
}

const CERT_STROKE = '#22d3ee';
/** The cluster's links are never tree edges (layout: 'none'): the topology's layout ignores them. */
function certLink(id: string, source: string, target: string, sourceHandle: string, targetHandle: string, kind: 'acme' | 'provides'): Edge {
  return {
    id, source, target, sourceHandle, targetHandle, type: 'smoothstep', markerEnd: { type: MarkerType.ArrowClosed },
    style: { stroke: CERT_STROKE, strokeDasharray: kind === 'provides' ? '6 4' : '2 3' }, data: { layout: 'none', certLink: kind },
    focusable: false, deletable: false,
  };
}

/** Lot 2 — no Internet node: cd-certs' ACME link goes straight to the CA beside it. */
export function caEdge(): Edge {
  return certLink('edge-cert-ca', CERT_MANAGER_NODE_ID, CA_NODE_ID, 'right', 'left', 'acme');
}

/**
 * Who cd-certs provisions — the issuance does NOT go through the Master: cd-certs writes the certificates the
 * consumers read. The Masters while the Master's TLS source is CentralDispatch's files; the Dispatchers that
 * terminate TLS now with a CENTRAL custody (CD holds the key and pushes it). Only nodes actually drawn.
 */
export function certProvisionTargets(nodes: readonly Node[], domains: readonly Domain[], masterTlsSource: string | null): string[] {
  const drawn = new Set(nodes.filter((n) => n.type === 'traefikNode').map((n) => n.id));
  const masters = masterTlsSource === 'CD_FILES' ? nodes.filter((n) => n.type === 'traefikNode' && isMaster(n)).map((n) => n.id) : [];
  const dispatchers = domains.filter((d) => d.traefikId && d.tlsTerminationActive === 'DISPATCHER' && d.dispatcherCustody === 'CENTRAL').map((d) => `traefik-${d.traefikId}`);
  return [...new Set([...masters, ...dispatchers])].filter((id) => drawn.has(id));
}

/**
 * T3 — the domain view: cd-certs provides THIS domain's certificate only to the node that ends its TLS — the
 * Master while its source is CentralDispatch's files, the Dispatcher in central custody. That node issuing for
 * itself (the Master's own ACME, an isolated Dispatcher): no link, « issues its own » (an unknown source: neither).
 */
export function domainProvision(nodes: readonly Node[], domain: Domain | undefined, masterTlsSource: string | null): { target: string | null; selfIssued: boolean } {
  const owner = domain?.traefikId ? nodes.find((n) => n.id === `traefik-${domain.traefikId}`) : undefined;
  if (!domain || !owner) return { target: null, selfIssued: false };
  const parentId = (owner.data as { parentId?: string | null } | undefined)?.parentId ?? null;
  if (parentId && domain.tlsTerminationActive === 'DISPATCHER') {
    return domain.dispatcherCustody === 'CENTRAL' ? { target: owner.id, selfIssued: false } : { target: null, selfIssued: true };
  }
  const edge = parentId ? nodes.find((n) => n.id === `traefik-${parentId}`) : owner;
  if (!edge || masterTlsSource === null) return { target: null, selfIssued: false };
  return masterTlsSource === 'CD_FILES' ? { target: edge.id, selfIssued: false } : { target: null, selfIssued: true };
}

/**
 * The whole cert cluster: cd-certs and its CA placed beside the outside, cd-certs' ACME wire OUT through the
 * Internet boundary to the CA (cd-certs → Internet → CA: cd-certs right of Internet, the CA left of it), and
 * a dashed « provides the certificates » link OUT to each consumer. Nothing ever comes IN to cd-certs.
 */
export function certCluster(nodes: readonly Node[], domains: readonly Domain[], data: CertManagerNodeData, focusDomainId: string | null = null): { nodes: Node[]; edges: Edge[] } {
  const anchor = certClusterAnchor(nodes);
  const internet = nodes.find((n) => n.type === 'internetNode')?.id ?? null;
  const acme = internet
    ? [certLink('edge-cert-acme', CERT_MANAGER_NODE_ID, internet, 'left', 'right', 'acme'), certLink('edge-cert-ca', internet, CA_NODE_ID, 'left', 'right', 'acme')]
    : [caEdge()];
  // Domain view (T3): only the node ending THIS domain's TLS; the global view: every consumer.
  const focus = focusDomainId ? domainProvision(nodes, domains.find((d) => d.id === focusDomainId), data.masterTlsSource) : null;
  const targets = focus ? (focus.target ? [focus.target] : []) : certProvisionTargets(nodes, domains, data.masterTlsSource);
  const provides = targets.map((id) => certLink(`edge-cert-provides-${id}`, CERT_MANAGER_NODE_ID, id, 'bottom', 'right', 'provides'));
  const shown = focus ? { ...data, domainSelfIssued: focus.selfIssued } : data;
  return {
    nodes: [certManagerNode(shown, anchor), internet ? caNode(data.directory, internet, 'left') : caNode(data.directory)],
    edges: [...acme, ...provides],
  };
}
