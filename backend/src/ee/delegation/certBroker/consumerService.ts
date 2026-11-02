// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Cert broker (lot 4) — the consumers: create (the secret is shown ONCE), rotate, authenticate. A revoked consumer,
 * an unknown id or a wrong secret all get the same answer (no oracle). Lot R1: the identity's view, perimeter and
 * revocation, shared with the agents and the standby hosts, live in ee/machineIdentity.
 */
import prisma from '../../../config/database.js';
import { secretMatches } from './consumerToken.js';
import { newSecret, hashSecret } from '../../machineIdentity/identityToken.js';
import { type Custody, ConsumerError, view, flat, checkDomains, existing } from '../../machineIdentity/identityService.js';
import { encrypt } from '../../../utils/encryption.js';
import { logAudit } from '../../../utils/audit.js';




export async function createConsumer(input: { name: string; domainIds: string[]; custody?: Custody }) {
  const ids = await checkDomains(input.domainIds);
  const secret = newSecret();
  try {
    const row = await prisma.certConsumer.create({
      data: { name: input.name, tokenHash: hashSecret(secret), custody: input.custody ?? 'ISOLATED', domains: { create: ids.map((domainId) => ({ domainId })) } },
      select: view,
    });
    return { consumer: flat(row), username: row.id, password: secret };
  } catch (e) {
    if ((e as { code?: string }).code === 'P2002') throw new ConsumerError('NAME_TAKEN', 'a consumer with this name already exists');
    throw e;
  }
}

export const listConsumers = async () => (await prisma.certConsumer.findMany({ orderBy: { createdAt: 'asc' }, select: view })).map(flat);

/** Lot UI-4a — the broker's refusals outside a perimeter (audit traces written since lot C2), newest first. */
export const brokerRefusals = async (take = 100) => prisma.auditLog.findMany({
  where: { resourceType: 'CertConsumer', category: 'AUTH', action: 'ERROR' }, orderBy: { createdAt: 'desc' }, take,
  select: { id: true, createdAt: true, resourceId: true, resourceName: true, message: true },
});



export async function rotateSecret(id: string) {
  const { instanceId } = await existing(id);
  // lot C3: a rotation never lifts a revocation (it used to set revokedAt back to null)
  if ((await prisma.certConsumer.findUniqueOrThrow({ where: { id }, select: { revokedAt: true } })).revokedAt) throw new ConsumerError('REVOKED', 'a revoked consumer is not rotated — create a new one (or re-register the agent)');
  const secret = newSecret();
  // a Dispatcher identity keeps its secret (encrypted) for injection — effective at its next recreate
  await prisma.certConsumer.update({ where: { id }, data: { tokenHash: hashSecret(secret), ...(instanceId ? { secretEnc: encrypt(secret) } : {}) } });
  return { username: id, password: secret };
}


export interface AuthedConsumer { id: string; name: string; custody: Custody; domains: string[] }

const AUDIT_EVERY_MS = 10 * 60_000;

/**
 * Lot C2 — a KNOWN consumer refused (revoked, or a wrong secret: typically a Dispatcher still holding the
 * secret of a rotated identity) is never silent: recorded on the consumer (status) and audited (at most
 * every 10 min per consumer). The caller's answer stays the same 401.
 */
async function recordAuthFailure(row: { id: string; name: string; lastAuthFailureAt: Date | null }, reason: string): Promise<void> {
  const now = new Date();
  await prisma.certConsumer.update({ where: { id: row.id }, data: { lastAuthFailureAt: now, lastAuthFailure: reason } }).catch(() => {});
  if (row.lastAuthFailureAt && now.getTime() - row.lastAuthFailureAt.getTime() < AUDIT_EVERY_MS) return;
  console.warn(`[CertBroker] ${row.name}: refused (${reason})`);
  await logAudit({ action: 'LOGIN_FAILED', category: 'AUTH', resourceType: 'CertConsumer', resourceId: row.id, resourceName: row.name, message: `cert broker: ${reason}` });
}

/** The consumer behind Basic credentials, or null (unknown, revoked, wrong secret — same answer). */
export async function authenticate(user: string, pass: string): Promise<AuthedConsumer | null> {
  if (!/^[0-9a-f-]{36}$/i.test(user)) return null;
  const row = await prisma.certConsumer.findUnique({ where: { id: user }, select: { id: true, name: true, custody: true, tokenHash: true, revokedAt: true, lastAuthFailureAt: true, domains: { select: { domain: { select: { name: true } } } } } });
  if (!row) return null;
  if (row.revokedAt) { await recordAuthFailure(row, 'revoked identity used'); return null; }
  if (!secretMatches(pass, row.tokenHash)) { await recordAuthFailure(row, 'wrong secret (a rotated identity? recreate its Dispatcher)'); return null; }
  await prisma.certConsumer.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  return { id: row.id, name: row.name, custody: row.custody as Custody, domains: row.domains.map((d) => d.domain.name.toLowerCase()) };
}

