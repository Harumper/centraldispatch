// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation D0 — which containers an account is granted (its perimeter = their subtree). A CLIENT
 * sees only that; a VIEWER / OPERATOR with grants is SCOPED to it (none = global access). An ADMIN
 * is never scopable. Any change revokes the account's sessions, so a new perimeter applies at
 * once and a withdrawn container is not reachable from an already open session.
 */
import prisma from '../../config/database.js';
import { revokeUserSessions } from '../../services/passwordManagement.js';

export type GrantErrorCode = 'USER_NOT_FOUND' | 'NOT_SCOPABLE' | 'INSTANCE_NOT_FOUND' | 'CANNOT_GRANT_MASTER';
export class GrantError extends Error {
  /** `ids`: the unknown instances (INSTANCE_NOT_FOUND) or the Masters (CANNOT_GRANT_MASTER). */
  constructor(public code: GrantErrorCode, public ids?: string[]) { super(code); }
}

const SCOPABLE = ['CLIENT', 'VIEWER', 'OPERATOR'];

async function scopableOf(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, role: true } });
  if (!user) throw new GrantError('USER_NOT_FOUND');
  if (!SCOPABLE.includes(user.role)) throw new GrantError('NOT_SCOPABLE'); // an ADMIN has full access by definition
  return user;
}

class GrantService {
  async list(userId: string) {
    await scopableOf(userId);
    const grants = await prisma.userInstanceGrant.findMany({
      where: { userId }, orderBy: { createdAt: 'asc' },
      select: { traefikId: true, createdAt: true, traefik: { select: { id: true, name: true, role: true } } },
    });
    return grants.map((g) => ({ traefikId: g.traefikId, name: g.traefik.name, role: g.traefik.role, grantedAt: g.createdAt }));
  }

  /** Replace the account's granted containers (idempotent). Revokes its sessions when the set changes. */
  async set(userId: string, traefikIds: string[]): Promise<{ grants: Awaited<ReturnType<GrantService['list']>>; changed: boolean }> {
    await scopableOf(userId);
    const wanted = [...new Set(traefikIds)];
    const found = await prisma.traefikInstance.findMany({ where: { id: { in: wanted } }, select: { id: true, role: true } });
    const missing = wanted.filter((id) => !found.some((f) => f.id === id));
    if (missing.length) throw new GrantError('INSTANCE_NOT_FOUND', missing);
    // D5: a Master carries every client's traffic — never delegable. Refused at the source, on top of
    // the usage-time guards (observableInstance / operableInstance) that already refuse it.
    const masters = found.filter((f) => f.role === 'MASTER').map((f) => f.id);
    if (masters.length) throw new GrantError('CANNOT_GRANT_MASTER', masters);
    const current = (await prisma.userInstanceGrant.findMany({ where: { userId }, select: { traefikId: true } })).map((g) => g.traefikId);
    const changed = current.length !== wanted.length || current.some((id) => !wanted.includes(id));
    if (changed) {
      await prisma.$transaction([
        prisma.userInstanceGrant.deleteMany({ where: { userId, traefikId: { notIn: wanted } } }),
        ...wanted.filter((id) => !current.includes(id)).map((traefikId) => prisma.userInstanceGrant.create({ data: { userId, traefikId } })),
      ]);
      await revokeUserSessions(userId);
      console.log(`[Delegation] Grants of account ${userId} set to ${wanted.length} container(s); sessions revoked.`);
    }
    return { grants: await this.list(userId), changed };
  }
}

export default new GrantService();
