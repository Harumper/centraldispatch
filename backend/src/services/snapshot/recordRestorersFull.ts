/**
 * Restorers for level=full records: users, OVH credentials, local certificates,
 * DynHost configs. All matched by their natural unique key.
 */
import fs from 'fs/promises';
import path from 'path';
import prisma from '../../config/database.js';
import type { UserRole, UserStatus, DynHostProvider } from '@prisma/client';
import type { RestoreCounter, RestoreOptions, Db, RestoreIdMaps } from './types.js';
import { certFilesForDomain } from './certPaths.js';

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
  const existing = await db.ovhCredential.findUnique({ where: { name } });
  if (existing) { ctx.ids?.ovhCredentials.set(name, existing.id); ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.ids?.ovhCredentials.set(name, `dry-run:${name}`); ctx.counter.created++; return; }
  const created = await db.ovhCredential.create({
    data: {
      name,
      appKey: raw.appKey as string,
      appSecret: raw.appSecret as string,
      consumerKey: raw.consumerKey as string,
      endpoint: (raw.endpoint as string) || 'ovh-eu',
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

async function writeCertFile(filePath: string, content: string | null): Promise<void> {
  if (!content) return;
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content);
}

export async function restoreLocalCertificate(raw: Record<string, unknown>, ctx: Ctx): Promise<void> {
  const db = ctx.db ?? prisma;
  const domainName = raw.domainName as string;
  const domainId = await findDomainIdByName(domainName, db);
  if (!domainId) { ctx.counter.skipped++; return; }
  const existing = await db.localCertificate.findUnique({ where: { domainId } });
  if (existing) { ctx.counter.skipped++; return; }
  // The archive's certPath/keyPath are IGNORED: a crafted snapshot could point
  // anywhere (mkdir -p + write as root). Both the storage location and the
  // canonical DB path derive from the validated domain name only.
  const files = certFilesForDomain(domainName);
  if (!files) {
    console.warn(`[Restore] certificate for "${domainName}" refused: unsafe domain name`);
    ctx.counter.skipped++;
    return;
  }
  if (ctx.options.dryRun) { ctx.counter.created++; return; }
  // File writes cannot be rolled back: inside a transaction they are deferred
  // until after the commit, so a failed restore leaves no orphan PEM on disk.
  const writeFiles = async () => {
    await writeCertFile(files.certStorage, raw.certPem as string | null);
    await writeCertFile(files.keyStorage, raw.keyPem as string | null);
  };
  if (ctx.deferred) ctx.deferred.push(writeFiles); else await writeFiles();
  await db.localCertificate.create({
    data: {
      domainId,
      certPath: files.certCanonical,
      keyPath: files.keyCanonical,
      expiresAt: new Date(raw.expiresAt as string),
      generatedAt: raw.generatedAt ? new Date(raw.generatedAt as string) : new Date(),
    },
  });
  ctx.counter.created++;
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
