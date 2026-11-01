// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T6a — the 1:1 rule against the REAL database (DELEGATION_DB_URL; skipped otherwise): the loader reads grants,
 * services (their routes' instances, their creator), the agent's perimeter and deployments; `mayManageAgent` = every agent
 * for an admin and a global operator, the rule for a scoped operator, nothing for a viewer / client. Nothing written.
 */
import { it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import { describeRealDb } from '../helpers/realDb.js';

const who = { role: 'ADMIN', scope: null as null | { instanceIds: string[]; ownerId: string; grantee?: string } };
jest.unstable_mockModule('../../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_q: unknown, _s: unknown, n: () => void) => n(), accessFor: async () => ({ role: who.role, status: 'ACTIVE', scoped: !!who.scope }) }));
jest.unstable_mockModule('../../src/utils/scope.js', () => ({ scopeFor: async () => who.scope }));
const dbUrl = process.env.DELEGATION_DB_URL;
const T = `t6a${Date.now()}`;

describeRealDb('lot T6a — the 1:1 rule (real database)', dbUrl, () => {
  let prisma: typeof import('../../src/config/database.js').default;
  let mod: typeof import('../../src/ee/agent/operatorScope.js');
  const id: Record<string, string> = {};
  const req = { session: { user: { id: 'u', dbUserId: 'x' } } };
  const asScoped = () => { who.role = 'OPERATOR'; who.scope = { instanceIds: [id.i1], ownerId: id.op, grantee: id.op }; };
  const may = (b: string, d?: string) => mod.mayManageAgent(req, id[b], d ? id[d] : undefined);
  const blockers = async (b: string, d?: string) => mod.exclusivityBlockers((await mod.exclusivityContext(who.scope as never, id[b], d ? id[d] : undefined))!);

  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    prisma = (await import('../../src/config/database.js')).default;
    mod = await import('../../src/ee/agent/operatorScope.js');
    for (const k of ['op', 'other']) id[k] = (await prisma.user.create({ data: { email: `${k}@${T}.test`, role: 'OPERATOR', status: 'ACTIVE' } })).id;
    for (const k of ['i1', 'i2']) id[k] = (await prisma.traefikInstance.create({ data: { name: `${T}-${k}`, containerName: `${T}-${k}` } })).id;
    for (const [k, inst] of [['d1', 'i1'], ['d2', 'i2']]) id[k] = (await prisma.domain.create({ data: { name: `${k}.${T}.example.com`, traefikId: id[inst] } })).id;
    const backend = async (k: string, grants: Array<[string, string]>) => {
      id[k] = (await prisma.backend.create({ data: { name: `${T}-${k}`, host: `${k}.${T}.lan`, accessGrants: { create: grants.map(([u, mode]) => ({ userId: id[u], mode: mode as never })) } } })).id;
    };
    const service = async (k: string, b: string, domains: string[], creator = 'op') => {
      const s = await prisma.service.create({ data: { name: `${T}-${k}`, createdById: id[creator], backends: { create: [{ backendId: id[b], port: 443, protocol: 'https' }] } } });
      for (const d of domains) await prisma.route.create({ data: { name: `${T}-${k}-${d}`, domainId: id[d], serviceId: s.id, subdomain: k, serviceUrl: 'https://x:443' } });
    };
    await backend('bEx', [['op', 'FULL']]); await service('sex', 'bEx', ['d1']);
    await backend('bPort', [['op', 'PORT_SCOPED']]); await service('sport', 'bPort', ['d1']);
    await backend('bShared', [['op', 'FULL'], ['other', 'LOCKED']]); await service('sshared', 'bShared', ['d1']);
    await backend('bForeign', [['op', 'FULL']]); await service('sforeign', 'bForeign', ['d1', 'd2']);
    await backend('bOrphan', [['op', 'FULL']]); await service('sorphan', 'bOrphan', [], 'other');
    await backend('bAgent', [['op', 'FULL']]); await service('sagent', 'bAgent', ['d1']);
    await prisma.certConsumer.create({ data: { name: `${T}-agent`, tokenHash: 'x', backendId: id.bAgent, domains: { create: [{ domainId: id.d1 }, { domainId: id.d2 }] } } });
    await backend('bMine', [['op', 'FULL']]); await service('smine', 'bMine', ['d1']);
    await prisma.certConsumer.create({ data: { name: `${T}-mine`, tokenHash: 'y', backendId: id.bMine, domains: { create: [{ domainId: id.d1 }] } } });
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.certConsumer.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.domain.deleteMany({ where: { name: { contains: T } } });
    await prisma.service.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.backend.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.user.deleteMany({ where: { email: { endsWith: `@${T}.test` } } });
    await prisma.$disconnect();
  });

  it('a scoped operator: its exclusive hosts (with or without an agent of its own) → yes', async () => {
    asScoped();
    expect([await may('bEx'), await may('bMine'), await may('bEx', 'd1')]).toEqual([true, true, true]);
    expect(await blockers('bMine', 'd1')).toEqual([]);
  });

  it.each([
    ['bPort', undefined, 'NOT_FULL_GRANT'], ['bShared', undefined, 'SHARED_GRANT'], ['bForeign', undefined, 'FOREIGN_SERVICE'],
    ['bOrphan', undefined, 'FOREIGN_SERVICE'], ['bAgent', undefined, 'FOREIGN_AGENT_DOMAIN'], ['bEx', 'd2', 'FOREIGN_DOMAIN'],
  ])('a scoped operator: %s (domain %s) → refused, %s', async (b, d, code) => {
    asScoped();
    expect(await may(b, d)).toBe(false);
    expect(await blockers(b, d)).toEqual([code]);
  });

  it('the agent\'s DEPLOYMENTS count too: one on a domain outside its instances → refused (FOREIGN_AGENT_DOMAIN)', async () => {
    asScoped();
    const agent = await prisma.certConsumer.findFirstOrThrow({ where: { name: `${T}-mine` } });
    const dep = await prisma.agentDeployment.create({ data: { consumerId: agent.id, domainId: id.d2, names: [`x.d2.${T}.example.com`], certPath: '/c', keyPath: '/k' } });
    expect(await blockers('bMine')).toEqual(['FOREIGN_AGENT_DOMAIN']);
    await prisma.agentDeployment.delete({ where: { id: dep.id } });
    expect(await may('bMine')).toBe(true);
  });

  it('an unknown backend → refused (never a crash)', async () => {
    asScoped();
    expect(await mod.mayManageAgent(req, '22222222-2222-4222-8222-222222222222')).toBe(false);
  });

  it('an admin and a GLOBAL operator (no scope): every agent; a viewer, a client, a scoped viewer (no grantee): none', async () => {
    for (const [role, scope, expected] of [['ADMIN', null, true], ['OPERATOR', null, true], ['VIEWER', null, false], ['CLIENT', { instanceIds: [id.i1], ownerId: id.op }, false], ['VIEWER', { instanceIds: [id.i1], ownerId: id.op }, false]] as const) {
      who.role = role; who.scope = scope as typeof who.scope;
      expect([role, await may('bShared'), await may('bAgent')]).toEqual([role, expected, expected]);
    }
  });

  it('a grant change closes the management at once (re-checked, nothing stored): another account granted → refused', async () => {
    asScoped();
    expect(await may('bEx')).toBe(true);
    await prisma.backendAccessGrant.create({ data: { userId: id.other, backendId: id.bEx, mode: 'LOCKED' } });
    expect(await may('bEx')).toBe(false);
    await prisma.backendAccessGrant.deleteMany({ where: { userId: id.other, backendId: id.bEx } });
    expect(await may('bEx')).toBe(true);
  });
});
