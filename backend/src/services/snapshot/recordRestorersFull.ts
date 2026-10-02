// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Restorers for level=full records: users, OVH credentials, local certificates,
 * DynHost configs. All matched by their natural unique key.
 */
import prisma from '../../config/database.js';
import type { UserRole, UserStatus, DynHostProvider } from '@prisma/client';
import type { RestoreCounter, RestoreOptions, Db, RestoreIdMaps } from './types.js';

interface Ctx {
  options: RestoreOptions;
  counter: RestoreCounter;
  db?: Db;
  ids?: RestoreIdMaps;
  /** Side effects a transaction cannot roll back (cert files): run after commit. */
  deferred?: Array<() => Promise<void>>;
}

export async function restoreUser(raw: Record<string, unknown>, ctx: Ctx): Promise<void> {
  const email = raw.email as string;
  if (!email) { ctx.counter.skipped++; return; }
  const db = ctx.db ?? prisma;
  const existing = await db.user.findUnique({ where: { email } });
  if (existing) { ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.counter.created++; return; }
  await db.user.create({
    data: {
      email,
      name: (raw.name as string) || null,
      keycloakId: (raw.keycloakId as string) || null,
      role: (raw.role as UserRole) || 'VIEWER',
      status: (raw.status as UserStatus) || 'PENDING',
      keycloakRoles: (raw.keycloakRoles as string[]) || [],
      useKeycloakRole: (raw.useKeycloakRole as boolean) ?? true,
    },
  });
  ctx.counter.created++;
}

export async function restoreOvhCredential(raw: Record<string, unknown>, ctx: Ctx): Promise<void> {
  const name = raw.name as string;
  if (!name) { ctx.counter.skipped++; return; }
  const db = ctx.db ?? prisma;
  const existing = await db.dnsCredential.findUnique({ where: { name } });
  if (existing) { ctx.ids?.ovhCredentials.set(name, existing.id); ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.ids?.ovhCredentials.set(name, `dry-run:${name}`); ctx.counter.created++; return; }
  const created = await db.dnsCredential.create({
    data: {
      name,
      provider: ((raw.provider as string) || 'OVH') as 'OVH' | 'CLOUDFLARE',
      appKey: (raw.appKey as string | null) ?? null,
      appSecret: (raw.appSecret as string | null) ?? null,
      consumerKey: (raw.consumerKey as string | null) ?? null,
      endpoint: raw.provider && raw.provider !== 'OVH' ? null : ((raw.endpoint as string) || 'ovh-eu'),
      apiToken: (raw.apiToken as string | null) ?? null,
      zoneApiToken: (raw.zoneApiToken as string | null) ?? null,
      isActive: (raw.isActive as boolean) ?? true,
    },
  });
  ctx.ids?.ovhCredentials.set(name, created.id);
  ctx.counter.created++;
}

async function findDomainIdByName(name: string, db: Db): Promise<string | null> {
  if (!name) return null;
  const d = await db.domain.findUnique({ where: { name } });
  return d?.id ?? null;
}

export async function restoreDynHostConfig(raw: Record<string, unknown>, ctx: Ctx): Promise<void> {
  const db = ctx.db ?? prisma;
  const domainName = raw.domainName as string;
  const domainId = await findDomainIdByName(domainName, db);
  if (!domainId) { ctx.counter.skipped++; return; }
  const existing = await db.dynHostConfig.findUnique({ where: { domainId } });
  if (existing) { ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.counter.created++; return; }
  await db.dynHostConfig.create({
    data: {
      domainId,
      provider: (raw.provider as DynHostProvider) || 'OVH',
      hostname: raw.hostname as string,
      username: raw.username as string,
      password: raw.password as string,
      enabled: (raw.enabled as boolean) ?? true,
      checkInterval: (raw.checkInterval as number) || 300,
    },
  });
  ctx.counter.created++;
}
