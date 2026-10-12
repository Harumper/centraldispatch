// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Cert broker (lot 4) — the consumers: create (the secret is shown ONCE), perimeter (CD domains),
 * custody (ISOLATED default / CENTRAL), rotate, revoke, authenticate. A revoked consumer, an unknown
 * id or a wrong secret all get the same answer (no oracle). The perimeter is checked on the NAME
 * asked: a domain of the perimeter or one of its subdomains (a wildcard counts as its base name).
 */
import prisma from '../../../config/database.js';
import { newSecret, hashSecret, secretMatches } from './consumerToken.js';
import { encrypt } from '../../../utils/encryption.js';
import { belongsTo } from '../../../services/certSocle/domainOwnership.js';
import { logAudit } from '../../../utils/audit.js';

export type Custody = 'ISOLATED' | 'CENTRAL';
export class ConsumerError extends Error { constructor(public code: 'NOT_FOUND' | 'UNKNOWN_DOMAIN' | 'NAME_TAKEN' | 'MANAGED' | 'REVOKED', message: string) { super(message); } }

const view = {
  id: true, name: true, custody: true, instanceId: true, revokedAt: true, lastUsedAt: true, createdAt: true, domains: { select: { domain: { select: { id: true, name: true } } } },
  // Lot UI-4a: what the admin screen shows — the kind of machine (agent / Dispatcher / standby), an agent's version and host, the last refused call (C2). Never a secret.
  backendId: true, agentVersion: true, agentHost: true, lastAuthFailureAt: true, lastAuthFailure: true, standbyHost: { select: { id: true } },
} as const;
const flat = <R extends { domains: Array<{ domain: { id: string; name: string } }> }>(r: R): Omit<R, 'domains'> & { domains: Array<{ id: string; name: string }> } => ({ ...r, domains: r.domains.map((d) => d.domain) });

async function checkDomains(domainIds: string[]): Promise<string[]> {
  const ids = [...new Set(domainIds)];
  const found = await prisma.domain.findMany({ where: { id: { in: ids } }, select: { id: true } });
  if (found.length !== ids.length) throw new ConsumerError('UNKNOWN_DOMAIN', 'unknown domain in the perimeter');
  return ids;
}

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

async function existing(id: string) {
  const row = await prisma.certConsumer.findUnique({ where: { id }, select: { instanceId: true } });
  if (!row) throw new ConsumerError('NOT_FOUND', 'consumer not found');
  return row;
}

export async function setDomains(id: string, domainIds: string[]) {
  // lot 5: a Dispatcher's identity follows its Dispatcher-terminated domains (dispatcherIdentity.ts)
  if ((await existing(id)).instanceId) throw new ConsumerError('MANAGED', 'the perimeter of a Dispatcher identity follows its domains');
  const ids = await checkDomains(domainIds);
  await prisma.$transaction([prisma.certConsumerDomain.deleteMany({ where: { consumerId: id } }), prisma.certConsumerDomain.createMany({ data: ids.map((domainId) => ({ consumerId: id, domainId })) })]);
  return flat(await prisma.certConsumer.findUniqueOrThrow({ where: { id }, select: view }));
}

export async function rotateSecret(id: string) {
  const { instanceId } = await existing(id);
  // lot C3: a rotation never lifts a revocation (it used to set revokedAt back to null)
  if ((await prisma.certConsumer.findUniqueOrThrow({ where: { id }, select: { revokedAt: true } })).revokedAt) throw new ConsumerError('REVOKED', 'a revoked consumer is not rotated — create a new one (or re-register the agent)');
  const secret = newSecret();
  // a Dispatcher identity keeps its secret (encrypted) for injection — effective at its next recreate
  await prisma.certConsumer.update({ where: { id }, data: { tokenHash: hashSecret(secret), ...(instanceId ? { secretEnc: encrypt(secret) } : {}) } });
  return { username: id, password: secret };
}

export async function revokeConsumer(id: string) {
  await existing(id);
  // lot C3: the agent's rotation-overlap certificate goes too (the live channel is cut by the caller)
  return flat(await prisma.certConsumer.update({ where: { id }, data: { revokedAt: new Date(), agentPrevFingerprint: null }, select: view }));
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

/**
 * Is `name` in the perimeter? Lot C2: its MOST SPECIFIC CD domain must be a perimeter domain — `api.x`
 * declared apart from `x` is not `x`'s — and a wildcard must not also cover a foreign domain. `all` =
 * every CD domain (domainOwnership.allDomainNames); without it only the perimeter is known.
 */
export function inPerimeter(name: string, domains: string[], all: string[] = domains): boolean {
  return belongsTo(name, domains, all);
}
