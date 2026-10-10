// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — what the perimeter needs, from the CD domains (local-suffix ones have no
 * public certificate): DNS_WILDCARD → one certificate `name` + `*.name` over DNS-01; HTTP_PER_HOST
 * → one certificate with the hosts of its enabled routes over HTTP-01. `issueMissing` issues the
 * planned sets that have no row yet for the current directory — bounded, called on demand (no
 * schedule in lot 1: HTTP-01 only completes once the Master forwards the challenge path, lot 2).
 */
import prisma from '../../config/database.js';
import { isLocalSuffixName } from '../dns/localSuffixes.js';
import { normalizeNames, nameKeyOf } from './certNames.js';
import { acmeDirectory } from './certDirectory.js';
import { issueAndStore, type IssuedSummary } from './certIssuance.js';
import type { Challenge } from './certStore.js';

export interface PlannedCert { names: string[]; challenge: Challenge }
interface DomainRow { name: string; certMode: string | null; routes: Array<{ subdomain: string | null; enabled: boolean }> }

const hostOf = (sub: string | null, domain: string) => (!sub || sub === '@' ? domain : `${sub}.${domain}`);
const valid = (names: string[]) => { try { return normalizeNames(names); } catch { return null; } };

export function planFromDomains(domains: DomainRow[], isLocal: (name: string) => boolean = isLocalSuffixName): PlannedCert[] {
  const out: PlannedCert[] = [];
  for (const d of domains) {
    if (isLocal(d.name)) continue;
    const names = d.certMode === 'HTTP_PER_HOST'
      ? valid(d.routes.filter((r) => r.enabled).map((r) => hostOf(r.subdomain, d.name)))
      : valid([d.name, `*.${d.name}`]);
    if (names?.length) out.push({ names, challenge: d.certMode === 'HTTP_PER_HOST' ? 'HTTP01' : 'DNS01' });
  }
  return out;
}

export async function issueMissing(opts: { max?: number; issue?: typeof issueAndStore } = {}): Promise<{ planned: number; missing: number; issued: IssuedSummary[]; errors: string[] }> {
  const directory = acmeDirectory();
  const domains = await prisma.domain.findMany({ select: { name: true, certMode: true, routes: { select: { subdomain: true, enabled: true } } } });
  const plan = planFromDomains(domains);
  const have = new Set((await prisma.issuedCertificate.findMany({ where: { directory }, select: { nameKey: true } })).map((r) => r.nameKey));
  const missing = plan.filter((p) => !have.has(nameKeyOf(p.names)));
  const issued: IssuedSummary[] = []; const errors: string[] = [];
  for (const p of missing.slice(0, opts.max ?? 3)) {
    try { issued.push(await (opts.issue ?? issueAndStore)({ names: p.names, challenge: p.challenge })); }
    catch (error) { errors.push(`${p.names.join(',')}: ${(error as Error).message}`); }
  }
  return { planned: plan.length, missing: missing.length, issued, errors };
}
