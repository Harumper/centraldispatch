// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Machine identities (CertConsumer) — what the certificate agents and the standby hosts share, moved out of the cert
 * broker (lot R1, a pure move): the identity's view, its perimeter (CD domains: setDomains / inPerimeter), its
 * revocation. A revoked identity, an unknown id… answer the same (no oracle). The perimeter is checked on the NAME
 * asked: a domain of the perimeter or one of its subdomains (a wildcard counts as its base name).
 */
import prisma from '../../config/database.js';
import { belongsTo } from '../../services/certSocle/domainOwnership.js';

export type Custody = 'ISOLATED' | 'CENTRAL';
export class ConsumerError extends Error { constructor(public code: 'NOT_FOUND' | 'UNKNOWN_DOMAIN' | 'NAME_TAKEN' | 'MANAGED' | 'REVOKED', message: string) { super(message); } }

export const view = {
  id: true, name: true, custody: true, instanceId: true, revokedAt: true, lastUsedAt: true, createdAt: true, domains: { select: { domain: { select: { id: true, name: true } } } },
  // Lot UI-4a: what the admin screen shows — the kind of machine (agent / Dispatcher / standby), an agent's version and host, the last refused call (C2). Never a secret.
  backendId: true, agentVersion: true, agentHost: true, lastAuthFailureAt: true, lastAuthFailure: true, standbyHost: { select: { id: true } },
} as const;
export const flat = <R extends { domains: Array<{ domain: { id: string; name: string } }> }>(r: R): Omit<R, 'domains'> & { domains: Array<{ id: string; name: string }> } => ({ ...r, domains: r.domains.map((d) => d.domain) });

export async function checkDomains(domainIds: string[]): Promise<string[]> {
  const ids = [...new Set(domainIds)];
  const found = await prisma.domain.findMany({ where: { id: { in: ids } }, select: { id: true } });
  if (found.length !== ids.length) throw new ConsumerError('UNKNOWN_DOMAIN', 'unknown domain in the perimeter');
  return ids;
}

export async function existing(id: string) {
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

export async function revokeConsumer(id: string) {
  await existing(id);
  // lot C3: the agent's rotation-overlap certificate goes too (the live channel is cut by the caller)
  return flat(await prisma.certConsumer.update({ where: { id }, data: { revokedAt: new Date(), agentPrevFingerprint: null }, select: view }));
}

/**
 * Is `name` in the perimeter? Lot C2: its MOST SPECIFIC CD domain must be a perimeter domain — `api.x`
 * declared apart from `x` is not `x`'s — and a wildcard must not also cover a foreign domain. `all` =
 * every CD domain (domainOwnership.allDomainNames); without it only the perimeter is known.
 */
export function inPerimeter(name: string, domains: string[], all: string[] = domains): boolean {
  return belongsTo(name, domains, all);
}
