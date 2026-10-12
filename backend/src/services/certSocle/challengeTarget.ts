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
 * The shared target is safe: a TXT is ADDED (never replaced) and withdrawn by its exact value (dnsTxt.ts).
 * Lot C2 — a BROKERED consumer's name (lot 4) never follows a CNAME the consumer chose: pointed at
 * `_acme-challenge.<a hub domain>`, it would have CD write the consumer's value there and get that
 * domain's certificate issued to the consumer. Its only accepted delegation is the target CD derives
 * for the name under the delegation zone (`brokerDelegationTarget`) — a label that is never
 * `_acme-challenge`, so its TXT validates nothing but the names delegated to it.
 */
import { createHash } from 'node:crypto';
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
  /** The hub's delegation zone (settings.acmeDelegationZone) — where brokered delegations point. */
  delegationZone?: string | null;
}

export interface LocateOptions { brokered?: boolean }

/** Lot C2 — the CNAME target CD derives for a brokered name: `<32 hex of sha256(name)>.<delegation zone>`. */
export function brokerDelegationTarget(name: string, zone: string): string {
  const base = baseOf(name.trim().toLowerCase().replace(/\.$/, ''));
  return `${createHash('sha256').update(base).digest('hex').slice(0, 32)}.${zone.toLowerCase().replace(/\.$/, '')}`;
}

export class NoDnsPathError extends Error {}

/** The most specific zone holding `fqdn`, or null. */
export function zoneHolding(fqdn: string, zones: string[]): string | null {
  const name = fqdn.toLowerCase();
  return zones.map((z) => z.toLowerCase().replace(/\.$/, ''))
    .filter((z) => name === z || name.endsWith(`.${z}`))
    .sort((a, b) => b.length - a.length)[0] ?? null;
}

export async function locateTxtTarget(identifier: string, deps: LocateDeps, opts: LocateOptions = {}): Promise<TxtTarget> {
  const record = challengeRecordOf(identifier);
  const domain = await deps.domainFor(baseOf(identifier));
  const target = (await deps.cnameOf(record))?.toLowerCase().replace(/\.$/, '') ?? null; // a CNAME may end with a dot
  if (target) return delegatedTarget(identifier, record, target, domain?.acmeCredentialId ?? null, deps, opts);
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
async function delegatedTarget(identifier: string, record: string, target: string, directId: string | null, deps: LocateDeps, opts: LocateOptions): Promise<TxtTarget> {
  const hubZones = deps.hubCredentialId ? await deps.zonesOf(deps.hubCredentialId) : [];
  if (opts.brokered) assertBrokeredTarget(identifier, record, target, deps.delegationZone ?? null, hubZones); // lot C2, on the target
  const direct = directId && !opts.brokered ? zoneHolding(target, await deps.zonesOf(directId)) : null;
  if (directId && direct) return { record, fqdn: target, zone: direct, credentialId: directId, via: 'delegation' };
  const hub = deps.hubCredentialId ? zoneHolding(target, hubZones) : null;
  if (deps.hubCredentialId && hub) return { record, fqdn: target, zone: hub, credentialId: deps.hubCredentialId, via: 'delegation' };
  throw new NoDnsPathError(`${identifier}: ${record} is delegated to ${target}, outside every zone of ${directId ? "the domain's own and the hub credentials" : 'the hub credential'}`);
}

/** A brokered delegation must point EXACTLY at the target CD derives, under a delegation zone the hub manages. */
function assertBrokeredTarget(identifier: string, record: string, target: string, zone: string | null, hubZones: string[]): void {
  if (!zone || !zoneHolding(zone, hubZones)) throw new NoDnsPathError(`${identifier}: a brokered name may be delegated only under the hub's delegation zone, and none is configured`);
  const expected = brokerDelegationTarget(identifier, zone);
  if (target !== expected) throw new NoDnsPathError(`${identifier}: ${record} points at ${target} — a brokered name may only be delegated to ${expected}`);
}
