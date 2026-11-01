// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot passthrough (option B), P2 — set or clear `Route.tlsPassthrough` (the backend terminates the host's public TLS).
 * Setting it is refused, by name, on every blocker of the core matrix (services/traefik/passthroughGuard.ts); clearing
 * it is always allowed. The termination state is only READ (never written); the generation (P3) applies the flag.
 */
import prisma from '../../config/database.js';
import traefikService from '../../services/traefikService.js';
import { passthroughBlockers, PASSTHROUGH_MESSAGES, type PassthroughBlocker, type PassthroughContext } from '../../services/traefik/passthroughGuard.js';

export class PassthroughError extends Error {
  constructor(public code: 'NOT_FOUND' | 'BLOCKED', message: string, public blockers: PassthroughBlocker[] = []) { super(message); }
}

/** The matrix's inputs for a route (null: no such route). */
export async function passthroughContext(routeId: string): Promise<PassthroughContext | null> {
  const route = await prisma.route.findUnique({
    where: { id: routeId },
    select: {
      id: true, type: true, subdomain: true, pathPrefix: true, tlsEnabled: true,
      service: { select: { backends: { select: { backendId: true, protocol: true } } } },
      domain: {
        select: {
          id: true, wafEnabled: true, tlsTermination: true, certificateType: true, traefik: { select: { role: true, parentId: true } },
          routes: { where: { id: { not: routeId }, enabled: true, type: 'HTTP' }, select: { subdomain: true } },
        },
      },
    },
  });
  if (!route) return null;
  const deployments = await prisma.agentDeployment.findMany({
    where: { domainId: route.domain.id, consumer: { revokedAt: null, backendId: { not: null } } },
    select: { consumer: { select: { backendId: true } } },
  });
  const { domain } = route;
  return {
    route: { id: route.id, type: route.type, subdomain: route.subdomain, pathPrefix: route.pathPrefix, tlsEnabled: route.tlsEnabled },
    domain: { wafEnabled: domain.wafEnabled, tlsTermination: domain.tlsTermination, certificateType: domain.certificateType, traefik: domain.traefik, otherRoutes: domain.routes },
    agentBackendIds: deployments.map((d) => d.consumer.backendId).filter((b): b is string => !!b),
    junctions: route.service?.backends ?? [],
  };
}

/** Set (after the matrix) or clear the flag; the domain's instance is regenerated. */
export async function setPassthrough(routeId: string, enabled: boolean): Promise<{ id: string; tlsPassthrough: boolean }> {
  const ctx = await passthroughContext(routeId);
  if (!ctx) throw new PassthroughError('NOT_FOUND', 'route not found');
  if (enabled) {
    const blockers = passthroughBlockers(ctx);
    if (blockers.length) throw new PassthroughError('BLOCKED', `Passthrough refused: ${blockers.map((b) => PASSTHROUGH_MESSAGES[b]).join('; ')}`, blockers);
  }
  const out = await prisma.route.update({ where: { id: routeId }, data: { tlsPassthrough: enabled }, select: { id: true, tlsPassthrough: true, domain: { select: { traefikId: true } } } });
  if (out.domain.traefikId) traefikService.autoApplyConfig(out.domain.traefikId).catch((e) => console.error('[Agent] passthrough: config apply failed:', (e as Error).message));
  return { id: out.id, tlsPassthrough: out.tlsPassthrough };
}
