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
import type { DomainProvider, CertificateType, TraefikRole, WwwRedirect, WafMode, WafLevel, Prisma, TransportProtocol, RoutingMode, CertMode } from '@prisma/client';
import { DomainName } from '../../schemas/common.js';
import { findInstanceByName, findDomainByName } from './matching.js';

// Q1 extraction: same public surface as before.
export { restoreBackend, restoreService, restoreRoute, upsertBackendForHost } from './recordRestorersServices.js';

/**
 * A Json column value from a snapshot, re-injected untouched. `undefined`
 * (legacy snapshot) keeps the Prisma default; a JSON null is left to the default
 * too (nullable Json columns default to null).
 */
export function jsonValue(v: unknown): Prisma.InputJsonValue | undefined {
  return v === undefined || v === null ? undefined : (v as Prisma.InputJsonValue);
}
import type { RestoreOptions, RestoreCounter, Db, RestoreIdMaps } from './types.js';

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
      // Brique 4: the domain's WAF; a snapshot from before it has none → the defaults (off, detection, PL1)
      wafEnabled: (raw.wafEnabled as boolean) ?? false,
      ...(raw.wafMode ? { wafMode: raw.wafMode as WafMode } : {}), ...(raw.wafLevel ? { wafLevel: raw.wafLevel as WafLevel } : {}),
      ...(Array.isArray(raw.wafExclusions) ? { wafExclusions: raw.wafExclusions as Prisma.InputJsonValue } : {}),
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
