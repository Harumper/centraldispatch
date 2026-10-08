// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Snapshot restorers — services family (backends, services, routes, and the
 * host→backend upsert shared with the YAML import). Extracted from recordRestorers
 * (Q1); same records, same behaviour.
 */
import prisma from '../../config/database.js';
import { jsonValue, type Context } from './recordRestorers.js';
import type { Db, SnapshotServiceBackendEntry } from './types.js';
import { findBackendByHost, findServiceByIdentity, findRouteByIdentity, sanitizeBackendName } from './matching.js';
import type { ServiceType, RouteType, LoadBalancerStrategy, HealthCheckMethod } from '@prisma/client';

export async function restoreBackend(raw: Record<string, unknown>, ctx: Context): Promise<void> {
  const db = ctx.db ?? prisma;
  const host = raw.host as string;
  if (!host) { ctx.counter.skipped++; return; }
  const existing = await findBackendByHost(host, db);
  if (existing) { ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.counter.created++; return; }
  await db.backend.create({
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

/** Upsert a Backend from a raw host and return its id. */
export async function upsertBackendForHost(host: string, db: Db = prisma): Promise<string> {
  const existing = await findBackendByHost(host, db);
  if (existing) return existing.id;
  const created = await db.backend.create({
    data: { name: sanitizeBackendName(host), host },
  });
  return created.id;
}

async function buildServiceJunctions(
  entries: SnapshotServiceBackendEntry[], db: Db
): Promise<{ backendId: string; port: number; protocol: string; weight: number }[]> {
  const junctions = [];
  for (const entry of entries) {
    const host = entry.host;
    const port = entry.port;
    if (!host || !port) continue;
    const backendId = entry.backendId || await upsertBackendForHost(host, db);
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
  const db = ctx.db ?? prisma;
  const name = raw.name as string;
  const backends = (raw.backends as SnapshotServiceBackendEntry[]) || [];
  const primary = backends[0];
  const existing = await findServiceByIdentity(name, { host: primary?.host, port: primary?.port }, db);
  if (existing) { ctx.ids.services.set(name, existing.id); ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.ids.services.set(name, `dry-run:${name}`); ctx.counter.created++; return; }

  const junctions = await buildServiceJunctions(backends, db);
  const created = await db.service.create({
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
  const db = ctx.db ?? prisma;
  const domainName = (raw.domainName as string) || (raw.domain as string);
  const domainId = ctx.ids.domains.get(domainName);
  if (!domainId) { ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.counter.created++; return; } // ids are placeholders in a dry run

  const subdomain = (raw.subdomain as string) || '@';
  const pathPrefix = (raw.pathPrefix as string) || null;
  const existing = await findRouteByIdentity(domainId, subdomain, pathPrefix, db);
  if (existing) { ctx.counter.skipped++; return; }

  const serviceName = raw.serviceName as string | undefined;
  const serviceId = serviceName ? ctx.ids.services.get(serviceName) : undefined;

  await db.route.create({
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
      brandAllErrors: (raw.brandAllErrors as boolean) ?? false,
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
