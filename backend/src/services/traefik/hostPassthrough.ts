// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot passthrough (option B), P3 — the generation of `Route.tlsPassthrough`: the BACKEND terminates the host's public TLS.
 * ADDITIVE: on top of everything already generated (the host's HTTP routers, the https junction — the internal hop the
 * Master falls back to during a handover), one TCP router `HostSNI(host)` + `tls.passthrough` on the HTTPS :443 entry
 * point of the instance that terminates, to the agent's backend on its https junction port, + `lan-only-tcp` for a
 * LAN-only domain (the L4 fix's middleware, the same ranges). Traefik matches TCP routers by SNI BEFORE the HTTP ones on
 * the same entry point (the mechanism masterPassthrough uses): the host's HTTP routers stay, unreached; others intact.
 *
 * Where (the termination state is only READ, never written):
 *  - the Master serving the domain itself → its HTTPS entry points;
 *  - an internal Dispatcher the domain is wished AND active at (`fullyAtDispatcher`) → its terminating entry points
 *    (the Master already passes the whole domain through to it: masterPassthrough, untouched);
 *  - anywhere else (a handover either way, plain behind the Master, a standalone Dispatcher) → nothing: L7 as before.
 * The matrix (passthroughGuard.ts) is re-read here: a state that drifted since the flag was set falls back to L7.
 */
import { passthroughBlockers, type PassthroughContext } from './passthroughGuard.js';
import { fullyAtDispatcher, terminatingEntryPoints } from './dispatcherTls/termination.js';
import { safeHostName } from './dispatcherTls/masterPassthrough.js';
import { applyLanOnlyTcp, type LanOnlyPolicy } from './lanOnly.js';
import type { DynamicConfigMutable } from './dynamicConfigGenerator.js';

interface Junction { backendId: string; protocol: string; port: number; backend?: { host: string } | null }
interface PtRoute { id: string; type: string; subdomain: string; pathPrefix: string | null; tlsEnabled: boolean; tlsPassthrough?: boolean | null; service?: { backends?: Junction[] | null } | null }
interface PtDomain {
  name: string; wafEnabled?: boolean | null; tlsTermination?: string | null; tlsTerminationActive?: string | null; certificateType?: string | null;
  disableLanOnly?: boolean; dispatcherCustody?: string | null; certMode?: string | null;
  routes: Array<{ id: string; type: string; subdomain: string }>;
  agentDeployments?: Array<{ consumer?: { backendId: string | null; revokedAt: Date | string | null } | null }> | null;
}
interface PtInstance { role: string; parentId?: string | null; wafEnabled?: boolean | null; entryPoints?: Array<{ name: string; routingMode: string; port?: number }> | null }

export const passthroughRouterName = (routerName: string) => `${routerName}-passthrough`;

/** Where this instance would end the host's TLS: its entry points, or null (not here, or not now). */
function terminatingHere(instance: PtInstance, domain: PtDomain, httpsEntryPoints: string[]): string[] | null {
  if (instance.role === 'MASTER') return httpsEntryPoints.length ? httpsEntryPoints : ['websecure'];
  if (fullyAtDispatcher(instance as never, domain as never)) return terminatingEntryPoints(instance as never);
  return null;
}

const agentBackends = (domain: PtDomain) => (domain.agentDeployments ?? [])
  .map((d) => d.consumer).filter((c) => c && !c.revokedAt && c.backendId).map((c) => c!.backendId as string);

/** The matrix's inputs, from the data the generation already holds. */
export function generationContext(instance: PtInstance, domain: PtDomain, route: PtRoute): PassthroughContext {
  return {
    route: { id: route.id, type: route.type, subdomain: route.subdomain, pathPrefix: route.pathPrefix, tlsEnabled: route.tlsEnabled },
    domain: {
      wafEnabled: !!domain.wafEnabled, tlsTermination: domain.tlsTermination ?? 'MASTER', certificateType: domain.certificateType ?? 'NONE',
      traefik: { role: instance.role, parentId: instance.parentId ?? null },
      otherRoutes: domain.routes.filter((r) => r.id !== route.id && r.type === 'HTTP'),
    },
    agentBackendIds: agentBackends(domain),
    junctions: (route.service?.backends ?? []).map((j) => ({ backendId: j.backendId, protocol: j.protocol })),
  };
}

/** Emit the host's passthrough router when its flag is set and it can be honoured here; true when emitted. */
export function emitHostPassthrough(
  config: DynamicConfigMutable, instance: PtInstance, domain: PtDomain, route: PtRoute,
  { routerName, serviceName, httpsEntryPoints, lanOnly }: { routerName: string; serviceName: string; httpsEntryPoints: string[]; lanOnly?: LanOnlyPolicy },
): boolean {
  if (!route.tlsPassthrough) return false;
  const entryPoints = terminatingHere(instance, domain, httpsEntryPoints);
  if (!entryPoints) return false; // a handover, plain behind the Master, a standalone Dispatcher: L7 as before
  const blockers = passthroughBlockers(generationContext(instance, domain, route));
  const host = safeHostName(route.subdomain === '@' ? domain.name : `${route.subdomain}.${domain.name}`);
  const agents = agentBackends(domain);
  const target = (route.service?.backends ?? []).find((j) => j.protocol === 'https' && agents.includes(j.backendId) && j.backend?.host);
  if (blockers.length || !host || !target) {
    console.warn(`[Config] Route ${route.id} (${domain.name}): passthrough not applied (${blockers.join(', ') || 'no host or target'}) — L7 kept`);
    return false;
  }
  const name = passthroughRouterName(routerName);
  const service = `${serviceName}-passthrough`;
  config.tcp.routers[name] = { rule: `HostSNI(\`${host}\`)`, service, entryPoints, tls: { passthrough: true } };
  config.tcp.services[service] = { loadBalancer: { servers: [{ address: `${target.backend!.host}:${target.port}` }] } };
  applyLanOnlyTcp(config.tcp, name, domain, lanOnly);
  return true;
}
