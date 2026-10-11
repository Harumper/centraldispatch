// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C2 — which CD domain a name belongs to: the MOST SPECIFIC one. `api.x` declared next to `x` is
 * its own domain (its own termination, its own owner): a perimeter, a Dispatcher or the Master holding
 * `x` must never get `api.x` through the suffix. A wildcard `*.d` also covers every domain one label
 * below `d` (`*.x` is valid for `api.x`): it belongs to a scope only when none of those is foreign.
 * Pure; the async loader reads every domain name once.
 */
import prisma from '../../config/database.js';

const clean = (n: string) => n.trim().toLowerCase().replace(/\.$/, '');

/** The most specific domain `name` equals or falls under (a wildcard counts as its base), or null. */
export function mostSpecificDomain(name: string, domains: string[]): string | null {
  const base = clean(name).replace(/^\*\./, '');
  return domains.map(clean).filter((d) => base === d || base.endsWith(`.${d}`)).sort((a, b) => b.length - a.length)[0] ?? null;
}

/** The domains a wildcard `*.d` also covers: exactly one label below `d`. */
const coveredBy = (wildcardBase: string, domains: string[]) =>
  domains.map(clean).filter((d) => d.endsWith(`.${wildcardBase}`) && !d.slice(0, -(wildcardBase.length + 1)).includes('.'));

/**
 * Does `name` belong to `scope` (a set of domain names), given EVERY CD domain (`all`)? Its most
 * specific domain must be in the scope, and a wildcard must not also cover a domain outside it.
 */
export function belongsTo(name: string, scope: string[], all: string[]): boolean {
  const inScope = new Set(scope.map(clean));
  const universe = [...new Set([...all.map(clean), ...inScope])];
  const owner = mostSpecificDomain(name, universe);
  if (!owner || !inScope.has(owner)) return false;
  const n = clean(name);
  return !n.startsWith('*.') || coveredBy(n.slice(2), universe).every((d) => inScope.has(d));
}

/** The names of a set that do NOT belong to the scope. */
export const outsideOf = (names: string[], scope: string[], all: string[]): string[] => names.filter((n) => !belongsTo(n, scope, all));

/** Every CD domain name (lower-case) — the universe the checks above need. */
export async function allDomainNames(): Promise<string[]> {
  return (await prisma.domain.findMany({ select: { name: true } })).map((d) => clean(d.name));
}
