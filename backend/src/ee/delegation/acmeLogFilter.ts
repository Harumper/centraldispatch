// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation D2 — ACME log lines for a CLIENT. ACME runs on the issuing instance (the Master
 * for an internal dispatcher), whose log mixes every client's domains. A line reaches a client
 * only if it is an ACME line that names the requested domain (or a host under it) and names no
 * domain outside the client's perimeter. Each host name in the line belongs to the LONGEST
 * known domain it falls under, so a client's `example.com` never claims another client's
 * `shop.example.com`, and vice versa.
 */
import prisma from '../../config/database.js';
import { getContainerLogs } from '../../services/traefik/logsService.js';
import { scopeWhere, type Scope } from '../../utils/scope.js';
const HOST = /\*?\.?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+/gi;
const ACME = /acme|challenge|certificate|letsencrypt|legolib/i;

export function hostsIn(line: string): string[] {
  return [...line.matchAll(HOST)].map((m) => m[0].toLowerCase().replace(/^\*?\./, ''));
}

/** The known domain a host belongs to (longest suffix match), or null. */
export function ownerOf(host: string, known: string[]): string | null {
  let best: string | null = null;
  for (const d of known) {
    if ((host === d || host.endsWith(`.${d}`)) && (!best || d.length > best.length)) best = d;
  }
  return best;
}

export interface ClientAcmeFilter { domain: string; mine: string[]; known: string[] }

export function clientAcmeLines<L extends { message: string }>(lines: L[], f: ClientAcmeFilter): L[] {
  const domain = f.domain.toLowerCase();
  const mine = new Set(f.mine.map((d) => d.toLowerCase()));
  const known = [...new Set([...f.known, ...f.mine].map((d) => d.toLowerCase()))];
  return lines.filter((l) => {
    if (!ACME.test(l.message)) return false;
    const owners = hostsIn(l.message).map((h) => ownerOf(h, known)).filter((o): o is string => o !== null);
    return owners.includes(domain) && owners.every((o) => mine.has(o));
  });
}

/**
 * Delegation D2 — a CLIENT's ACME lines. ACME runs on the issuing instance (the Master for an
 * internal dispatcher), whose log mixes every client's domains: only lines strictly about the
 * requested domain, naming no domain outside the client's perimeter, come back (acmeLogFilter).
 */
export async function clientAcmeLogs(domainId: string, scope: Scope) {
  const domain = await prisma.domain.findUnique({ where: { id: domainId }, select: { name: true, traefikId: true, traefik: { select: { role: true, parentId: true } } } });
  if (!domain?.traefikId) return { instanceId: null, lines: [] };
  const issuer = domain.traefik?.role === 'DISPATCHER' && domain.traefik.parentId ? domain.traefik.parentId : domain.traefikId;
  let lines: Array<{ type: string; message: string }>;
  try {
    lines = await getContainerLogs(issuer, { tail: 500 });
  } catch {
    return { instanceId: domain.traefikId, domain: domain.name, lines: [], error: 'ACME logs are unavailable right now' }; // no Master detail
  }
  const [mine, known] = await Promise.all([
    prisma.domain.findMany({ where: scopeWhere.domain(scope), select: { name: true } }),
    prisma.domain.findMany({ select: { name: true } }),
  ]);
  const filtered = clientAcmeLines(lines, { domain: domain.name, mine: mine.map((d) => d.name), known: known.map((d) => d.name) });
  return { instanceId: domain.traefikId, domain: domain.name, lines: filtered.slice(-40) };
}
