// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T1 — which agent deployments COVER a domain: READ-ONLY, derived, never a termination state (Domain.tlsTermination
 * keeps MASTER | DISPATCHER; nothing here writes). A deployment covers a domain when one of its names belongs to it
 * — its MOST SPECIFIC domain (domainOwnership: `api.x` declared next to `x` is its own domain, never `x`'s).
 * PROVISIONAL: derived from the deployment's names until lot T2 links a deployment to its domain (domainId).
 * Revoked agents cover nothing (their certificate is refused, nothing is pushed to them any more).
 */
import prisma from '../../config/database.js';
import { mostSpecificDomain } from '../../services/certSocle/domainOwnership.js';
import { agentHealth } from './agentRegistry.js';

export interface DomainCoverage {
  deploymentId: string;
  /** The deployment's names that belong to this domain (not its other domains'). */
  names: string[];
  lastInstalledAt: Date | null;
  lastError: string | null;
  agent: { id: string; name: string; health: ReturnType<typeof agentHealth> };
  backend: { id: string; name: string } | null;
}

const clean = (n: string) => n.trim().toLowerCase().replace(/\.$/, '');

/** Pure: the names of `names` whose most specific domain (among `all`) is `domain`. */
export function namesOf(names: string[], domain: string, all: string[]): string[] {
  const d = clean(domain);
  return names.filter((n) => mostSpecificDomain(n, all) === d);
}

/** Every domain's covering deployments, by domain id — domains no deployment covers are absent. */
export async function coverageByDomain(): Promise<Record<string, DomainCoverage[]>> {
  const [domains, rows] = await Promise.all([
    prisma.domain.findMany({ select: { id: true, name: true } }),
    prisma.agentDeployment.findMany({
      where: { consumer: { backendId: { not: null }, revokedAt: null } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, names: true, lastInstalledAt: true, lastError: true, consumer: { select: { id: true, name: true, revokedAt: true, lastUsedAt: true, agentUpdateError: true, backend: { select: { id: true, name: true } } } } },
    }),
  ]);
  const all = domains.map((d) => clean(d.name));
  const out: Record<string, DomainCoverage[]> = {};
  for (const d of domains) {
    for (const r of rows) {
      const names = namesOf(r.names, d.name, all);
      if (!names.length) continue;
      (out[d.id] ??= []).push({
        deploymentId: r.id, names, lastInstalledAt: r.lastInstalledAt, lastError: r.lastError,
        agent: { id: r.consumer.id, name: r.consumer.name, health: agentHealth(r.consumer, [r]) },
        backend: r.consumer.backend,
      });
    }
  }
  return out;
}
