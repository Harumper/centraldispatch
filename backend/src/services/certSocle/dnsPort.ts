// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — the LIVE DNS-01 port: target lookup (CD domains, hub settings, provider
 * zones, CNAME), TXT writes tracked in AcmeChallengeRecord (persisted BEFORE the provider call,
 * so a crashed run's TXT is purged at the next run, at its exact name, by exact value), and the
 * authoritative-NS probe. The pieces with logic are pure and tested elsewhere (challengeTarget,
 * issuer); this file only wires them to Prisma, the providers and node:dns.
 */
import { Resolver } from 'node:dns/promises';
import prisma from '../../config/database.js';
import { nodeResolverPort } from '../acme/authoritativeResolver.js';
import { locateTxtTarget, type LocateOptions } from './challengeTarget.js';
import { txtOpsFor, zonesOfCredential } from './dnsTxt.js';
import type { Dns01Port, TxtTarget } from './issuer.js';

const PUBLIC_RESOLVERS = ['1.1.1.1', '8.8.8.8'];

async function credential(id: string) {
  const c = await prisma.dnsCredential.findUnique({ where: { id } });
  if (!c || !c.isActive) throw new Error(`DNS credential ${id} not found or inactive`);
  return c;
}

/** CNAME of a name through public resolvers (a delegation CNAME is long-lived: recursion is fine). */
async function cnameOf(fqdn: string): Promise<string | null> {
  const r = new Resolver(); r.setServers(PUBLIC_RESOLVERS);
  try { return (await r.resolveCname(fqdn))[0]?.replace(/\.$/, '') ?? null; } catch { return null; }
}

/** The CD domain a name belongs to: longest domain name it equals or falls under. */
async function domainFor(name: string) {
  const labels = name.split('.');
  const candidates = labels.map((_, i) => labels.slice(i).join('.')).filter((c) => c.includes('.'));
  const rows = await prisma.domain.findMany({ where: { name: { in: candidates } }, select: { name: true, acmeCredentialId: true } });
  return rows.sort((a, b) => b.name.length - a.name.length)[0] ?? null;
}

/**
 * Lot C1 — one tracked TXT, never fatal: an orphan whose credential is gone (deleted, deactivated —
 * e.g. after a rotation of the OVH key) can no longer be deleted at the provider: it is forgotten,
 * loudly (a stale TXT is harmless to ACME); a transient provider error keeps the row for the next run.
 */
async function cleanupRow(row: { id: string; credentialId: string | null; zone: string; fqdn: string | null; value: string }): Promise<void> {
  const cred = await prisma.dnsCredential.findUnique({ where: { id: row.credentialId! } });
  if (!cred || !cred.isActive) {
    await prisma.acmeChallengeRecord.delete({ where: { id: row.id } }).catch(() => {});
    console.warn(`[Certs] challenge TXT ${row.fqdn} forgotten: its DNS credential is gone or inactive (remove it at the provider if it lingers)`);
    return;
  }
  try {
    // Forget ONLY after the delete resolved: a transient provider error keeps the value for the next run.
    await txtOpsFor(cred).deleteByValue(row.zone, row.fqdn!, row.value);
    await prisma.acmeChallengeRecord.delete({ where: { id: row.id } });
  } catch (e) {
    console.warn(`[Certs] challenge TXT ${row.fqdn} not deleted yet (kept for the next run): ${(e as Error).message}`);
  }
}

export async function buildDnsPort(opts: LocateOptions = {}): Promise<Dns01Port> {
  const settings = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { acmeCredentialId: true, acmeDelegationZone: true } });
  const zoneCache = new Map<string, Promise<string[]>>();
  const zonesOf = (id: string) => { if (!zoneCache.has(id)) zoneCache.set(id, credential(id).then(zonesOfCredential)); return zoneCache.get(id)!; };
  const resolver = nodeResolverPort();

  return {
    locate: (identifier) => locateTxtTarget(identifier, { domainFor, hubCredentialId: settings?.acmeCredentialId ?? null, zonesOf, cnameOf, delegationZone: settings?.acmeDelegationZone ?? null }, opts),
    async publish(target: TxtTarget, value: string) {
      await prisma.acmeChallengeRecord.create({ data: { value, zone: target.zone, fqdn: target.fqdn, credentialId: target.credentialId } });
      await txtOpsFor(await credential(target.credentialId)).create(target.zone, target.fqdn, value);
    },
    async cleanupAll(opts = {}) {
      // The socle's own rows only: a broker consumer's in-flight TXT (consumerId set) is never purged here.
      const rows = await prisma.acmeChallengeRecord.findMany({ where: {
        credentialId: { not: null }, fqdn: { not: null }, consumerId: null,
        ...(opts.values ? { value: { in: opts.values } } : {}),
        ...(opts.olderThanMs !== undefined ? { createdAt: { lt: new Date(Date.now() - opts.olderThanMs) } } : {}),
      } });
      for (const row of rows) await cleanupRow(row);
    },
    async valuesPerNameserver(fqdn: string, zone: string) {
      const hosts = await resolver.resolveNs(zone);
      const ips = (await Promise.all(hosts.map((h) => resolver.resolve4(h).catch(() => [] as string[])))).flat();
      if (ips.length === 0) throw new Error(`no authoritative NS IP resolved for ${zone}`);
      return Promise.all(ips.map((ip) => resolver.resolveTxtOn(ip, fqdn).catch(() => [] as string[])));
    },
  };
}

/**
 * Lot 4 — the TXT primitive of the DNS-01 broker (its exposure — token, perimeter — is ee/delegation):
 * locate a name's target like the socle does, present a value FOR a consumer (tracked with its id,
 * persisted before the provider call), withdraw only THAT consumer's value. Never another
 * consumer's TXT, never the socle's.
 */
export class ChallengeConflictError extends Error {}

/**
 * Lot C2 — a consumer's TXT left behind (its ACME client died between present and cleanup): withdrawn
 * row by row like the socle's orphans — a credential gone or inactive forgets it, a transient provider
 * error keeps it for the next run (before: a credential gone made the purge fail on it forever).
 */
export async function purgeConsumerOrphans(olderThanMs: number, now: Date = new Date()): Promise<number> {
  const rows = await prisma.acmeChallengeRecord.findMany({ where: { consumerId: { not: null }, credentialId: { not: null }, fqdn: { not: null }, createdAt: { lt: new Date(now.getTime() - olderThanMs) } } });
  for (const row of rows) await cleanupRow(row);
  return rows.length;
}

export interface BrokerTxt {
  locate(identifier: string): Promise<TxtTarget>;
  present(target: TxtTarget, value: string, consumerId: string): Promise<void>;
  withdraw(value: string, consumerId: string): Promise<number>;
}

export async function buildBrokerTxt(): Promise<BrokerTxt> {
  const port = await buildDnsPort({ brokered: true }); // lot C2: no consumer-chosen CNAME into the hub
  return {
    locate: port.locate,
    async present(target, value, consumerId) {
      // Lot C2: an ACME client retrying with the same key authorization (value @unique) was a 500 — the
      // same consumer's value is presented again (idempotent), another consumer's is a conflict.
      const existing = await prisma.acmeChallengeRecord.findUnique({ where: { value } });
      if (existing && existing.consumerId !== consumerId) throw new ChallengeConflictError('this challenge value is already presented by another consumer');
      if (!existing) await prisma.acmeChallengeRecord.create({ data: { value, zone: target.zone, fqdn: target.fqdn, credentialId: target.credentialId, consumerId } });
      try {
        await txtOpsFor(await credential(target.credentialId)).create(target.zone, target.fqdn, value);
      } catch (e) {
        if (!existing) throw e; // a retry: the TXT may already be there from the first call
        console.warn(`[CertBroker] ${target.fqdn}: TXT re-present failed (${(e as Error).message}) — kept the first one`);
      }
    },
    async withdraw(value, consumerId) {
      const rows = await prisma.acmeChallengeRecord.findMany({ where: { value, consumerId } });
      for (const row of rows) {
        if (row.credentialId && row.fqdn) await txtOpsFor(await credential(row.credentialId)).deleteByValue(row.zone, row.fqdn, row.value);
        await prisma.acmeChallengeRecord.delete({ where: { id: row.id } });
      }
      return rows.length;
    },
  };
}
