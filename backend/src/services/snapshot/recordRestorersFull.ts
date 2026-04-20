/**
 * Restorers for level=full records: users, OVH credentials, local certificates,
 * DynHost configs. All matched by their natural unique key.
 */
import fs from 'fs/promises';
import path from 'path';
import prisma from '../../config/database.js';
import type { UserRole, UserStatus, DynHostProvider } from '@prisma/client';
import type { RestoreCounter, RestoreOptions } from './types.js';

interface Ctx {
  options: RestoreOptions;
  counter: RestoreCounter;
}

export async function restoreUser(raw: Record<string, unknown>, ctx: Ctx): Promise<void> {
  const email = raw.email as string;
  if (!email) { ctx.counter.skipped++; return; }
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) { ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.counter.created++; return; }
  await prisma.user.create({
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
  const existing = await prisma.ovhCredential.findUnique({ where: { name } });
  if (existing) { ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.counter.created++; return; }
  await prisma.ovhCredential.create({
    data: {
      name,
      appKey: raw.appKey as string,
      appSecret: raw.appSecret as string,
      consumerKey: raw.consumerKey as string,
      endpoint: (raw.endpoint as string) || 'ovh-eu',
      isActive: (raw.isActive as boolean) ?? true,
    },
  });
  ctx.counter.created++;
}

async function findDomainIdByName(name: string): Promise<string | null> {
  if (!name) return null;
  const d = await prisma.domain.findUnique({ where: { name } });
  return d?.id ?? null;
}

async function writeCertFile(filePath: string, content: string | null): Promise<void> {
  if (!content) return;
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content);
}

export async function restoreLocalCertificate(raw: Record<string, unknown>, ctx: Ctx): Promise<void> {
  const domainName = raw.domainName as string;
  const domainId = await findDomainIdByName(domainName);
  if (!domainId) { ctx.counter.skipped++; return; }
  const existing = await prisma.localCertificate.findUnique({ where: { domainId } });
  if (existing) { ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.counter.created++; return; }
  const certPath = raw.certPath as string;
  const keyPath = raw.keyPath as string;
  await writeCertFile(certPath, raw.certPem as string | null);
  await writeCertFile(keyPath, raw.keyPem as string | null);
  await prisma.localCertificate.create({
    data: {
      domainId,
      certPath,
      keyPath,
      expiresAt: new Date(raw.expiresAt as string),
      generatedAt: raw.generatedAt ? new Date(raw.generatedAt as string) : new Date(),
    },
  });
  ctx.counter.created++;
}

export async function restoreDynHostConfig(raw: Record<string, unknown>, ctx: Ctx): Promise<void> {
  const domainName = raw.domainName as string;
  const domainId = await findDomainIdByName(domainName);
  if (!domainId) { ctx.counter.skipped++; return; }
  const existing = await prisma.dynHostConfig.findUnique({ where: { domainId } });
  if (existing) { ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.counter.created++; return; }
  await prisma.dynHostConfig.create({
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
