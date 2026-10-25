// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * P1 v2-c — the backends granted to a scoped OPERATOR (its target perimeter, utils/backendGrants.ts) and its « may create
 * backend hosts » flag, set by an administrator. A grant: FULL / PORT_SCOPED (a port range, mandatory) / LOCKED (no
 * range); FULL may carry a range. Only for a VIEWER / OPERATOR account (a CLIENT writes no target, an ADMIN is not scoped).
 * The shortcut grants one backend to every OPERATOR granted a container (the « delegates of this Dispatcher »).
 */
import net from 'node:net';
import prisma from '../../config/database.js';
import type { BackendAccessMode } from '@prisma/client';
import { suggestedGrants } from './backendGrantSuggest.js';

export type BackendGrantErrorCode = 'USER_NOT_FOUND' | 'NOT_SCOPABLE' | 'BACKEND_NOT_FOUND' | 'INSTANCE_NOT_FOUND';
export class BackendGrantError extends Error {
  constructor(public code: BackendGrantErrorCode, public ids?: string[]) { super(code); }
}
export interface GrantInput { backendId: string; mode: BackendAccessMode; portStart?: number | null; portEnd?: number | null }

async function grantee(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, canCreateBackends: true } });
  if (!user) throw new BackendGrantError('USER_NOT_FOUND');
  if (user.role === 'ADMIN' || user.role === 'CLIENT') throw new BackendGrantError('NOT_SCOPABLE');
  return user;
}

/** LOCKED never keeps a range; FULL / PORT_SCOPED keep the one given (validated by the route schema). */
const range = (g: GrantInput) => (g.mode === 'LOCKED' ? { portStart: null, portEnd: null } : { portStart: g.portStart ?? null, portEnd: g.portEnd ?? null });

class BackendGrantService {
  async list(userId: string) {
    const user = await grantee(userId);
    const rows = await prisma.backendAccessGrant.findMany({
      where: { userId }, orderBy: { createdAt: 'asc' },
      select: { backendId: true, mode: true, portStart: true, portEnd: true, backend: { select: { name: true, host: true } } },
    });
    // v2-d (an aid, not a rule): how many OTHER accounts hold each backend — a shared host is a hint for a port range
    const others = await prisma.backendAccessGrant.groupBy({ by: ['backendId'], where: { userId: { not: userId } }, _count: { _all: true } });
    return {
      canCreateBackends: user.canCreateBackends,
      holders: Object.fromEntries(others.map((o) => [o.backendId, o._count._all])) as Record<string, number>,
      // hostIsName: a name, not an IPv4 — prefilled from before the delegated host floor; its next host edit must be an address
      grants: rows.map((r) => ({ backendId: r.backendId, name: r.backend.name, host: r.backend.host, mode: r.mode, portStart: r.portStart, portEnd: r.portEnd, hostIsName: !net.isIPv4(r.backend.host) })),
    };
  }

  /** Replace the account's grants and flag (idempotent). */
  async set(userId: string, input: { canCreateBackends: boolean; grants: GrantInput[] }, adminId: string | null) {
    await grantee(userId);
    const ids = [...new Set(input.grants.map((g) => g.backendId))];
    const found = await prisma.backend.findMany({ where: { id: { in: ids } }, select: { id: true } });
    const missing = ids.filter((id) => !found.some((f) => f.id === id));
    if (missing.length) throw new BackendGrantError('BACKEND_NOT_FOUND', missing);
    await prisma.$transaction([
      prisma.user.update({ where: { id: userId }, data: { canCreateBackends: input.canCreateBackends } }),
      prisma.backendAccessGrant.deleteMany({ where: { userId, backendId: { notIn: ids } } }),
      ...input.grants.map((g) => prisma.backendAccessGrant.upsert({
        where: { userId_backendId: { userId, backendId: g.backendId } },
        create: { userId, backendId: g.backendId, mode: g.mode, ...range(g), createdById: adminId },
        update: { mode: g.mode, ...range(g) },
      })),
    ]);
    return this.list(userId);
  }

  /** v2-c finishing: what its perimeter uses but it is not granted — proposed only, nothing written (backendGrantSuggest.ts). */
  async suggestions(userId: string) {
    await grantee(userId);
    return suggestedGrants(userId);
  }

  /** The shortcut: one backend granted to every OPERATOR granted this container (existing grants of it updated). */
  async grantToDelegates(traefikId: string, g: GrantInput, adminId: string | null): Promise<{ granted: number }> {
    if (!(await prisma.traefikInstance.count({ where: { id: traefikId } }))) throw new BackendGrantError('INSTANCE_NOT_FOUND');
    if (!(await prisma.backend.count({ where: { id: g.backendId } }))) throw new BackendGrantError('BACKEND_NOT_FOUND', [g.backendId]);
    const operators = await prisma.user.findMany({ where: { role: 'OPERATOR', instanceGrants: { some: { traefikId } } }, select: { id: true } });
    await prisma.$transaction(operators.map((u) => prisma.backendAccessGrant.upsert({
      where: { userId_backendId: { userId: u.id, backendId: g.backendId } },
      create: { userId: u.id, backendId: g.backendId, mode: g.mode, ...range(g), createdById: adminId },
      update: { mode: g.mode, ...range(g) },
    })));
    return { granted: operators.length };
  }
}

export default new BackendGrantService();
