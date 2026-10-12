// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — what the Master's perimeter needs: the domains of every Master and of their
 * dispatchers (the Master terminates their TLS); local-suffix ones have no public certificate.
 * DNS_WILDCARD → `name` + `*.name` over DNS-01; HTTP_PER_HOST → the hosts of its enabled routes
 * over HTTP-01. A planned name is MISSING only when no served certificate COVERS it (exact name or
 * one-label wildcard) — so certificates imported from acme.json (lot 2), whatever their grouping,
 * are never re-issued. `issueMissing` issues the missing sets, bounded. Lot 5: a domain terminated by
 * its Dispatcher is CD's to issue only in CENTRAL custody.
 */
import prisma from '../../config/database.js';
import { isLocalSuffixName } from '../dns/localSuffixes.js';
import { normalizeNames } from './certNames.js';
import { issueAndStore, type IssuedSummary } from './certIssuance.js';
import { covers, servedRows } from './master/certFiles.js';
import type { Challenge } from './certStore.js';
import { FULLY_AT_DISPATCHER_WHERE, CENTRAL_DISPATCHER_WHERE } from '../traefik/dispatcherTls/termination.js';
import { perHostTargets } from '../traefik/acmeModes.js';

export { CENTRAL_DISPATCHER_WHERE };

export interface PlannedCert { names: string[]; challenge: Challenge }
interface DomainRow { name: string; certMode: string | null; wildcardSans?: string[] | null; routes: Array<{ subdomain: string | null; enabled: boolean }> }

const valid = (names: string[]) => { try { return normalizeNames(names); } catch { return null; } };

/**
 * Lot C1 — the SAME names Traefik serves for the domain: HTTP_PER_HOST = perHostTargets (the apex
 * always, each concrete host of an enabled route, never a wildcard route — HTTP-01 cannot validate
 * one); DNS_WILDCARD = main + `*.main` + the domain's wildcardSans (the Master's router tls.domains).
 */
export function planFromDomains(domains: DomainRow[], isLocal: (name: string) => boolean = isLocalSuffixName): PlannedCert[] {
  const out: PlannedCert[] = [];
  for (const d of domains) {
    if (isLocal(d.name)) continue;
    const enabled = d.routes.filter((r) => r.enabled);
    if (d.certMode === 'HTTP_PER_HOST' && enabled.length === 0) continue; // no route = no router on the Master = nothing to serve
    const names = d.certMode === 'HTTP_PER_HOST'
      ? valid(perHostTargets({ name: d.name, routes: enabled }).hosts)
      : valid([d.name, `*.${d.name}`, ...(d.wildcardSans ?? [])]);
    if (names?.length) out.push({ names, challenge: d.certMode === 'HTTP_PER_HOST' ? 'HTTP01' : 'DNS01' });
  }
  return out;
}

/** Sets with at least one name no certificate covers (DNS-01 sets re-issued whole, HTTP-01 only the uncovered hosts). */
export function uncoveredSets(plan: PlannedCert[], served: Array<{ names: string[] }>): PlannedCert[] {
  return plan.flatMap((p) => {
    const uncovered = p.names.filter((n) => !served.some((s) => covers(s.names, n)));
    return uncovered.length ? [{ names: p.challenge === 'DNS01' ? p.names : uncovered, challenge: p.challenge }] : [];
  });
}

/**
 * The domains whose certificate CD holds. Files mode: every domain terminated by a Master (its own
 * and its dispatchers'); always: the CENTRAL Dispatcher-terminated ones. NEVER an ISOLATED domain
 * wished AND active at its Dispatcher — its key is born there and must not exist here (lot C2: during
 * a handover the Master still terminates it, so it still needs its certificate).
 */
export async function masterPerimeterPlan(filesMode: boolean = true): Promise<PlannedCert[]> {
  const domains = await prisma.domain.findMany({
    where: filesMode
      ? { traefik: { OR: [{ role: 'MASTER' }, { parent: { role: 'MASTER' } }] }, NOT: { ...FULLY_AT_DISPATCHER_WHERE, dispatcherCustody: 'ISOLATED' } } // lot C2: while a handover is pending the Master still terminates
      : CENTRAL_DISPATCHER_WHERE,
    select: { name: true, certMode: true, wildcardSans: true, routes: { select: { subdomain: true, enabled: true } } },
  });
  return planFromDomains(domains);
}

export async function issueMissing(opts: { max?: number; issue?: typeof issueAndStore; filesMode?: boolean } = {}): Promise<{ planned: number; missing: number; issued: IssuedSummary[]; errors: string[] }> {
  const plan = await masterPerimeterPlan(opts.filesMode ?? true);
  const missing = uncoveredSets(plan, await servedRows());
  const issued: IssuedSummary[] = []; const errors: string[] = [];
  for (const p of missing.slice(0, opts.max ?? 3)) {
    try { issued.push(await (opts.issue ?? issueAndStore)({ names: p.names, challenge: p.challenge })); }
    catch (error) { errors.push(`${p.names.join(',')}: ${(error as Error).message}`); }
  }
  return { planned: plan.length, missing: missing.length, issued, errors };
}
