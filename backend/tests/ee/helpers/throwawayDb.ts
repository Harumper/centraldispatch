// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** In-memory Prisma double for the throwaway enrollment tests — enforces the UNIQUE columns like PostgreSQL. */
import { Prisma } from '@prisma/client';

export type Node = { id: string; name: string; meshIp: string; status: 'PENDING' | 'ACTIVE' | 'REVOKED'; certFingerprint: string | null; certExpiresAt: Date | null };
export type Sess = { id: string; meshNodeId: string; pendingIp: string | null; nonceHash: string; throwawayFingerprint: string; status: string; expiresAt: Date; usedAt: Date | null; createdAt: Date };
type Where = Record<string, unknown>;

/** Minimal Prisma `where` semantics: equality, null, { not }, { in }, { gt/lt/lte }. */
export function matches(row: Record<string, unknown>, where: Where = {}): boolean {
  return Object.entries(where).every(([k, cond]) => {
    const v = row[k];
    if (cond === null || typeof cond !== 'object' || cond instanceof Date) return cond instanceof Date ? (v as Date).getTime() === cond.getTime() : v === cond;
    const c = cond as { not?: unknown; in?: unknown[]; gt?: Date; lt?: Date; lte?: Date };
    if ('not' in c && v === c.not) return false;
    if (c.in && !c.in.includes(v)) return false;
    if (c.gt && !((v as Date) > c.gt)) return false;
    if (c.lt && !((v as Date) < c.lt)) return false;
    if (c.lte && !((v as Date) <= c.lte)) return false;
    return true;
  });
}

const clash = () => new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' });

export function createDb() {
  const st = { nodes: [] as Node[], backends: [] as Array<{ id: string; meshNodeId: string }>, sessions: [] as Sess[], vpn: {} as Record<string, unknown>, seq: 0 };
  const withNode = (s: Sess) => ({ ...s, meshNode: st.nodes.find((n) => n.id === s.meshNodeId)! });
  const db = {
    st,
    vpnSettings: {
      findUnique: async () => ({ ...st.vpn }),
      update: async ({ data }: { data: object }) => { st.vpn = { ...st.vpn, ...data }; return st.vpn; },
    },
    backend: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        const b = st.backends.find((x) => x.id === where.id);
        return b ? { ...b, meshNode: st.nodes.find((n) => n.id === b.meshNodeId) ?? null } : null;
      },
    },
    meshNode: { update: async ({ where, data }: { where: { id: string }; data: Partial<Node> }) => Object.assign(st.nodes.find((n) => n.id === where.id)!, data) },
    vpnPendingEnrollment: {
      findMany: async ({ where }: { where: Where }) => st.sessions.filter((s) => matches(s, where)).map((s) => ({ ...s })),
      findFirst: async ({ where }: { where: Where }) => st.sessions.filter((s) => matches(s, where)).at(-1) ?? null,
      findUnique: async ({ where }: { where: { nonceHash: string } }) => { const s = st.sessions.find((x) => x.nonceHash === where.nonceHash); return s ? withNode(s) : null; },
      create: async ({ data }: { data: Partial<Sess> }) => {
        await Promise.resolve(); // let concurrent mints interleave, like real I/O
        if (st.sessions.some((s) => (data.pendingIp && s.pendingIp === data.pendingIp) || s.nonceHash === data.nonceHash || s.throwawayFingerprint === data.throwawayFingerprint)) throw clash();
        const s = { id: `s${++st.seq}`, status: 'PENDING', usedAt: null, createdAt: new Date(Date.now() + st.seq), ...data } as Sess;
        st.sessions.push(s);
        return s;
      },
      updateMany: async ({ where, data }: { where: Where; data: Partial<Sess> }) => {
        const hit = st.sessions.filter((s) => matches(s, where));
        hit.forEach((s) => Object.assign(s, data));
        return { count: hit.length };
      },
    },
    $transaction: async (ops: Array<Promise<unknown>>) => Promise.all(ops),
  };
  return db;
}
