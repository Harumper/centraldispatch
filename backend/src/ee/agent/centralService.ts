// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend cert agent (lot 6b) — CENTRAL custody, opted in per agent (`CertConsumer.custody`). CD
 * issues through its certificate socle (key AES-GCM encrypted with ENCRYPTION_KEY, `consumerId` =
 * the agent) and PUSHES certificate + key on the agent's mTLS channel — the only path the key ever
 * travels; the agent installs with its atomic install (pair check, swap, rollback). The clock is the
 * socle's: its daily `renewDue` re-issues, the `certificateStored` hook pushes at once; a 15-min
 * tick (and every (re)connection) pushes whatever the agent does not hold yet. The agent itself
 * carries no clock in this mode. A certificate whose names match another CENTRAL one of the socle
 * (unique per names + directory) is shared.
 */
import prisma from '../../config/database.js';
import { acmeDirectory, issuerEnabled } from '../../services/certSocle/certDirectory.js';
import { nameKeyOf, normalizeNames } from '../../services/certSocle/certNames.js';
import { centralKey } from '../../services/certSocle/certStore.js';
import { issueAndStore } from '../../services/certSocle/certIssuance.js';
import { isOnline, send, pushConfig } from './agentRegistry.js';

type Custody = 'ISOLATED' | 'CENTRAL';

async function centralRow(names: string[]) {
  return prisma.issuedCertificate.findFirst({
    where: { nameKey: nameKeyOf(normalizeNames(names)), directory: acmeDirectory(), custody: 'CENTRAL', keyEnc: { not: null }, notAfter: { gt: new Date() } },
  });
}

async function centralDeployments(consumerId?: string) {
  return prisma.agentDeployment.findMany({
    where: { consumer: { custody: 'CENTRAL', revokedAt: null, backendId: { not: null }, ...(consumerId ? { id: consumerId } : {}) } },
    orderBy: { createdAt: 'asc' },
  });
}

/** Push the CENTRAL certificates the agent does not hold yet (its last reported fingerprint differs). */
export async function pushCertificates(consumerId: string): Promise<number> {
  if (!isOnline(consumerId)) return 0;
  let pushed = 0;
  for (const d of await centralDeployments(consumerId)) {
    const row = await centralRow(d.names);
    const key = row ? centralKey(row) : null;
    if (!row || !key || row.fingerprint === d.lastFingerprint) continue;
    if (send(consumerId, { type: 'certificate', deploymentId: d.id, certPem: row.certPem, keyPem: key, fingerprint: row.fingerprint })) pushed++;
  }
  return pushed;
}

/** Issue what a CENTRAL deployment lacks (bounded by the socle's rate limit), then push. */
export async function reconcileCentral(consumerId?: string): Promise<void> {
  const deployments = await centralDeployments(consumerId);
  for (const d of deployments) {
    if (await centralRow(d.names)) continue;
    if (!issuerEnabled()) {
      await prisma.agentDeployment.update({ where: { id: d.id }, data: { lastError: 'CENTRAL custody needs the certificate socle (EXP02_WILDCARD_ISSUER=1)' } });
      continue;
    }
    try {
      await issueAndStore({ names: d.names, challenge: 'DNS01', custody: 'CENTRAL', consumerId: d.consumerId }); // the hook pushes
    } catch (e) {
      await prisma.agentDeployment.update({ where: { id: d.id }, data: { lastError: `issuance failed: ${(e as Error).message}`.slice(0, 500) } });
    }
  }
  for (const id of new Set(deployments.map((d) => d.consumerId))) await pushCertificates(id);
}

/** The agent's mode: every deployment follows it; the agent gets its new config, then (CENTRAL) its certificates. */
export async function setCustody(consumerId: string, custody: Custody): Promise<void> {
  await prisma.$transaction([
    prisma.certConsumer.update({ where: { id: consumerId }, data: { custody } }),
    prisma.agentDeployment.updateMany({ where: { consumerId }, data: { custody } }),
  ]);
  await pushConfig(consumerId);
  if (custody === 'CENTRAL') reconcileCentral(consumerId).catch((e) => console.error('[Agent] central reconcile failed:', (e as Error).message));
}

export function startCentralTick(): void {
  setInterval(() => { reconcileCentral().catch((e) => console.error('[Agent] central tick failed:', (e as Error).message)); }, 15 * 60_000).unref();
}
