// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Split-DNS S1 — the wildcard-cascade TXT "blocker".
 *
 * A split-DNS domain (lab.example.com) resolves internally only. The public
 * wildcard `*.example.com` may cascade into `x.lab.example.com` on permissive
 * recursive resolvers → leak. A TXT record on the parent label (`lab`) makes
 * the label an explicit node, so the wildcard stops cascading below it. Its
 * PRESENCE is what matters, not its value. Nothing is written here: the TXT is
 * created by hand at the DNS provider (like the `_acme-challenge` CNAME).
 *
 * Verification, all injected (pure):
 *  (a) TXT present on `<name>` as seen by the authoritative NS of the parent zone;
 *  (b) non-cascade probe `probe-<random>.<name>` A → NXDOMAIN, measured on TWO
 *      planes reported separately: the authoritative NS (zone structure) and the
 *      public recursive resolvers (where the cascade actually leaks).
 */
import { findAuthoritativeNameservers, classifyProbe, type ResolverPort, type ProbeOutcome } from '../acme/authoritativeResolver.js';
import { normalizeZone } from '../acme/delegationZone.js';

export const BLOCKER_TXT_VALUE = 'Reserved for local resolution only - see internal Technitium DNS';
export const PUBLIC_PROBE_RESOLVERS = ['1.1.1.1', '8.8.8.8'];

export interface BlockerCheckDeps {
  resolver: ResolverPort;
  publicResolvers?: string[];
  /** Random probe label (injected for deterministic tests). */
  probeLabel?: () => string;
}

export interface BlockerCheckResult {
  name: string;
  /** Relative label to create the TXT on (e.g. `lab`), inside `parentZone`. */
  label: string;
  parentZone: string;
  expectedTxt: string;
  txtPresent: boolean;
  txtValue: string | null;
  probeName: string;
  cascadeAuthoritative: ProbeOutcome;
  cascadePublic: Array<{ resolver: string; result: ProbeOutcome }>;
  nameservers: string[];
  /** Every plane green: TXT present, no leak anywhere. */
  ok: boolean;
  warning: string | null;
}

export async function checkBlocker(rawName: string, deps: BlockerCheckDeps): Promise<BlockerCheckResult> {
  const name = normalizeZone(rawName);
  const [label, ...rest] = name.split('.');
  const parentGuess = rest.join('.');
  const probeName = `${deps.probeLabel ? deps.probeLabel() : `probe-${Math.random().toString(36).slice(2, 10)}`}.${name}`;
  const publicResolvers = deps.publicResolvers ?? PUBLIC_PROBE_RESOLVERS;

  const base: BlockerCheckResult = {
    name, label, parentZone: parentGuess, expectedTxt: BLOCKER_TXT_VALUE, txtPresent: false, txtValue: null,
    probeName, cascadeAuthoritative: 'error', cascadePublic: [], nameservers: [], ok: false, warning: null,
  };
  if (rest.length < 2) {
    return { ...base, warning: `${name} is an apex, not a sub-domain: a blocker only applies to a label inside a parent zone` };
  }

  // Public plane first: independent of the authoritative discovery.
  base.cascadePublic = await Promise.all(publicResolvers.map(async (resolver) => ({
    resolver, result: await classifyProbe(() => deps.resolver.resolve4On(resolver, probeName)),
  })));

  try {
    const { zone, hosts, ips } = await findAuthoritativeNameservers(parentGuess, deps.resolver);
    base.parentZone = zone;
    base.nameservers = hosts;
    // The label is relative to the zone actually found (e.g. `a.lab` if the zone is example.com).
    base.label = name.endsWith(`.${zone}`) ? name.slice(0, -(zone.length + 1)) : label;

    const txtPerNs = await Promise.all(ips.map(ip => deps.resolver.resolveTxtOn(ip, name).catch(() => [] as string[])));
    const txtOnAll = txtPerNs.length > 0 ? txtPerNs.reduce((acc, vs) => acc.filter(v => vs.includes(v))) : [];
    base.txtPresent = txtOnAll.length > 0;
    base.txtValue = txtOnAll[0] ?? txtPerNs.find(vs => vs.length > 0)?.[0] ?? null;
    if (!base.txtPresent && base.txtValue) base.warning = 'TXT seen on some authoritative servers only (propagating)';

    const probes = await Promise.all(ips.map(ip => classifyProbe(() => deps.resolver.resolve4On(ip, probeName))));
    base.cascadeAuthoritative = probes.includes('leaks') ? 'leaks' : probes.every(p => p === 'error') ? 'error' : 'nxdomain';
  } catch (error) {
    base.warning = `authoritative lookup failed: ${error instanceof Error ? error.message : String(error)}`;
  }

  base.ok = base.txtPresent && base.cascadeAuthoritative === 'nxdomain' && base.cascadePublic.every(p => p.result === 'nxdomain');
  return base;
}
