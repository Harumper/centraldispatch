// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend cert agent (lot 6b) — CENTRAL custody, opted in per agent (`CertConsumer.custody`). CD
 * issues through its certificate socle (key AES-GCM encrypted with ENCRYPTION_KEY, `consumerId` =
 * the agent) and PUSHES certificate + key on the agent's mTLS channel — the only path the key ever
 * travels; the agent installs with its atomic install (pair check, swap, rollback). The clock is the
 * socle's: its daily `renewDue` re-issues, the `certificateStored` hook pushes at once; a 15-min
 * tick (and every (re)connection) pushes whatever the agent does not hold yet. The agent itself
 * carries no clock in this mode. Lot C3: the certificate is the AGENT's own row (owner = the agent:
 * never shared with CD's edge nor with another consumer for the same names), and the perimeter is
 * re-checked at every issuance and push — a narrowed agent stops receiving keys and renewals at once.
 */
import prisma from '../../config/database.js';
import { acmeDirectory, issuerEnabled } from '../../services/certSocle/certDirectory.js';
import { nameKeyOf, normalizeNames } from '../../services/certSocle/certNames.js';
import { centralKey } from '../../services/certSocle/certStore.js';
import { issueAndStore } from '../../services/certSocle/certIssuance.js';
import { isOnline, send, pushConfig } from './agentRegistry.js';
import { inPerimeter } from '../delegation/certBroker/consumerService.js';
import { allDomainNames } from '../../services/certSocle/domainOwnership.js';

type Custody = 'ISOLATED' | 'CENTRAL';

/** The agent's OWN certificate for these names (lot C3: owner = the agent). */
async function centralRow(names: string[], consumerId: string) {
  return prisma.issuedCertificate.findFirst({
    where: { nameKey: nameKeyOf(normalizeNames(names)), directory: acmeDirectory(), owner: consumerId, custody: 'CENTRAL', keyEnc: { not: null }, notAfter: { gt: new Date() } },
  });
}

async function centralDeployments(consumerId?: string) {
  return prisma.agentDeployment.findMany({
    where: { consumer: { custody: 'CENTRAL', revokedAt: null, backendId: { not: null }, ...(consumerId ? { id: consumerId } : {}) } },
    include: { consumer: { select: { domains: { select: { domain: { select: { name: true } } } } } } },
    orderBy: { createdAt: 'asc' },
  });
}
type CentralDeployment = Awaited<ReturnType<typeof centralDeployments>>[number];

/** Lot C3: the deployment's names still in its agent's CURRENT perimeter (most specific domain) — else recorded, nothing issued nor pushed. */
async function stillInPerimeter(d: CentralDeployment, all: string[]): Promise<boolean> {
  const perimeter = d.consumer.domains.map((x) => x.domain.name.toLowerCase());
  const outside = d.names.filter((n) => !inPerimeter(n, perimeter, all));
  if (!outside.length) return true;
  await prisma.agentDeployment.update({ where: { id: d.id }, data: { lastError: `outside the agent's perimeter now: ${outside.join(', ')} — not issued nor pushed` } }).catch(() => {});
  return false;
}

/**
 * Lot C3 — a pushed certificate the agent failed to install is not pushed again before a backoff
 * (15 min doubling, ≤ 6 h; the agent backs off too and never restarts its service twice for it); a NEW
 * certificate (a renewal) or a success clears it. In memory: a restart of CD only resets the delay.
 */
const pushBackoff = new Map<string, { fingerprint: string; failures: number; until: number }>();
export function notePushResult(deploymentId: string, ok: boolean, fingerprint: unknown, now: number = Date.now()): void {
  if (ok || typeof fingerprint !== 'string') { if (ok) pushBackoff.delete(deploymentId); return; }
  const prev = pushBackoff.get(deploymentId);
  const failures = prev?.fingerprint === fingerprint ? prev.failures + 1 : 1;
  pushBackoff.set(deploymentId, { fingerprint, failures, until: now + Math.min(15 * 60_000 * 2 ** (failures - 1), 6 * 3_600_000) });
}
export const backedOff = (deploymentId: string, fingerprint: string, now: number = Date.now()): boolean => {
  const b = pushBackoff.get(deploymentId);
  return !!b && b.fingerprint === fingerprint && now < b.until;
};

/** Push the CENTRAL certificates the agent does not hold yet (its last reported fingerprint differs). */
export async function pushCertificates(consumerId: string): Promise<number> {
  if (!isOnline(consumerId)) return 0;
  let pushed = 0;
  const all = await allDomainNames();
  for (const d of await centralDeployments(consumerId)) {
    if (!(await stillInPerimeter(d, all))) continue;
    const row = await centralRow(d.names, d.consumerId);
    const key = row ? centralKey(row) : null;
    if (!row || !key || row.fingerprint === d.lastFingerprint || backedOff(d.id, row.fingerprint)) continue;
    if (send(consumerId, { type: 'certificate', deploymentId: d.id, certPem: row.certPem, keyPem: key, fingerprint: row.fingerprint })) pushed++;
  }
  return pushed;
}

/** Issue what a CENTRAL deployment lacks (bounded by the socle's rate limit), then push. */
export async function reconcileCentral(consumerId?: string): Promise<void> {
  const deployments = await centralDeployments(consumerId);
  const all = await allDomainNames();
  for (const d of deployments) {
    if (!(await stillInPerimeter(d, all)) || await centralRow(d.names, d.consumerId)) continue;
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
