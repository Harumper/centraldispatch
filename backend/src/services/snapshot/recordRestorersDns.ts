// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Restorers split out of recordRestorers.ts (max-lines): DNS records and
 * middleware presets. Same contract: match by identity, merge semantics,
 * transaction client through ctx.db.
 */
import prisma from '../../config/database.js';
import type { DnsRecordType } from '@prisma/client';
import { findMiddlewarePresetByName } from './matching.js';
import type { Context } from './recordRestorers.js';

/** DNS record identity: (domain, subdomain, type). ovhRecordId/status are sync runtime, never restored. */
export async function restoreDnsRecord(raw: Record<string, unknown>, ctx: Context): Promise<void> {
  const db = ctx.db ?? prisma;
  const domainName = raw.domainName as string;
  const domainId = ctx.ids.domains.get(domainName);
  const type = raw.type as DnsRecordType | undefined;
  const value = raw.value as string | undefined;
  if (!domainId || !type || !value) { ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.counter.created++; return; }
  const subdomain = (raw.subdomain as string) || '@';
  const existing = await db.dnsRecord.findFirst({ where: { domainId, subdomain, type } });
  if (existing) { ctx.counter.skipped++; return; }
  await db.dnsRecord.create({
    data: {
      domainId, subdomain, type, value,
      ttl: raw.ttl as number | undefined,
      priority: raw.priority as number | null | undefined,
      traefikEnabled: raw.traefikEnabled as boolean | undefined,
    },
  });
  ctx.counter.created++;
}

export async function restoreMiddlewarePreset(raw: Record<string, unknown>, ctx: Context): Promise<void> {
  const db = ctx.db ?? prisma;
  const name = raw.name as string;
  if (!name) { ctx.counter.skipped++; return; }
  const existing = await findMiddlewarePresetByName(name, db);
  if (existing) { ctx.counter.skipped++; return; }
  if (ctx.options.dryRun) { ctx.counter.created++; return; }
  await db.middlewarePreset.create({
    data: {
      name,
      description: (raw.description as string) || null,
      config: (raw.config ?? {}) as object,
      isSystem: (raw.isSystem as boolean) ?? false,
    },
  });
  ctx.counter.created++;
}
