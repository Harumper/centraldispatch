// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Deterministic, collision-free slug for a domain name used in generated
 * router/middleware names. Plain `.`→`-` mapped `a-b.com` and `a.b.com` to the
 * same slug (the second silently overwrote the first): dashes are doubled
 * first, so `a-b.com` → `a--b-com` and `a.b.com` → `a-b-com`.
 */
export function domainSlug(name: string): string {
  return name.replace(/-/g, '--').replace(/\./g, '-');
}
