// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T1 — which agent deployments COVER a domain: READ-ONLY, never a termination state (Domain.tlsTermination keeps
 * MASTER | DISPATCHER; nothing here writes). Lot T3.1: a deployment covers the domain it is ATTACHED to (`domainId`).
 * Lot T3.3b: `domainId` is NOT NULL — every deployment has one, the fallback by names is gone.
 * Revoked agents cover nothing (their certificate is refused, nothing is pushed to them any more).
 */
import prisma from '../../config/database.js';
import { agentHealth } from './agentRegistry.js';

export interface DomainCoverage {
  deploymentId: string;
  /** The names the deployment serves — all of its ONE domain (lot T3.1). */
  names: string[];
  lastInstalledAt: Date | null;
  lastError: string | null;
  agent: { id: string; name: string; health: ReturnType<typeof agentHealth> };
  backend: { id: string; name: string } | null;
}

/** Every domain's covering deployments, by domain id — domains no deployment covers are absent. */
export async function coverageByDomain(): Promise<Record<string, DomainCoverage[]>> {
  const rows = await prisma.agentDeployment.findMany({
    where: { consumer: { backendId: { not: null }, revokedAt: null } },
    orderBy: { createdAt: 'asc' },
    select: { id: true, domainId: true, names: true, lastInstalledAt: true, lastError: true, consumer: { select: { id: true, name: true, revokedAt: true, lastUsedAt: true, agentUpdateError: true, backend: { select: { id: true, name: true } } } } },
  });
  const out: Record<string, DomainCoverage[]> = {};
  for (const r of rows) {
    (out[r.domainId] ??= []).push({
      deploymentId: r.id, names: r.names, lastInstalledAt: r.lastInstalledAt, lastError: r.lastError,
      agent: { id: r.consumer.id, name: r.consumer.name, health: agentHealth(r.consumer, [r]) },
      backend: r.consumer.backend,
    });
  }
  return out;
}
