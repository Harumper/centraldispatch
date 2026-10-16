// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 5 — the posture recommender (axis B, the edge→backend link), PURE: it reads the MEASURED facts of
 * the probe (brique 2) — never the configuration's claims alone — and proposes the safest posture reachable, or
 * flags what the probe saw. Golden rule: only UPWARD (an upgrade) or a FLAG; never clear, never skip-verify, never an
 * automatic change. The single « negative » is the honesty alert (the configuration claims verified, the probe does
 * not validate the chain) — a report, not a downgrade. An upgrade only PRE-FILLS the brique 3 form: the guarded
 * route (PUT /services/:id/tls-verification) re-probes the exact name + anchor before writing (409 unless confirmed).
 */
import type { ServiceBackend } from '../types/models';
import { PROBE_FRESH_DAYS } from './servicePosture';

/** A backend certificate expiring within this many days is flagged (a « verified » would break at its rotation). */
export const EXPIRY_WARN_DAYS = 21;

export interface ApplyPrefill { serverName: string | null; anchorId: string | null }
export type PostureReco =
  | { kind: 'reprobe'; probedAt: string | null }
  | { kind: 'agentManaged' }
  | { kind: 'upgrade'; to: 'public' | 'anchor'; prefill: ApplyPrefill; needsAnchor: boolean; prerequisite?: 'skipVerifyOff' }
  | { kind: 'claimOverstated'; name: string; error: string | null; fix: { serverName: string | null; needsAnchor: boolean } | null }
  | { kind: 'noTls'; configuredHttps: boolean }
  | { kind: 'tlsAvailable' }
  | { kind: 'chainInvalid'; error: string | null }
  | { kind: 'mixedClear' }
  | { kind: 'certExpiring'; date: string; days: number }
  | { kind: 'certExpired'; date: string };
export type JunctionReco = PostureReco & { junctionId: string; target: string };

type Junction = Pick<ServiceBackend, 'id' | 'port' | 'protocol' | 'backend' | 'tlsProbedAt' | 'tlsSpeaks' | 'tlsChainValid' | 'tlsAnswersClear' | 'tlsProbeName' | 'tlsNotAfter' | 'tlsVerifyError' | 'tlsSans' | 'verifyServerName' | 'verifyAnchorId' | 'verifyByAgent'>;
export interface RecoService { insecureSkipVerify?: boolean; backends?: Junction[] }
export interface RecoOptions { now?: Date; freshDays?: number; expiryDays?: number }

/** Why the chain failed, from Node's authorizationError (the probe's verifyError). */
export function chainFailure(error: string | null | undefined): 'name' | 'trust' | 'expired' | 'unknown' {
  if (!error) return 'unknown';
  if (/CERT_HAS_EXPIRED/i.test(error)) return 'expired';
  if (/ALTNAME|does not match certificate/i.test(error)) return 'name';
  if (/SELF_SIGNED|UNABLE_TO_GET_ISSUER|UNABLE_TO_VERIFY_LEAF|UNABLE_TO_GET_LOCAL_ISSUER|CERT_UNTRUSTED|CERT_SIGNATURE_FAILURE/i.test(error)) return 'trust';
  return 'unknown';
}

const IP_RE = /^(\d{1,3}\.){3}\d{1,3}$|:/;
/** A name the certificate covers that Traefik can verify (no wildcard, no IP) — the serverName suggestion. */
export function sanForServerName(sans: readonly string[] | undefined, current: string | null | undefined): string | null {
  const names = (sans ?? []).filter((n) => n && !n.startsWith('*.') && !IP_RE.test(n));
  if (current && names.includes(current)) return null; // the name already verified is covered: no change needed
  return names[0] ?? null;
}

function flags(j: Junction, now: Date, expiryDays: number): PostureReco[] {
  const out: PostureReco[] = [];
  if (j.tlsSpeaks && j.tlsAnswersClear) out.push({ kind: 'mixedClear' });
  if (j.tlsSpeaks && j.tlsNotAfter) {
    const days = Math.floor((new Date(j.tlsNotAfter).getTime() - now.getTime()) / 86_400_000);
    if (days < 0) out.push({ kind: 'certExpired', date: j.tlsNotAfter });
    else if (days < expiryDays) out.push({ kind: 'certExpiring', date: j.tlsNotAfter, days });
  }
  return out;
}

/** What to fix for the chain to pass: a covered name and/or an anchor (null: nothing the recommender can offer). */
function fixFor(j: Junction): { serverName: string | null; needsAnchor: boolean } | null {
  const why = chainFailure(j.tlsVerifyError);
  const name = j.verifyServerName ?? j.backend?.host ?? null;
  if (why === 'name') return { serverName: sanForServerName(j.tlsSans, name), needsAnchor: false };
  if (why === 'trust') return { serverName: sanForServerName(j.tlsSans, name), needsAnchor: true };
  return null;
}

function https(j: Junction, skip: boolean): PostureReco[] {
  if (!j.tlsSpeaks) return [{ kind: 'noTls', configuredHttps: true }];
  if (!skip) {
    if (j.tlsChainValid) return []; // verified, and measured so
    return [{ kind: 'claimOverstated', name: j.tlsProbeName ?? j.verifyServerName ?? j.backend?.host ?? '', error: j.tlsVerifyError ?? null, fix: fixFor(j) }];
  }
  const prerequisite = 'skipVerifyOff' as const; // the guarded route refuses while verification is skipped (SKIP_VERIFY_ON)
  if (j.tlsChainValid) {
    const anchorId = j.verifyAnchorId ?? null;
    return [{ kind: 'upgrade', to: anchorId ? 'anchor' : 'public', prefill: { serverName: j.verifyServerName ?? null, anchorId }, needsAnchor: false, prerequisite }];
  }
  const fix = fixFor(j);
  if (!fix) return chainFailure(j.tlsVerifyError) === 'expired' ? [] : [{ kind: 'chainInvalid', error: j.tlsVerifyError ?? null }]; // expired: the flag says it
  const serverName = fix.serverName ?? j.verifyServerName ?? null;
  // An untrusted chain was probed WITH the anchor set, if any: that anchor does not fit — a (different) one is needed.
  const anchorId = fix.needsAnchor ? null : (j.verifyAnchorId ?? null);
  return [{ kind: 'upgrade', to: fix.needsAnchor || anchorId ? 'anchor' : 'public', prefill: { serverName, anchorId }, needsAnchor: fix.needsAnchor, prerequisite }];
}

export function recommendJunction(j: Junction, skip: boolean, { now = new Date(), freshDays = PROBE_FRESH_DAYS, expiryDays = EXPIRY_WARN_DAYS }: RecoOptions = {}): PostureReco[] {
  if (j.verifyByAgent) return [{ kind: 'agentManaged' }]; // the agent already sets the verification (brique 3 Part B): no duplicate
  const fresh = !!j.tlsProbedAt && now.getTime() - new Date(j.tlsProbedAt).getTime() <= freshDays * 86_400_000;
  if (!fresh) return [{ kind: 'reprobe', probedAt: j.tlsProbedAt ?? null }]; // no confident recommendation on an old or absent measure
  const isHttps = j.protocol.toLowerCase() === 'https';
  const main: PostureReco[] = isHttps ? https(j, skip) : (j.tlsSpeaks ? [{ kind: 'tlsAvailable' }] : [{ kind: 'noTls', configuredHttps: false }]);
  return [...main, ...flags(j, now, expiryDays)];
}

/** Every junction's recommendations, and the one-click prefill (the first upgrade: the route applies one name + anchor to all https junctions and re-probes each). */
export function recommendService(service: RecoService, opts: RecoOptions = {}): { items: JunctionReco[]; apply: (PostureReco & { kind: 'upgrade' }) | null } {
  const items = (service.backends ?? []).flatMap((j) =>
    recommendJunction(j, !!service.insecureSkipVerify, opts).map((r) => ({ ...r, junctionId: j.id, target: `${j.backend?.host ?? '?'}:${j.port}` })));
  const apply = items.find((r): r is JunctionReco & { kind: 'upgrade' } => r.kind === 'upgrade') ?? null;
  return { items, apply };
}

/** The list's one-glance summary (and filter): an honesty alert outranks an upgrade; flags and re-probes stay in the service. */
export function recoSummary(service: RecoService, opts: RecoOptions = {}): 'alert' | 'upgrade' | null {
  const kinds = new Set(recommendService(service, opts).items.map((i) => i.kind));
  return kinds.has('claimOverstated') ? 'alert' : kinds.has('upgrade') ? 'upgrade' : null;
}
