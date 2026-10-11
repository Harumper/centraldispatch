// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — WHERE a DNS-01 TXT is written, for one identifier (pure, deps injected):
 *  1. direct: the CD domain the name belongs to has its OWN emission credential (L3) → the TXT
 *     goes in that credential's zone holding `_acme-challenge.<name>`;
 *  2. hub: the record lies in a zone of the hub credential's account → written there;
 *  3. delegation: `_acme-challenge.<name>` is a CNAME (the operator delegated it, usually to
 *     `_acme-challenge.<hub zone>`) whose target lies in a hub zone → written AT the target.
 * Anything else has no DNS-01 path (→ HTTP-01, or a delegation to set up): a clear error.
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
  if (domain?.acmeCredentialId) {
    const zone = zoneHolding(record, await deps.zonesOf(domain.acmeCredentialId));
    if (!zone) throw new NoDnsPathError(`${identifier}: the domain's own DNS credential has no zone holding ${record}`);
    return { record, fqdn: record, zone, credentialId: domain.acmeCredentialId, via: 'direct' };
  }
  if (!deps.hubCredentialId) throw new NoDnsPathError(`${identifier}: no DNS credential to answer a DNS-01 challenge (set the hub credential, or use HTTP-01)`);
  const hubZones = await deps.zonesOf(deps.hubCredentialId);
  const own = zoneHolding(record, hubZones);
  if (own) return { record, fqdn: record, zone: own, credentialId: deps.hubCredentialId, via: 'hub' };
  const target = (await deps.cnameOf(record))?.toLowerCase().replace(/\.$/, '') ?? null; // a CNAME may end with a dot
  if (opts.brokered && target) assertBrokeredTarget(identifier, record, target, deps.delegationZone ?? null, hubZones);
  const delegated = target ? zoneHolding(target, hubZones) : null;
  if (target && delegated) return { record, fqdn: target, zone: delegated, credentialId: deps.hubCredentialId, via: 'delegation' };
  throw new NoDnsPathError(target
    ? `${identifier}: ${record} is delegated to ${target}, outside every zone of the hub credential`
    : `${identifier}: not in a zone of the hub credential and ${record} is not delegated by CNAME (set the delegation, or use HTTP-01)`);
}

/** A brokered delegation must point EXACTLY at the target CD derives, under a delegation zone the hub manages. */
function assertBrokeredTarget(identifier: string, record: string, target: string, zone: string | null, hubZones: string[]): void {
  if (!zone || !zoneHolding(zone, hubZones)) throw new NoDnsPathError(`${identifier}: a brokered name may be delegated only under the hub's delegation zone, and none is configured`);
  const expected = brokerDelegationTarget(identifier, zone);
  if (target !== expected) throw new NoDnsPathError(`${identifier}: ${record} points at ${target} — a brokered name may only be delegated to ${expected}`);
}
