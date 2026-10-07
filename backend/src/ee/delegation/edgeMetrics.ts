// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation D4 — flow metrics of the hops a Master carries FOR one dispatcher, isolated
 * server-side. The Master's log/metrics aggregate every dispatcher; what belongs to one
 * dispatcher is exactly (a) the Master's service `service-dispatcher-<containerName>` and
 * (b) the Master routers generated for the dispatcher's domains. Names are derived HERE from
 * the database — never taken from the caller — and matched EXACTLY (no wildcard), so another
 * dispatcher's series can never be summed in. The Internet → Master hop (entry point) is the
 * aggregate of everyone: it is not isolable and has no endpoint.
 */
import prisma from '../../config/database.js';
import { domainSlug } from '../../services/traefik/naming.js';
import { perHostTargets } from '../../services/traefik/acmeModes.js';
import { parsePrometheusText, readTraefikMetrics, summarizeFlow, type FlowFilter } from '../../services/traefik/traefikMetrics.js';

export type EdgeHop = 'dispatcher' | 'domain';

/** Exact Master router names of a dispatcher-owned domain (root, wildcard, per-host). */
export function masterRoutersFor(domain: { name: string; routes?: Array<{ subdomain?: string | null; name?: string }> }): string[] {
  const slug = domainSlug(domain.name);
  const hosts = perHostTargets(domain).hosts.filter((h) => h !== domain.name);
  return [`router-${slug}-root`, `router-${slug}-wildcard`, ...hosts.map((h) => `router-${slug}-host-${domainSlug(h.slice(0, h.length - domain.name.length - 1))}`)];
}

export class EdgeMetricsError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

/** The filter for one hop of dispatcher `instanceId`, or an error (404 domain not on it, 400 bad hop). */
async function edgeFilter(instance: { id: string; containerName: string }, hop: EdgeHop, domainId?: string): Promise<FlowFilter> {
  if (hop === 'dispatcher') return { service: `service-dispatcher-${instance.containerName}` };
  if (!domainId) throw new EdgeMetricsError(400, 'domainId is required for hop=domain');
  const domain = await prisma.domain.findFirst({ where: { id: domainId, traefikId: instance.id }, select: { name: true, routes: { select: { subdomain: true, name: true } } } });
  if (!domain) throw new EdgeMetricsError(404, 'Domain not found');
  return { routers: masterRoutersFor(domain) };
}

export async function readEdgeMetrics(instanceId: string, hop: EdgeHop, domainId?: string, read: typeof readTraefikMetrics = readTraefikMetrics) {
  const instance = await prisma.traefikInstance.findUnique({ where: { id: instanceId }, select: { id: true, name: true, containerName: true, parentId: true } });
  if (!instance) throw new EdgeMetricsError(404, 'Instance not found');
  const base = { instance: { id: instance.id, name: instance.name }, sampledAt: new Date().toISOString() };
  const filter = await edgeFilter(instance, hop, domainId);
  if (!instance.parentId) return { ...base, available: false, reason: 'Not behind a Master' };
  const master = await prisma.traefikInstance.findUnique({ where: { id: instance.parentId }, select: { containerName: true, metricsPort: true } });
  if (!master?.metricsPort) return { ...base, available: false, reason: 'Metrics are not enabled on the Master' };
  const metrics = await read(master.containerName);
  if (metrics.text === null) return { ...base, available: false, reason: 'Metrics unavailable right now' }; // no Master detail
  return { ...base, available: true, flow: summarizeFlow(parsePrometheusText(metrics.text), filter) };
}
