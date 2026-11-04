// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — rate limits, kept well BELOW Let's Encrypt's (50 certificates per
 * registered domain per week; 5 failed validations per hostname per hour), counted from
 * CertIssuanceLog (every attempt, success or failure):
 *  - per domain: at most 20 attempts per rolling 7 days;
 *  - per name set: at most 3 FAILED attempts per hour (a broken DNS setup must not hammer LE).
 * Lot E4: no per-consumer budget any more (no consumer issues through CD).
 * Counted per ACME directory: staging trials never eat the production budget.
 */
import prisma from '../../config/database.js';

export const LIMITS = { perDomainWeek: 20, failedPerNameSetHour: 3 } as const;

export interface AttemptCounts { domainWeek: number; nameSetFailedHour: number }

export class RateLimitedError extends Error {}

/** Pure decision: null = allowed, otherwise why not. */
export function rateLimitReason(c: AttemptCounts, baseDomain: string): string | null {
  if (c.domainWeek >= LIMITS.perDomainWeek) return `${baseDomain}: ${c.domainWeek} issuance attempts in 7 days (limit ${LIMITS.perDomainWeek})`;
  if (c.nameSetFailedHour >= LIMITS.failedPerNameSetHour) return `${c.nameSetFailedHour} failed attempts for this name set in the last hour (limit ${LIMITS.failedPerNameSetHour})`;
  return null;
}

export async function countAttempts(q: { baseDomain: string; nameKey: string; directory: string }, now: Date = new Date()): Promise<AttemptCounts> {
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const [domainWeek, nameSetFailedHour] = await Promise.all([
    prisma.certIssuanceLog.count({ where: { baseDomain: q.baseDomain, directory: q.directory, createdAt: { gte: ago(7 * 86_400_000) } } }),
    prisma.certIssuanceLog.count({ where: { nameKey: q.nameKey, directory: q.directory, ok: false, createdAt: { gte: ago(3_600_000) } } }),
  ]);
  return { domainWeek, nameSetFailedHour };
}

export async function logAttempt(e: { nameKey: string; baseDomain: string; directory: string; ok: boolean; error?: string }) {
  await prisma.certIssuanceLog.create({ data: { ...e, error: e.error?.slice(0, 500) ?? null } });
}
