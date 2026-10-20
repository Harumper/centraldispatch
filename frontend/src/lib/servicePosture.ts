// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 1 — the TLS posture of a service, at a glance: PURE, built on `transitPath` (reused as is,
 * no rule of its own). One entry per path (route × backend); the posture of a path is its LAST hop — the
 * edge→backend link (axis B: offloading 🔓 / bridging 🔒⚠ / verified 🔒✔ / unverifiable 🔒❓ / passthrough ⇢ /
 * VPN tunnel 🛡). The Master→Dispatcher hop on the internal Docker network is the same for every service; the
 * Transit view shows it. Deduced from the configuration, unless measured (below).
 * The head badge is the WEAKEST entry: security is the weakest link.
 * Brique 2: where CD probed the backend (fresh result), the https-verified hop is MEASURED — the chain valid
 * for the name Traefik verifies → verified, not valid (or no TLS) → unverifiable (Traefik refuses: fails
 * closed). A failed probe never moves the badge (last result + its date; the outage is operational).
 */
import { noPublicName, transitPath, type SegmentNote, type SegmentState, type TransitBackendJunction, type TransitDomain, type TransitInstance, type TransitService } from './transitPath';

/** Default freshness of a probe result (AppSettings.backendProbeFreshDays, configurable): older → deduced again. */
export const PROBE_FRESH_DAYS = 7;

/** The probe facts the posture reads (backend: ServiceBackend.tls*). */
export interface ProbedJunction extends TransitBackendJunction {
  tlsProbedAt?: string | null; tlsProbeAttemptAt?: string | null; tlsProbeError?: string | null;
  tlsSpeaks?: boolean | null; tlsChainValid?: boolean | null;
}
export type ProbedService = Omit<TransitService, 'backends'> & { backends?: ProbedJunction[] };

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
  /** Probe date when the state is MEASURED; absent = deduced from the configuration. */
  measuredAt?: string;
  /** The probe exists but is older than PROBE_FRESH_DAYS (the state is deduced again). */
  staleProbeAt?: string;
  /** The latest attempt reached nothing (the state keeps the last measure, or the deduction). */
  lastAttemptError?: string;
  /** Brique 3: what the verification trusts beyond the public roots — a private CA or a pinned certificate. */
  via?: 'privateCa' | 'pinned' | 'agent';
  /** Lot B: the last hop's notes and where its end sits — what the badge needs to say a clear hop honestly. */
  notes?: SegmentNote[];
  location?: 'lan' | 'vpn';
  /**
   * Lot B (display only): a CLEAR last hop that stays inside — HTTP to a private host on the local network, after the
   * termination — is « internal »; anything else clear (raw TCP from the Internet, a public name) is « exposed ».
   */
  clear?: 'internal' | 'exposed';
}

export interface ServicePosture {
  head: PostureHead;
  /** The entry the head comes from (drill-down target), absent for a neutral head. */
  weakest?: PostureEntry;
  entries: PostureEntry[];
  wafBypassed: boolean;
}

const rank = (s: SegmentState) => POSTURE_ORDER.indexOf(s);
/** host of `host:port` (the backend node's name), IPv6 brackets kept. */
const hostOf = (target: string) => target.replace(/:\d+$/, '');
/** Lot B: the honest kind of a clear hop — internal only when provably so, exposed otherwise (never a real exposure softened). */
export function clearKind(state: SegmentState, routeType: PostureEntry['routeType'], notes: readonly SegmentNote[], location: 'lan' | 'vpn' | undefined, target: string): PostureEntry['clear'] {
  if (state !== 'clear') return undefined;
  if (notes.includes('rawTcp') || routeType !== 'HTTP') return 'exposed';
  return location === 'lan' && noPublicName(hostOf(target)) ? 'internal' : 'exposed';
}
/** Weaker first; between two equally weak, an EXPOSED clear hop wins over an internal one (the head never hides it). */
const weaker = (a: SegmentState, ae: PostureEntry, b: SegmentState, be: PostureEntry) => rank(a) < rank(b) || (rank(a) === rank(b) && ae.clear === 'exposed' && be.clear === 'internal');

/** Overlay the probe on a deduced last hop: only the https-verified case is changed by a measure. */
export function measure(state: SegmentState, j: ProbedJunction | undefined, insecure: boolean, now: Date, freshDays = PROBE_FRESH_DAYS): Pick<PostureEntry, 'state' | 'measuredAt' | 'staleProbeAt' | 'lastAttemptError'> {
  if (!j?.tlsProbedAt) return { state, ...(j?.tlsProbeError ? { lastAttemptError: j.tlsProbeError } : {}) };
  const failedSince = j.tlsProbeError && j.tlsProbeAttemptAt && j.tlsProbeAttemptAt > j.tlsProbedAt ? { lastAttemptError: j.tlsProbeError } : {};
  if (now.getTime() - new Date(j.tlsProbedAt).getTime() > freshDays * 86_400_000) return { state, staleProbeAt: j.tlsProbedAt, ...failedSince };
  const https = j.protocol.toLowerCase() === 'https';
  const measured = https && !insecure && (state === 'verified' || state === 'unverifiable')
    ? (j.tlsSpeaks && j.tlsChainValid ? 'verified' : 'unverifiable')
    : state;
  return { state: measured, measuredAt: j.tlsProbedAt, ...failedSince };
}

export function servicePosture(service: ProbedService, domains: ReadonlyMap<string, TransitDomain>, instances: readonly TransitInstance[], now: Date = new Date(), freshDays = PROBE_FRESH_DAYS): ServicePosture {
  const routes = service.routes ?? [];
  if (routes.length === 0) return { head: 'noRoute', entries: [], wafBypassed: false };
  const entries: PostureEntry[] = [];
  for (const domainId of new Set(routes.map((r) => r.domainId))) {
    const domain = domains.get(domainId);
    if (!domain) continue; // a route to a domain the viewer cannot see: nothing to judge
    const result = transitPath(domain, [service as TransitService], instances, { masterTlsSource: null });
    if (result.reason) entries.push({ domainId, domainName: domain.name, target: service.name, routeType: 'HTTP', state: null, reason: result.reason, wafBypassed: false });
    for (const p of result.paths) {
      const last = p.segments[p.segments.length - 1];
      const end = p.nodes[p.nodes.length - 1];
      const base = { domainId, domainName: domain.name, target: end?.name ?? service.name, routeType: p.routeType, reason: p.unsupported, wafBypassed: p.wafBypassed };
      if (p.unsupported || !last) { entries.push({ ...base, state: null }); continue; }
      const j = p.routeType === 'HTTP' ? service.backends?.find((b) => b.backendId === end?.id && end?.name.endsWith(`:${b.port}`)) : undefined;
      const via = last.notes.includes('pinned') ? 'pinned' as const : last.notes.includes('privateCa') ? 'privateCa' as const : last.notes.includes('byAgent') ? 'agent' as const : undefined;
      const location = end?.endpoint?.location;
      const clear = clearKind(last.state, p.routeType, last.notes, location, base.target);
      entries.push({ ...base, ...measure(last.state, j, !!service.insecureSkipVerify, now, freshDays), ...(via ? { via } : {}), notes: last.notes, ...(location ? { location } : {}), ...(clear ? { clear } : {}) });
    }
  }
  const judged = entries.filter((e): e is PostureEntry & { state: SegmentState } => e.state !== null);
  const weakest = judged.reduce<(PostureEntry & { state: SegmentState }) | undefined>((w, e) => (!w || weaker(e.state, e, w.state, w) ? e : w), undefined);
  return { head: weakest?.state ?? 'unknown', weakest, entries, wafBypassed: entries.some((e) => e.wafBypassed) };
}
