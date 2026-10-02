// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 3 ACME — "is this domain's `_acme-challenge` delegated to the hub?"
 *
 * The Master issues every certificate with the hub credential (lego, DNS-01),
 * so a public domain must delegate `_acme-challenge.<domain>` by CNAME to
 * `_acme-challenge.<hub zone>` (settings.acmeDelegationZone) — unless the
 * domain itself lives in a zone of the hub account (no CNAME needed), or is a
 * local-suffix domain (no public zone, no ACME at all). Pure: every dependency is injected.
 */
import { resolveCnameAuthoritative, type ResolverPort } from './authoritativeResolver.js';
import { normalizeZone } from './delegationZone.js';

export const CHALLENGE_LABEL = '_acme-challenge';

export interface DelegationCheckDeps {
  hubZone: string | null;
  isLocalDomain: (name: string) => boolean;
  /** Zones of the hub credential's account (null when no emission credential). */
  listHubZones: (() => Promise<string[]>) | null;
  resolver: ResolverPort;
  listTimeoutMs?: number;
}

export interface DelegationCheckResult {
  name: string;
  /** Local suffix → no public zone, no ACME challenge at all. */
  local: boolean;
  hubZone: string | null;
  /** The domain is inside a zone of the hub account: lego writes the TXT directly, no CNAME needed. */
  managedByHub: boolean;
  expectedCname: string | null;
  foundCname: string | null;
  /** CNAME present and pointing at the hub (or no CNAME needed). */
  delegated: boolean;
  nameservers: string[];
  warning: string | null;
}

export async function checkDelegation(rawName: string, deps: DelegationCheckDeps): Promise<DelegationCheckResult> {
  const name = normalizeZone(rawName);
  const base: DelegationCheckResult = {
    name, local: false, hubZone: deps.hubZone ? normalizeZone(deps.hubZone) : null, managedByHub: false,
    expectedCname: null, foundCname: null, delegated: false, nameservers: [], warning: null,
  };
  if (deps.isLocalDomain(name)) return { ...base, local: true, delegated: true };

  if (deps.listHubZones) {
    try {
      const zones = (await withTimeout(deps.listHubZones(), deps.listTimeoutMs ?? 8_000)).map(normalizeZone);
      if (zones.some(z => name === z || name.endsWith(`.${z}`))) return { ...base, managedByHub: true, delegated: true };
    } catch (error) {
      base.warning = `hub zones could not be listed (${error instanceof Error ? error.message : String(error)})`;
    }
  }

  if (!base.hubZone) {
    return { ...base, warning: joinWarnings(base.warning, 'no delegation zone configured (Settings → Certificates)') };
  }
  const expectedCname = `${CHALLENGE_LABEL}.${base.hubZone}`;
  try {
    const { nameservers, values } = await resolveCnameAuthoritative(`${CHALLENGE_LABEL}.${name}`, deps.resolver);
    const foundCname = values[0] ?? null;
    return { ...base, expectedCname, foundCname, nameservers, delegated: values.includes(expectedCname) };
  } catch (error) {
    return { ...base, expectedCname, warning: joinWarnings(base.warning, `DNS lookup failed: ${error instanceof Error ? error.message : String(error)}`) };
  }
}

function joinWarnings(a: string | null, b: string): string { return a ? `${a}; ${b}` : b; }

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`OVH did not answer within ${ms}ms`)), ms); });
  return Promise.race([p, timeout]).finally(() => { if (timer) clearTimeout(timer); });
}
