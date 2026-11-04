// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — WHERE a DNS-01 TXT is written, for one identifier (pure, deps injected):
 *  0. Lot A (fix) — a CNAME on `_acme-challenge.<name>` (the operator delegated it, usually to a static
 *     `_acme-challenge.<hub zone>` shared by all their domains) is followed FIRST: the TXT goes AT its
 *     target — with the domain's own credential when the target lies in its zones, else the hub's,
 *     else a clear error. A TXT can never sit next to a CNAME (« CNAME and other data »): checking it
 *     last, as before, wrote at the source whenever the source zone was in the same account as the
 *     delegation zone — lego (the Master's former ACME) follows the CNAME, the socle did not;
 *  1. direct: the CD domain the name belongs to has its OWN emission credential (L3) → the TXT
 *     goes in that credential's zone holding `_acme-challenge.<name>`;
 *  2. hub: the record lies in a zone of the hub credential's account → written there.
 * Anything else has no DNS-01 path (→ HTTP-01, or a delegation to set up): a clear error.
 *     Lot A2 — only a CNAME to a DELEGATION ENDPOINT is followed: an `_acme-challenge.*` name (hop by hop,
 *     while each hop stays one). A CNAME
 *     to anything else — a zone wildcard `* CNAME www` swallowing `_acme-challenge.<sub>` — is no
 *     delegation: the hub/direct branch writes the SPECIFIC `_acme-challenge.<name>`, an explicit record
 *     that masks the wildcard (never a TXT on www);
 * The shared target is safe: a TXT is ADDED (never replaced) and withdrawn by its exact value (dnsTxt.ts).
 * Lot D2: the brokered variant (a broker consumer's name, lot C2) is gone with the broker.
 */
import { baseOf, challengeRecordOf } from './certNames.js';
import type { TxtTarget } from './issuer.js';

export interface LocateDeps {
  /** The CD domain a name belongs to (longest suffix match), with its direct credential if any. */
  domainFor(name: string): Promise<{ name: string; acmeCredentialId: string | null } | null>;
  /** The hub (settings) emission credential, null when none. */
  hubCredentialId: string | null;
  /** Zones of a credential's account (cached by the caller). */
  zonesOf(credentialId: string): Promise<string[]>;
  /** CNAME target of a name (no trailing dot), null when it is not a CNAME. */
  cnameOf(fqdn: string): Promise<string | null>;
}

export class NoDnsPathError extends Error {}

/** The most specific zone holding `fqdn`, or null. */
export function zoneHolding(fqdn: string, zones: string[]): string | null {
  const name = fqdn.toLowerCase();
  return zones.map((z) => z.toLowerCase().replace(/\.$/, ''))
    .filter((z) => name === z || name.endsWith(`.${z}`))
    .sort((a, b) => b.length - a.length)[0] ?? null;
}

const MAX_DELEGATION_HOPS = 5;
const cleanName = (n: string | null) => n?.toLowerCase().replace(/\.$/, '') ?? null; // a CNAME may end with a dot

/** Lot A2 — a CNAME target that is a delegation endpoint: `_acme-challenge.*`. */
export const isDelegationEndpoint = (target: string): boolean => target.startsWith('_acme-challenge.');

/**
 * Lot A2 — where `_acme-challenge.<name>` is delegated, or null when it is not (no CNAME, or a CNAME to a
 * non-delegation name: a zone wildcard, www…). Followed hop by hop while each hop stays a delegation
 * endpoint; a chain that leaves one ends on a CNAME — no TXT can be written there: a clear error.
 */
async function delegationTarget(identifier: string, record: string, deps: LocateDeps): Promise<string | null> {
  let target = cleanName(await deps.cnameOf(record));
  if (!target || !isDelegationEndpoint(target)) return null;
  const seen = new Set([record, target]);
  for (let hop = 1; hop < MAX_DELEGATION_HOPS; hop++) {
    const next = cleanName(await deps.cnameOf(target));
    if (!next) return target;
    if (seen.has(next)) throw new NoDnsPathError(`${identifier}: ${record} — CNAME loop at ${next}`);
    seen.add(next);
    if (!isDelegationEndpoint(next)) throw new NoDnsPathError(`${identifier}: ${record} is delegated to ${target}, itself a CNAME to ${next} (not a delegation endpoint) — no TXT can be written there`);
    target = next;
  }
  throw new NoDnsPathError(`${identifier}: ${record} — more than ${MAX_DELEGATION_HOPS} delegation hops`);
}

export async function locateTxtTarget(identifier: string, deps: LocateDeps): Promise<TxtTarget> {
  const record = challengeRecordOf(identifier);
  const domain = await deps.domainFor(baseOf(identifier));
  const target = await delegationTarget(identifier, record, deps);
  if (target) return delegatedTarget(identifier, record, target, domain?.acmeCredentialId ?? null, deps);
  if (domain?.acmeCredentialId) {
    const zone = zoneHolding(record, await deps.zonesOf(domain.acmeCredentialId));
    if (!zone) throw new NoDnsPathError(`${identifier}: the domain's own DNS credential has no zone holding ${record}`);
    return { record, fqdn: record, zone, credentialId: domain.acmeCredentialId, via: 'direct' };
  }
  if (!deps.hubCredentialId) throw new NoDnsPathError(`${identifier}: no DNS credential to answer a DNS-01 challenge (set the hub credential, or use HTTP-01)`);
  const own = zoneHolding(record, await deps.zonesOf(deps.hubCredentialId));
  if (own) return { record, fqdn: record, zone: own, credentialId: deps.hubCredentialId, via: 'hub' };
  throw new NoDnsPathError(`${identifier}: not in a zone of the hub credential and ${record} is not delegated by CNAME (set the delegation, or use HTTP-01)`);
}

/** Lot A — `_acme-challenge.<name>` is a CNAME: the TXT goes AT its target, with the credential whose zones hold it. */
async function delegatedTarget(identifier: string, record: string, target: string, directId: string | null, deps: LocateDeps): Promise<TxtTarget> {
  const hubZones = deps.hubCredentialId ? await deps.zonesOf(deps.hubCredentialId) : [];
  const direct = directId ? zoneHolding(target, await deps.zonesOf(directId)) : null;
  if (directId && direct) return { record, fqdn: target, zone: direct, credentialId: directId, via: 'delegation' };
  const hub = deps.hubCredentialId ? zoneHolding(target, hubZones) : null;
  if (deps.hubCredentialId && hub) return { record, fqdn: target, zone: hub, credentialId: deps.hubCredentialId, via: 'delegation' };
  throw new NoDnsPathError(`${identifier}: ${record} is delegated to ${target}, outside every zone of ${directId ? "the domain's own and the hub credentials" : 'the hub credential'}`);
}
