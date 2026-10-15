// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 3 — real strict bridging: the serversTransport that verifies a service's https backends against
 * a server name decoupled from the host and, optionally, a trust anchor (private CA, or a pinned certificate —
 * Traefik trusts the exact certificate placed in rootCAs). The PEM is written INLINE (Traefik's rootCAs accepts
 * file or content): no mount, no recreate, hot-reloaded with the dynamic config; a bad anchor only breaks its
 * own service (proven on Traefik v3.7.13, Part 0).
 * Traefik's serversTransport belongs to the load balancer, i.e. the SERVICE: every https junction of a service
 * carries the same values (set together); the first configured one is authoritative if they ever diverge.
 * Pure — no I/O.
 */

export interface VerifyJunction {
  protocol: string;
  verifyServerName?: string | null;
  verifyAnchorId?: string | null;
  verifyAnchor?: { pem: string } | null;
}

export interface VerifyService { id: string; insecureSkipVerify?: boolean | null; backends?: VerifyJunction[] | null }

export interface VerifyTransportDef { serverName?: string; rootCAs?: string[] }

export const verifyTransportName = (serviceId: string): string => `verify-${serviceId}`;

const configured = (j: VerifyJunction) => !!(j.verifyServerName || j.verifyAnchorId);
const isHttps = (j: VerifyJunction) => j.protocol.toLowerCase() === 'https';

/** The strict transport of a service, or null: skip-verify assumed, no https backend, nothing configured. */
export function verifyTransport(service: VerifyService): { name: string; def: VerifyTransportDef } | null {
  if (service.insecureSkipVerify) return null; // « unverified » assumed: the shared insecure transport, untouched
  const set = (service.backends ?? []).filter((j) => isHttps(j) && configured(j));
  if (set.length === 0) return null;
  const [first] = set;
  if (set.some((j) => (j.verifyServerName ?? null) !== (first.verifyServerName ?? null) || (j.verifyAnchorId ?? null) !== (first.verifyAnchorId ?? null))) {
    console.warn(`[BackendVerify] service ${service.id}: https junctions disagree on their verification — the first one applies to all (one transport per service)`);
  }
  const def: VerifyTransportDef = {};
  if (first.verifyServerName) def.serverName = first.verifyServerName;
  if (first.verifyAnchor?.pem) def.rootCAs = [first.verifyAnchor.pem];
  return { name: verifyTransportName(service.id), def };
}
