// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Host-port conflicts between instances. CentralDispatch drives a single Docker host, so
 * two instances publishing the same port always break the second deployment: refuse it
 * up front. `publishedPorts` mirrors composeGenerator exactly (what really gets bound).
 */
import prisma from '../../config/database.js';

export interface PortInstance {
  role: string;
  parentId: string | null;
  httpPort: number;
  httpsPort: number;
  dashboardPort: number | null;
  metricsPort: number | null;
  entryPoints?: Array<{ port: number; transport: string }>;
}

export interface PublishedPort { port: number; proto: 'tcp' | 'udp' }
export interface PortConflict extends PublishedPort { instance: string }

/** Ports bound on the host (composeGenerator): internal dispatchers publish only metrics. */
export function publishedPorts(i: PortInstance): PublishedPort[] {
  const out: PublishedPort[] = [];
  const internal = i.role === 'DISPATCHER' && !!i.parentId;
  if (!internal) {
    if (i.entryPoints && i.entryPoints.length > 0) {
      for (const ep of i.entryPoints) out.push({ port: ep.port, proto: ep.transport === 'UDP' ? 'udp' : 'tcp' });
    } else {
      out.push({ port: i.httpPort, proto: 'tcp' }, { port: i.httpsPort, proto: 'tcp' });
    }
    if (i.dashboardPort) out.push({ port: i.dashboardPort, proto: 'tcp' });
  }
  if (i.metricsPort) out.push({ port: i.metricsPort, proto: 'tcp' });
  return out;
}

/** Ports of `candidate` already published by ANOTHER instance (`excludeId` = the candidate itself). */
export async function findPortConflicts(candidate: PortInstance, excludeId?: string): Promise<PortConflict[]> {
  const mine = publishedPorts(candidate);
  if (mine.length === 0) return [];
  const others = await prisma.traefikInstance.findMany({
    where: excludeId ? { id: { not: excludeId } } : {},
    select: { name: true, role: true, parentId: true, httpPort: true, httpsPort: true, dashboardPort: true, metricsPort: true, entryPoints: { select: { port: true, transport: true } } },
  });
  const conflicts: PortConflict[] = [];
  for (const other of others) {
    for (const p of publishedPorts(other)) {
      if (mine.some((m) => m.port === p.port && m.proto === p.proto)) conflicts.push({ ...p, instance: other.name });
    }
  }
  return conflicts;
}

/** 409 body: which ports, used by which instance. */
export function portConflictBody(conflicts: PortConflict[]) {
  const list = conflicts.map((c) => `${c.port}/${c.proto} (${c.instance})`).join(', ');
  return { error: `Port already published on this host by another instance: ${list}`, code: 'PORT_CONFLICT', conflicts };
}
