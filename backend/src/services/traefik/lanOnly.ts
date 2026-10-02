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
 */
import type { DynamicConfigMutable } from './dynamicConfigGenerator.js';

export const LAN_ONLY_MIDDLEWARE = 'lan-only';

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
    http.middlewares[LAN_ONLY_MIDDLEWARE] = { ipAllowList: { sourceRange: [...policy.ranges] } };
  }
  const current = router.middlewares ?? [];
  if (!current.includes(LAN_ONLY_MIDDLEWARE)) router.middlewares = [...current, LAN_ONLY_MIDDLEWARE];
}
