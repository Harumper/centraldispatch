/**
 * Per-record restorers — each handles one Prisma model.
 *
 * Every restorer follows the same contract: match by identity, respect the
 * merge strategy, advance the counter. They are intentionally independent so
 * the orchestrator in `snapshotRestorer.ts` can call them in any topological
 * order without coupling.
 */
import prisma from '../../config/database.js';
import type {
  DomainProvider, CertificateType, ServiceType, RouteType, TraefikRole,
  WwwRedirect, WafMode, WafLevel, LoadBalancerStrategy, HealthCheckMethod, Prisma,
} from '@prisma/client';
import {
  findInstanceByName, findDomainByName, findBackendByHost,
  findServiceByIdentity, findRouteByIdentity, findMiddlewarePresetByName,
  sanitizeBackendName,
} from './matching.js';
import type { RestoreOptions, RestoreCounter, SnapshotServiceBackendEntry } from './types.js';

interface Context {
  options: RestoreOptions;
  counter: RestoreCounter;
  /** Maps a snapshot-local id (or name) to the real DB id after upsert. */
  ids: { domains: Map<string, string>; services: Map<string, string> };
}

export async function restoreInstance(raw: Record<string, unknown>, ctx: Context): Promise<void> {
  const name = raw.name as string;
  const existing = await findInstanceByName(name);
  if (existing) { ctx.counter.skipped++; return; }
  // Instances are fairly complex (entry points + configs). Phase 1 restores
  // the top-level shape only. Nested data (entryPoints, configs) is handled
  // separately in follow-up phases.
  if (ctx.options.dryRun) { ctx.counter.created++; return; }
  await prisma.traefikInstance.create({
    data: {
      name,
      description: (raw.description as string) || null,
      role: (raw.role as TraefikRole) || 'DISPATCHER',
      containerName: (raw.containerName as string) || name,
      httpPort: (raw.httpPort as number) || 80,
      httpsPort: (raw.httpsPort as number) || 443,
      dashboardPort: (raw.dashboardPort as number) || null,
      metricsPort: (raw.metricsPort as number) || null,
      dockerEnabled: (raw.dockerEnabled as boolean) ?? false,
      dockerNetwork: (raw.dockerNetwork as string) || 'traefik_network',
      dockerExposedByDefault: (raw.dockerExposedByDefault as boolean) ?? false,
      wafEnabled: (raw.wafEnabled as boolean) ?? false,
      wafMode: (raw.wafMode as WafMode) || 'BLOCK',
      wafLevel: (raw.wafLevel as WafLevel) || 'MEDIUM',
      positionX: (raw.positionX as number) ?? 0,
      positionY: (raw.positionY as number) ?? 0,
      parentId: (raw.parentId as string) || null,
    },
  });
  ctx.counter.created++;
}

export async function restoreBackend(raw: Record<string, unknown>, ctx: Context): Promise<void> {
  const host = raw.host as string;
  if (!host) { ctx.counter.skipped++; return; }
  const existing = await findBackendByHost(host);
  if (existing) { ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.counter.created++; return; }
  await prisma.backend.create({
    data: {
      name: (raw.name as string) || sanitizeBackendName(host),
      host,
      description: (raw.description as string) || null,
      tags: (raw.tags as string[]) || [],
      ephemeral: raw.ephemeral as boolean | undefined,
    },
  });
  ctx.counter.created++;
}

/**
 * A Json column value from a snapshot, re-injected untouched. `undefined`
 * (legacy snapshot) keeps the Prisma default; a JSON null is left to the default
 * too (nullable Json columns default to null).
 */
function jsonValue(v: unknown): Prisma.InputJsonValue | undefined {
  return v === undefined || v === null ? undefined : (v as Prisma.InputJsonValue);
}

export async function restoreDomain(raw: Record<string, unknown>, ctx: Context): Promise<void> {
  const name = raw.name as string;
  const existing = await findDomainByName(name);
  if (existing) { ctx.ids.domains.set(name, existing.id); ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.counter.created++; return; }
  // Only restore the OVH credential link if that credential still exists,
  // otherwise the foreign key would reject the whole create.
  const ovhId = raw.ovhCredentialId as string | undefined;
  const ovhCredentialId = ovhId && await prisma.ovhCredential.findUnique({ where: { id: ovhId } })
    ? ovhId : null;
  const created = await prisma.domain.create({
    data: {
      name,
      description: (raw.description as string) || null,
      provider: (raw.provider as DomainProvider) || 'MANUAL',
      certificateType: (raw.certificateType as CertificateType) || 'LETSENCRYPT',
      traefikId: (raw.traefikId as string) || ctx.options.defaultTraefikId || null,
      wildcardSans: (raw.wildcardSans as string[]) || [],
      wwwRedirect: (raw.wwwRedirect as WwwRedirect) || 'NONE',
      forceHttps: (raw.forceHttps as boolean) ?? true,
      autoSync: (raw.autoSync as boolean) ?? false,
      ovhCredentialId,
      positionX: (raw.positionX as number) ?? 0,
      positionY: (raw.positionY as number) ?? 0,
    },
  });
  ctx.ids.domains.set(name, created.id);
  ctx.counter.created++;
}

/** Upsert a Backend from a raw host and return its id. */
export async function upsertBackendForHost(host: string): Promise<string> {
  const existing = await findBackendByHost(host);
  if (existing) return existing.id;
  const created = await prisma.backend.create({
    data: { name: sanitizeBackendName(host), host },
  });
  return created.id;
}

async function buildServiceJunctions(
  entries: SnapshotServiceBackendEntry[]
): Promise<{ backendId: string; port: number; protocol: string; weight: number }[]> {
  const junctions = [];
  for (const entry of entries) {
    const host = entry.host;
    const port = entry.port;
    if (!host || !port) continue;
    const backendId = entry.backendId || await upsertBackendForHost(host);
    junctions.push({
      backendId,
      port,
      protocol: entry.protocol || 'http',
      weight: entry.weight ?? 1,
    });
  }
  return junctions;
}

export async function restoreService(raw: Record<string, unknown>, ctx: Context): Promise<void> {
  const name = raw.name as string;
  const backends = (raw.backends as SnapshotServiceBackendEntry[]) || [];
  const primary = backends[0];
  const existing = await findServiceByIdentity(name, { host: primary?.host, port: primary?.port });
  if (existing) { ctx.ids.services.set(name, existing.id); ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.counter.created++; return; }

  const junctions = await buildServiceJunctions(backends);
  const created = await prisma.service.create({
    data: {
      name,
      description: (raw.description as string) || null,
      type: (raw.type as ServiceType) || 'HTTP',
      // Legacy snapshots carry a service-level `protocol`; the scheme now lives
      // on each backend junction only, so that field is read-tolerantly ignored.
      loadBalancer: (raw.loadBalancer as boolean) ?? false,
      // lb* + insecureSkipVerify were silently dropped before (a restored https
      // backend came back without skip-verify → x509). A field absent from an
      // older snapshot stays undefined so Prisma applies its default.
      lbStrategy: raw.lbStrategy as LoadBalancerStrategy | undefined,
      lbStickySessions: raw.lbStickySessions as boolean | undefined,
      lbCookieName: raw.lbCookieName as string | null | undefined,
      lbHealthCheck: raw.lbHealthCheck as boolean | undefined,
      lbHealthPath: raw.lbHealthPath as string | null | undefined,
      lbHealthInterval: raw.lbHealthInterval as string | undefined,
      lbHealthTimeout: raw.lbHealthTimeout as string | undefined,
      lbPassHostHeader: raw.lbPassHostHeader as boolean | undefined,
      insecureSkipVerify: raw.insecureSkipVerify as boolean | undefined,
      // Monitoring, classification, canvas position — same legacy rule (undefined
      // → Prisma default). archivedAt is never restored: the service comes back active.
      healthEndpoint: raw.healthEndpoint as string | null | undefined,
      healthCheckMethod: raw.healthCheckMethod as HealthCheckMethod | undefined,
      healthCheckInterval: raw.healthCheckInterval as number | undefined,
      tags: raw.tags as string[] | undefined,
      environment: raw.environment as string | null | undefined,
      positionX: raw.positionX as number | undefined,
      positionY: raw.positionY as number | undefined,
      backends: junctions.length > 0 ? { create: junctions } : undefined,
    },
  });
  ctx.ids.services.set(name, created.id);
  ctx.counter.created++;
}

export async function restoreRoute(raw: Record<string, unknown>, ctx: Context): Promise<void> {
  const domainName = (raw.domainName as string) || (raw.domain as string);
  const domainId = ctx.ids.domains.get(domainName);
  if (!domainId) { ctx.counter.skipped++; return; }

  const subdomain = (raw.subdomain as string) || '@';
  const pathPrefix = (raw.pathPrefix as string) || null;
  const existing = await findRouteByIdentity(domainId, subdomain, pathPrefix);
  if (existing) { ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.counter.created++; return; }

  const serviceName = raw.serviceName as string | undefined;
  const serviceId = serviceName ? ctx.ids.services.get(serviceName) : undefined;

  await prisma.route.create({
    data: {
      name: (raw.name as string) || `${subdomain}.${domainName}`,
      domainId,
      serviceId,
      subdomain,
      pathPrefix,
      type: (raw.type as RouteType) || 'HTTP',
      serviceUrl: raw.serviceUrl as string,
      serviceName: serviceName || null,
      enabled: (raw.enabled as boolean) ?? true,
      tlsEnabled: (raw.tlsEnabled as boolean) ?? true,
      stripPrefix: (raw.stripPrefix as boolean) ?? false,
      websocket: (raw.websocket as boolean) ?? false,
      certResolver: (raw.certResolver as string) || 'letsencrypt',
      // Behaviour + security (were dropped: a restored route lost its middlewares,
      // basic auth, IP whitelist, priority and timeouts). Json values re-injected as-is.
      priority: raw.priority as number | undefined,
      passHostHeader: raw.passHostHeader as boolean | undefined,
      middlewares: jsonValue(raw.middlewares),
      customHeaders: jsonValue(raw.customHeaders),
      basicAuth: raw.basicAuth as string | null | undefined,
      ipWhitelist: raw.ipWhitelist as string[] | undefined,
      responseTimeout: raw.responseTimeout as number | undefined,
      idleTimeout: raw.idleTimeout as number | undefined,
    },
  });
  ctx.counter.created++;
}

export async function restoreMiddlewarePreset(raw: Record<string, unknown>, ctx: Context): Promise<void> {
  const name = raw.name as string;
  if (!name) { ctx.counter.skipped++; return; }
  const existing = await findMiddlewarePresetByName(name);
  if (existing) { ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.counter.created++; return; }
  await prisma.middlewarePreset.create({
    data: {
      name,
      description: (raw.description as string) || null,
      config: (raw.config ?? {}) as object,
      isSystem: (raw.isSystem as boolean) ?? false,
    },
  });
  ctx.counter.created++;
}
