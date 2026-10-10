// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — name sets. A certificate is identified by its names, normalized
 * (lower-case, no trailing dot, de-duplicated, sorted): the same set always yields the same
 * nameKey, whatever order it was asked in. Only DNS names and `*.` wildcards are accepted.
 */
const LABEL = '[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?';
const NAME = new RegExp(`^(\\*\\.)?(${LABEL}\\.)+${LABEL}$`);

export class CertNameError extends Error {}

export function normalizeNames(names: string[]): string[] {
  const out = [...new Set(names.map((n) => n.trim().toLowerCase().replace(/\.$/, '')))].sort();
  if (out.length === 0) throw new CertNameError('a certificate needs at least one name');
  if (out.length > 100) throw new CertNameError('at most 100 names per certificate (Let\'s Encrypt limit)');
  const bad = out.filter((n) => n.length > 253 || !NAME.test(n));
  if (bad.length) throw new CertNameError(`invalid certificate name(s): ${bad.join(', ')}`);
  return out;
}

export const nameKeyOf = (names: string[]): string => normalizeNames(names).join(',');

/** `*.a.example.com` → `a.example.com`: the name an authorization (and its challenge) is about. */
export const baseOf = (name: string): string => name.replace(/^\*\./, '');

/** The DNS-01 record of a name: `_acme-challenge.<base>`. */
export const challengeRecordOf = (name: string): string => `_acme-challenge.${baseOf(name)}`;

/**
 * The domain a name set is accounted to for rate limits: the longest known CD domain it falls
 * under (most specific), else its last two labels.
 */
export function baseDomainOf(names: string[], knownDomains: string[]): string {
  const first = baseOf(normalizeNames(names)[0]);
  const known = knownDomains.map((d) => d.toLowerCase())
    .filter((d) => first === d || first.endsWith(`.${d}`))
    .sort((a, b) => b.length - a.length)[0];
  return known ?? first.split('.').slice(-2).join('.');
}
