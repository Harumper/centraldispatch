// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Front mirror of backend services/traefik/portConflicts.ts: which host ports an instance
 * publishes (single Docker host). Used to warn before submitting; the API stays the authority.
 */
import type { TraefikInstance } from '../types/models';

export interface PortCandidate {
  role: string;
  parentId?: string | null;
  httpPort: number;
  httpsPort: number;
  dashboardPort?: number | null;
  metricsPort?: number | null;
  entryPoints?: Array<{ port: number; transport?: string }>;
}
export interface PortClash { port: number; proto: 'tcp' | 'udp'; instance: string }

export function publishedPorts(i: PortCandidate): Array<{ port: number; proto: 'tcp' | 'udp' }> {
  const out: Array<{ port: number; proto: 'tcp' | 'udp' }> = [];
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

/** Ports of the candidate already published by one of `instances` (except `excludeId`). */
export function portClashes(candidate: PortCandidate, instances: TraefikInstance[] | undefined, excludeId?: string): PortClash[] {
  const mine = publishedPorts(candidate);
  const clashes: PortClash[] = [];
  for (const other of instances ?? []) {
    if (other.id === excludeId) continue;
    for (const p of publishedPorts(other as unknown as PortCandidate)) {
      if (mine.some((m) => m.port === p.port && m.proto === p.proto)) clashes.push({ ...p, instance: other.name });
    }
  }
  return clashes;
}
