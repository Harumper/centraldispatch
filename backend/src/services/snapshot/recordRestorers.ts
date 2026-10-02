// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Per-record restorers — each handles one Prisma model.
 *
 * Every restorer follows the same contract: match by identity, respect the
 * merge strategy, advance the counter. They are intentionally independent so
 * the orchestrator in `snapshotRestorer.ts` can call them in any topological
 * order without coupling.
 */
import prisma from '../../config/database.js';
import type { DomainProvider, CertificateType, ServiceType, RouteType, TraefikRole, WwwRedirect, WafMode, WafLevel, LoadBalancerStrategy, HealthCheckMethod, Prisma, TransportProtocol, RoutingMode, CertMode } from '@prisma/client';
import { DomainName } from '../../schemas/common.js';
import {
  findInstanceByName, findDomainByName, findBackendByHost,
  findServiceByIdentity, findRouteByIdentity,
  sanitizeBackendName,
} from './matching.js';
import type { RestoreOptions, RestoreCounter, SnapshotServiceBackendEntry, Db, RestoreIdMaps } from './types.js';

export interface Context {
  options: RestoreOptions;
  counter: RestoreCounter;
  /** Maps a record's natural name to its real DB id (existing or just created). */
  ids: RestoreIdMaps;
  /** Transaction client when restoring atomically; falls back to the global client. */
  db?: Db;
  /** Children created before their parent: fixed up by the orchestrator after the loop. */
  pendingParents?: Array<{ childId: string; parentName: string | null; parentId: string | null }>;
}

/**
 * Resolve an inter-entity FK. Never reinjects a snapshot id blindly:
 *   1. by name through the id map (the record was restored or matched in this run);
 *   2. by the snapshot id, ONLY if that row exists (restore onto the same database);
 *   3. otherwise null + warning (fresh database + legacy snapshot without names).
 */
async function resolveRef(
  ctx: Context, kind: keyof RestoreIdMaps, name: string | null | undefined, rawId: string | null | undefined,
  exists: (id: string) => Promise<boolean>, what: string
): Promise<string | null> {
  if (name && ctx.ids[kind]?.has(name)) return ctx.ids[kind].get(name)!;
  if (rawId && await exists(rawId)) return rawId;
  if (name || rawId) console.warn(`[Restore] ${what}: cannot resolve ${kind} reference (${name ?? rawId}) — left unlinked`);
  return null;
}

/** Entry points restored with their instance (nested create: FK implicit, same transaction). */
function entryPointCreates(raw: Record<string, unknown>): Prisma.EntryPointCreateWithoutTraefikInput[] {
  const eps = (raw.entryPoints as Array<Record<string, unknown>> | undefined) ?? [];
  const seen = new Set<string>();
  const out: Prisma.EntryPointCreateWithoutTraefikInput[] = [];
  for (const ep of eps) {
    const name = ep.name as string; const port = ep.port as number;
    const transport = (ep.transport as TransportProtocol | undefined) ?? 'TCP';
    // Uniques: (traefikId, name) and (traefikId, port, transport) — keep the first.
    if (!name || !port || seen.has(`n:${name}`) || seen.has(`p:${port}/${transport}`)) continue;
    seen.add(`n:${name}`); seen.add(`p:${port}/${transport}`);
    out.push({
      name, port, transport,
      routingMode: ep.routingMode as RoutingMode | undefined,
      tlsEnabled: ep.tlsEnabled as boolean | undefined,
      certResolver: ep.certResolver as string | null | undefined,
      proxyProtocol: ep.proxyProtocol as boolean | undefined,
      forwardedHeaders: ep.forwardedHeaders as boolean | undefined,
      readTimeoutSec: ep.readTimeoutSec as number | undefined,
      writeTimeoutSec: ep.writeTimeoutSec as number | undefined,
      idleTimeoutSec: ep.idleTimeoutSec as number | undefined,
      description: ep.description as string | null | undefined,
    });
  }
  return out;
}

/** Returns the number of entry points created alongside the instance (0 when skipped / dry run). */
export async function restoreInstance(raw: Record<string, unknown>, ctx: Context): Promise<number> {
  const db = ctx.db ?? prisma;
  const name = raw.name as string;
  const existing = await findInstanceByName(name, db);
  // Existing instance: kept as is, entry points included (merge semantics).
  if (existing) { ctx.ids.instances.set(name, existing.id); ctx.counter.skipped++; return 0; }
  const entryPoints = entryPointCreates(raw);
  if (ctx.options.dryRun) { ctx.ids.instances.set(name, `dry-run:${name}`); ctx.counter.created++; return entryPoints.length; }
  // Parent resolved by name; a parent not restored yet (child listed first) is
  // linked afterwards by the orchestrator's fixup pass — never by the old UUID.
  const parentName = (raw.parentName as string | null) ?? null;
  const rawParentId = (raw.parentId as string | null) ?? null;
  const parentId = await resolveRef(ctx, 'instances', parentName, rawParentId,
    async id => !!(await db.traefikInstance.findUnique({ where: { id }, select: { id: true } })), `instance ${name}`);
  const created = await db.traefikInstance.create({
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
      // Previously dropped: the instance came back BLOCK/MEDIUM with no
      // exclusions, no custom.yml, no external networks, no auto-update, at 0,0.
      // Legacy snapshots leave them undefined → Prisma defaults.
      wafPort: raw.wafPort as number | undefined,
      wafExclusions: jsonValue(raw.wafExclusions),
      customConfig: raw.customConfig as string | null | undefined,
      externalNetworks: raw.externalNetworks as string[] | undefined,
      autoUpdate: raw.autoUpdate as boolean | undefined,
      positionX: (raw.positionX as number) ?? 0,
      positionY: (raw.positionY as number) ?? 0,
      parentId,
      entryPoints: entryPoints.length > 0 ? { create: entryPoints } : undefined,
    },
  });
  ctx.ids.instances.set(name, created.id);
  if (!parentId && (parentName || rawParentId)) {
    ctx.pendingParents?.push({ childId: created.id, parentName, parentId: rawParentId });
  }
  ctx.counter.created++;
  return entryPoints.length;
}

/** Second pass: link children whose parent was created after them (or matched later). */
export async function fixupParents(ctx: Context): Promise<void> {
  const db = ctx.db ?? prisma;
  for (const p of ctx.pendingParents ?? []) {
    const parentId = p.parentName ? ctx.ids.instances.get(p.parentName) ?? null : null;
    if (!parentId) continue; // already warned by resolveRef
    await db.traefikInstance.update({ where: { id: p.childId }, data: { parentId } });
  }
}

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

/**
 * A Json column value from a snapshot, re-injected untouched. `undefined`
 * (legacy snapshot) keeps the Prisma default; a JSON null is left to the default
 * too (nullable Json columns default to null).
 */
function jsonValue(v: unknown): Prisma.InputJsonValue | undefined {
  return v === undefined || v === null ? undefined : (v as Prisma.InputJsonValue);
}

export async function restoreDomain(raw: Record<string, unknown>, ctx: Context): Promise<void> {
  const db = ctx.db ?? prisma;
  const name = raw.name as string;
  // Same FQDN rule as the API: an exotic name (path-like, spaces…) never becomes a row.
  if (!DomainName.safeParse(name).success) {
    console.warn(`[Restore] domain "${String(name)}" refused: invalid domain name`);
    ctx.counter.skipped++;
    return;
  }
  const existing = await findDomainByName(name, db);
  if (existing) { ctx.ids.domains.set(name, existing.id); ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.ids.domains.set(name, `dry-run:${name}`); ctx.counter.created++; return; }
  // Both FKs resolved by name (instance / credential restored or matched in this
  // run), else by the snapshot id only if it still exists — never blindly.
  const dnsCredentialId = await resolveRef(ctx, 'ovhCredentials',
    (raw.ovhCredentialName as string | null) ?? null, ((raw.dnsCredentialId ?? raw.ovhCredentialId) as string | null) ?? null,
    async id => !!(await db.dnsCredential.findUnique({ where: { id }, select: { id: true } })), `domain ${name}`);
  const traefikId = await resolveRef(ctx, 'instances',
    (raw.traefikName as string | null) ?? null, (raw.traefikId as string | null) ?? null,
    async id => !!(await db.traefikInstance.findUnique({ where: { id }, select: { id: true } })), `domain ${name}`)
    ?? ctx.options.defaultTraefikId ?? null;
  const created = await db.domain.create({
    data: {
      name,
      description: (raw.description as string) || null,
      provider: (raw.provider as DomainProvider) || 'MANUAL',
      certificateType: (raw.certificateType as CertificateType) || 'LETSENCRYPT',
      certMode: (raw.certMode as CertMode) || 'DNS_WILDCARD',
      traefikId,
      wildcardSans: (raw.wildcardSans as string[]) || [],
      wwwRedirect: (raw.wwwRedirect as WwwRedirect) || 'NONE',
      forceHttps: (raw.forceHttps as boolean) ?? true,
      autoSync: (raw.autoSync as boolean) ?? false,
      dnsCredentialId,
      // L3 direct issuance credential, resolved by name like the DynHost one.
      acmeCredentialId: await resolveRef(ctx, 'ovhCredentials', (raw.acmeCredentialName as string | null) ?? null, (raw.acmeCredentialId as string | null) ?? null,
        async id => !!(await db.dnsCredential.findUnique({ where: { id }, select: { id: true } })), `domain ${name} (acme)`),
      positionX: (raw.positionX as number) ?? 0,
      positionY: (raw.positionY as number) ?? 0,
    },
  });
  ctx.ids.domains.set(name, created.id);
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

