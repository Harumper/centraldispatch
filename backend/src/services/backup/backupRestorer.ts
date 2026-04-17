import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import { getBackup } from './backupManager.js';
import type { BackupData } from './types.js';
import type { Domain, Route, Service, ServiceType, RouteType, DomainProvider, CertificateType } from '@prisma/client';

export interface RestoreStats {
  domainsCreated: number;
  domainsSkipped: number;
  servicesCreated: number;
  servicesSkipped: number;
  routesCreated: number;
  routesSkipped: number;
}

export interface RestoreResult {
  success: boolean;
  backupName: string;
  stats: RestoreStats;
}

/** Recreate a domain if it doesn't already exist (matched by name). */
async function restoreDomain(d: Record<string, unknown>, stats: RestoreStats): Promise<Domain | null> {
  const existing = await prisma.domain.findUnique({ where: { name: d.name as string } });
  if (existing) { stats.domainsSkipped++; return existing; }
  const created = await prisma.domain.create({
    data: {
      name: d.name as string,
      description: (d.description as string) || null,
      provider: (d.provider as DomainProvider) || 'MANUAL',
      certificateType: (d.certificateType as CertificateType) || 'LETSENCRYPT',
      traefikId: (d.traefikId as string) || null,
      wildcardSans: (d.wildcardSans as string[]) || [],
    },
  });
  stats.domainsCreated++;
  return created;
}

/** Recreate a service if none match by host+port. */
async function restoreService(s: Record<string, unknown>, stats: RestoreStats): Promise<Service | null> {
  const host = (s.host as string) || null;
  const port = (s.port as number) || null;
  if (host && port) {
    const existing = await prisma.service.findFirst({ where: { host, port } });
    if (existing) { stats.servicesSkipped++; return existing; }
  }
  const created = await prisma.service.create({
    data: {
      name: s.name as string,
      description: (s.description as string) || null,
      type: (s.type as ServiceType) || 'HTTP',
      host, port,
      loadBalancer: (s.loadBalancer as boolean) ?? false,
    },
  });
  stats.servicesCreated++;
  return created;
}

/** Recreate a route if not already present (matched by domain+subdomain). */
async function restoreRoute(
  r: Record<string, unknown>,
  domainsByName: Map<string, string>,
  stats: RestoreStats
): Promise<Route | null> {
  const domainName = r.domainName as string;
  const domainId = domainsByName.get(domainName);
  if (!domainId) { stats.routesSkipped++; return null; }
  const existing = await prisma.route.findFirst({
    where: { domainId, subdomain: (r.subdomain as string) || '@' },
  });
  if (existing) { stats.routesSkipped++; return existing; }
  const subdomain = (r.subdomain as string) || '@';
  const created = await prisma.route.create({
    data: {
      name: (r.name as string) || `${subdomain}.${domainName}`,
      domainId,
      subdomain,
      pathPrefix: (r.pathPrefix as string) || null,
      type: (r.type as RouteType) || 'HTTP',
      serviceUrl: r.serviceUrl as string,
      enabled: (r.enabled as boolean) ?? true,
      tlsEnabled: (r.tlsEnabled as boolean) ?? true,
      stripPrefix: (r.stripPrefix as boolean) ?? false,
      websocket: (r.websocket as boolean) ?? false,
    },
  });
  stats.routesCreated++;
  return created;
}

/**
 * Restore a backup by name (merge mode): add missing domains, services, routes.
 * Existing records (matched by unique key) are kept untouched.
 */
export async function restoreBackup(backupDir: string, backupName: string, userId: string | null = null): Promise<RestoreResult> {
  const data: BackupData = await getBackup(backupDir, backupName);

  const stats: RestoreStats = {
    domainsCreated: 0, domainsSkipped: 0,
    servicesCreated: 0, servicesSkipped: 0,
    routesCreated: 0, routesSkipped: 0,
  };

  const domainsByName = new Map<string, string>();
  for (const d of data.domains) {
    const result = await restoreDomain(d, stats);
    if (result) domainsByName.set(result.name, result.id);
  }

  for (const s of data.services) await restoreService(s, stats);
  for (const r of data.routes) await restoreRoute(r, domainsByName, stats);

  await logAudit({
    action: AuditAction.CREATE,
    category: AuditCategory.SYSTEM,
    resourceType: 'Backup',
    resourceId: backupName,
    resourceName: `restore:${backupName}`,
    newState: { ...stats } as unknown as Record<string, number>,
    userId,
  });

  console.log(`[BackupService] Restored ${backupName}:`, stats);
  return { success: true, backupName, stats };
}
