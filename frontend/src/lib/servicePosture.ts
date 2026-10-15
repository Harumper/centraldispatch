// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 1 — the TLS posture of a service, at a glance: PURE, built on `transitPath` (reused as is,
 * no rule of its own). One entry per path (route × backend); the posture of a path is its LAST hop — the
 * edge→backend link (axis B: offloading 🔓 / bridging 🔒⚠ / verified 🔒✔ / unverifiable 🔒❓ / passthrough ⇢ /
 * VPN tunnel 🛡). The Master→Dispatcher hop on the internal Docker network is the same for every service; the
 * Transit view shows it. Deduced from the configuration — nothing is probed (brique 2).
 * The head badge is the WEAKEST entry: security is the weakest link.
 */
import { transitPath, type SegmentState, type TransitDomain, type TransitInstance, type TransitService } from './transitPath';

/** Weakest first. `unverifiable` fails closed (Traefik refuses an unverifiable chain): broken rather than open. */
export const POSTURE_ORDER: readonly SegmentState[] = ['clear', 'unverified', 'unverifiable', 'tunnel', 'passthrough', 'verified'];

export type PostureHead = SegmentState | 'noRoute' | 'unknown';

export interface PostureEntry {
  domainId: string;
  domainName: string;
  /** The backend end of the path (host:port, or the TCP target). */
  target: string;
  routeType: 'HTTP' | 'TCP' | 'UDP';
  /** Null: no TLS model for this path (UDP, no backend, TCP not reachable, no instance). */
  state: SegmentState | null;
  reason?: string;
  wafBypassed: boolean;
}

export interface ServicePosture {
  head: PostureHead;
  /** The entry the head comes from (drill-down target), absent for a neutral head. */
  weakest?: PostureEntry;
  entries: PostureEntry[];
  wafBypassed: boolean;
}

const rank = (s: SegmentState) => POSTURE_ORDER.indexOf(s);

export function servicePosture(service: TransitService, domains: ReadonlyMap<string, TransitDomain>, instances: readonly TransitInstance[]): ServicePosture {
  const routes = service.routes ?? [];
  if (routes.length === 0) return { head: 'noRoute', entries: [], wafBypassed: false };
  const entries: PostureEntry[] = [];
  for (const domainId of new Set(routes.map((r) => r.domainId))) {
    const domain = domains.get(domainId);
    if (!domain) continue; // a route to a domain the viewer cannot see: nothing to judge
    const result = transitPath(domain, [service], instances, { masterTlsSource: null });
    if (result.reason) entries.push({ domainId, domainName: domain.name, target: service.name, routeType: 'HTTP', state: null, reason: result.reason, wafBypassed: false });
    for (const p of result.paths) {
      const last = p.segments[p.segments.length - 1];
      entries.push({
        domainId, domainName: domain.name, target: p.nodes[p.nodes.length - 1]?.name ?? service.name, routeType: p.routeType,
        state: p.unsupported || !last ? null : last.state, reason: p.unsupported, wafBypassed: p.wafBypassed,
      });
    }
  }
  const judged = entries.filter((e): e is PostureEntry & { state: SegmentState } => e.state !== null);
  const weakest = judged.reduce<(PostureEntry & { state: SegmentState }) | undefined>((w, e) => (!w || rank(e.state) < rank(w.state) ? e : w), undefined);
  return { head: weakest?.state ?? 'unknown', weakest, entries, wafBypassed: entries.some((e) => e.wafBypassed) };
}
