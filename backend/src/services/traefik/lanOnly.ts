// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Split-DNS S3 — automatic LAN-only ipAllowList.
 *
 * Defence in depth beyond DNS: a domain resolved internally (a Technitium zone
 * exists → `localZone`) gets a shared `lan-only` middleware on its routers, on
 * the Master and on standalone emitters, so a request from outside the LAN is
 * refused (403) even if a sub-subdomain is guessed or DNS is bypassed. Public
 * domains are untouched; `Domain.disableLanOnly` opts a domain out.
 *
 * The middleware matches Traefik's default `RemoteAddr` strategy: on the
 * Master / a standalone emitter the TCP peer IS the client (or the VPN peer),
 * so no `ipStrategy.depth` is needed — and none must be set, or a spoofed
 * X-Forwarded-For could bypass the list.
 *
 * Lan-only L4 fix: a TCP route with TLS (SNI passthrough to the backend, on a TCP_PASSTHROUGH entry point) of a
 * LAN-only domain gets the TCP `ipAllowList` twin (`lan-only-tcp`) — the SAME ranges (allowList below, one source).
 * Its source address is the TCP peer too: the client on a published port, the PROXY v2 address behind the Master HA
 * edge (haStatic trusts the edge subnet only), the PROXY address on an entry point with proxyProtocol on.
 */
import type { DynamicConfigMutable } from './dynamicConfigGenerator.js';

export const LAN_ONLY_MIDDLEWARE = 'lan-only';
/** The TCP twin (Traefik keeps HTTP and TCP middlewares apart): the same ranges, enforced at L4. */
export const LAN_ONLY_TCP_MIDDLEWARE = 'lan-only-tcp';

/** RFC1918 + the Netbird/CGNAT peer range (100.64.0.0/10). */
export const DEFAULT_LAN_RANGES: readonly string[] = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '100.64.0.0/10'];

export interface LanOnlyPolicy {
  /** CIDR ranges allowed through (`AppSettings.lanRanges`, defaults if empty). */
  ranges: string[];
  /** Lower-cased Technitium zone names (the `localZone` criterion). */
  zones: Set<string>;
}

export interface LanOnlyDomain {
  name: string;
  disableLanOnly?: boolean;
}

/** Build the policy from the settings row and the zone list; never yields an empty range list. */
export function lanOnlyPolicy(settings: { lanRanges?: string[] | null } | null | undefined, zones: Set<string>): LanOnlyPolicy {
  const ranges = settings?.lanRanges?.filter(r => typeof r === 'string' && r.trim()) ?? [];
  return { ranges: ranges.length > 0 ? ranges : [...DEFAULT_LAN_RANGES], zones: new Set([...zones].map(z => z.toLowerCase())) };
}

export function isLanOnly(domain: LanOnlyDomain, policy: LanOnlyPolicy | undefined): boolean {
  if (!policy) return false;
  if (domain.disableLanOnly === true) return false;
  return policy.zones.has(domain.name.toLowerCase());
}

/** THE allow-list both middlewares carry (HTTP and TCP): one source for the ranges. */
const allowList = (policy: LanOnlyPolicy) => ({ ipAllowList: { sourceRange: [...policy.ranges] } });

/**
 * Attach `lan-only` to a router when its domain is LAN-only, emitting the shared
 * middleware once. Appended last so per-route middlewares keep their order.
 */
export function applyLanOnly(
  http: DynamicConfigMutable['http'],
  routerName: string,
  domain: LanOnlyDomain,
  policy: LanOnlyPolicy | undefined
): void {
  if (!policy || !isLanOnly(domain, policy)) return;
  const router = http.routers[routerName];
  if (!router) return;
  if (!http.middlewares[LAN_ONLY_MIDDLEWARE]) {
    http.middlewares[LAN_ONLY_MIDDLEWARE] = allowList(policy);
  }
  const current = router.middlewares ?? [];
  if (!current.includes(LAN_ONLY_MIDDLEWARE)) router.middlewares = [...current, LAN_ONLY_MIDDLEWARE];
}

/**
 * Lan-only L4 fix — attach `lan-only-tcp` to a TCP router of a LAN-only domain (its TLS passthrough to the backend would
 * otherwise be reachable from anywhere), emitting the shared TCP middleware once. Nothing else changes.
 */
export function applyLanOnlyTcp(
  tcp: DynamicConfigMutable['tcp'],
  routerName: string,
  domain: LanOnlyDomain,
  policy: LanOnlyPolicy | undefined
): void {
  if (!policy || !isLanOnly(domain, policy)) return;
  // the TCP section's middlewares, typed here like masterPassthrough types its serversTransports
  const tcpWith = tcp as DynamicConfigMutable['tcp'] & { middlewares?: Record<string, ReturnType<typeof allowList>> };
  const router = tcpWith.routers[routerName] as (typeof tcp.routers)[string] & { middlewares?: string[] } | undefined;
  if (!router) return;
  const middlewares = (tcpWith.middlewares ??= {});
  if (!middlewares[LAN_ONLY_TCP_MIDDLEWARE]) middlewares[LAN_ONLY_TCP_MIDDLEWARE] = allowList(policy);
  const current = router.middlewares ?? [];
  if (!current.includes(LAN_ONLY_TCP_MIDDLEWARE)) router.middlewares = [...current, LAN_ONLY_TCP_MIDDLEWARE];
}
