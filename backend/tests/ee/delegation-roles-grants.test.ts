// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation D0/D1 — CLIENT role rules and grants (and the D1 permission bridge): a CLIENT account never takes a Keycloak role
 * (no escalation), the role lookup is cached for ONE request only, the CLIENT role is refused
 * when the module is off or for an SSO account, and changing grants revokes the client's sessions.
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

const users: Record<string, { id: string; email: string; role: string; useKeycloakRole: boolean; status: string; passwordHash?: string | null }> = {};
const instances = new Map([['i-1', 'DISPATCHER'], ['i-2', 'DISPATCHER'], ['m-1', 'MASTER']]);
let grantRows: Array<{ userId: string; traefikId: string; createdAt: Date }> = [];
const findUnique = jest.fn(async ({ where }: { where: { id?: string; email?: string } }) => (where.id ? users[where.id] ?? null : null));
const revoke = jest.fn(async () => undefined);
jest.unstable_mockModule('../../src/config/database.js', () => ({ default: {
  user: { findUnique, findFirst: async () => null },
  traefikInstance: { findMany: async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.filter((i) => instances.has(i)).map((id) => ({ id, role: instances.get(id) })) },
  userInstanceGrant: {
    findMany: async ({ where }: { where: { userId: string } }) => grantRows.filter((g) => g.userId === where.userId)
      .map((g) => ({ ...g, traefik: { id: g.traefikId, name: g.traefikId, role: 'DISPATCHER' } })),
    deleteMany: async ({ where }: { where: { userId: string; traefikId: { notIn: string[] } } }) => { grantRows = grantRows.filter((g) => g.userId !== where.userId || where.traefikId.notIn.includes(g.traefikId)); },
    create: async ({ data }: { data: { userId: string; traefikId: string } }) => { grantRows.push({ ...data, createdAt: new Date() }); },
  },
  $transaction: async (ops: Array<Promise<unknown>>) => Promise.all(ops),
} }));
jest.unstable_mockModule('../../src/services/passwordManagement.js', () => ({ revokeUserSessions: revoke }));

const { getEffectiveAccess, accessFor, requirePermission } = await import('../../src/middleware/roleAuth.js');
const { clientRoleProblem } = await import('../../src/utils/clientRolePolicy.js');
const { registerDelegationHooks } = await import('../../src/eeRegistry.js');
const { getAllRoles } = await import('../../src/middleware/permissions.js');
const { default: grants, GrantError } = await import('../../src/ee/delegation/grantService.js');

beforeEach(() => {
  for (const k of Object.keys(users)) delete users[k];
  users.c1 = { id: 'c1', email: 'c@x.test', role: 'CLIENT', useKeycloakRole: true, status: 'ACTIVE', passwordHash: 'h' };
  users.v1 = { id: 'v1', email: 'v@x.test', role: 'VIEWER', useKeycloakRole: false, status: 'ACTIVE' };
  users.a1 = { id: 'a1', email: 'a@x.test', role: 'ADMIN', useKeycloakRole: false, status: 'ACTIVE' };
  grantRows = []; findUnique.mockClear(); revoke.mockClear();
  process.env.DELEGATION_ENABLED = 'true';
});
afterEach(() => { delete process.env.DELEGATION_ENABLED; });

describe('requirePermission bridge (D1)', () => {
  const run = async (userId: string, perm: string, vouched?: string) => {
    const req = { session: { user: { id: userId, dbUserId: userId, localAuth: true } }, clientPermission: vouched } as never;
    let code = 0; let passed = false;
    const res = { status: (c: number) => { code = c; return { json: () => undefined }; } } as never;
    await requirePermission(perm)(req, res, () => { passed = true; });
    return passed ? 'next' : code;
  };
  it('a CLIENT passes ONLY the permission its allow-list entry vouches for, never another, never without it', async () => {
    expect(await run('c1', 'backends:read', 'backends:read')).toBe('next');
    expect(await run('c1', 'backends:write', 'backends:read')).toBe(403);
    expect(await run('c1', 'backends:read')).toBe(403);
  });
  it('the vouch is for CLIENTs only: other roles keep their own permissions', async () => {
    expect(await run('v1', 'backends:write', 'backends:write')).toBe(403); // VIEWER cannot write, vouch ignored
    expect(await run('v1', 'backends:read')).toBe('next');
  });
});

describe('CLIENT role', () => {
  it('a CLIENT account stays CLIENT even when its Keycloak session carries "admin" (no escalation)', async () => {
    expect((await getEffectiveAccess({ id: 'kc', email: 'c@x.test', dbUserId: 'c1', roles: ['admin', 'traefik-admin'] })).role).toBe('CLIENT');
  });
  it('the lookup is cached on the REQUEST (gate + requirePermission share it), never across requests', async () => {
    const user = { id: 'c1', email: 'c@x.test', dbUserId: 'c1', localAuth: true };
    const req1 = {};
    await accessFor(req1, user); await accessFor(req1, user);
    expect(findUnique).toHaveBeenCalledTimes(1);
    users.c1.role = 'VIEWER'; // role changed by an admin: the NEXT request sees it, same session object or not
    expect((await accessFor({}, user)).role).toBe('VIEWER');
  });
  it('policy: refused when the module is off or not in this edition, refused for an SSO account, fine for a local one; other roles unaffected', () => {
    expect(clientRoleProblem('CLIENT', { local: true })).toBe('DELEGATION_DISABLED'); // flag on, module not loaded
    registerDelegationHooks({ gate: (_q, _s, next) => next(), grantedInstances: async () => [], views: {} as never, clientAcmeLogs: async () => null });
    expect(clientRoleProblem('CLIENT', { local: true })).toBeNull();
    expect(clientRoleProblem('CLIENT', { local: false })).toBe('CLIENT_LOCAL_ONLY');
    expect(clientRoleProblem('VIEWER', { local: false })).toBeNull();
    delete process.env.DELEGATION_ENABLED;
    expect(clientRoleProblem('CLIENT', { local: true })).toBe('DELEGATION_DISABLED');
    registerDelegationHooks(null);
  });
  it('CLIENT is only offered in the role list when the module is on', () => {
    expect(getAllRoles()).toContain('CLIENT');
    delete process.env.DELEGATION_ENABLED;
    expect(getAllRoles()).toEqual(['ADMIN', 'OPERATOR', 'VIEWER']);
  });
});

describe('grants', () => {
  it('for an existing CLIENT / VIEWER / OPERATOR account, never an ADMIN; unknown containers are named', async () => {
    await expect(grants.set('nobody', [])).rejects.toMatchObject({ code: 'USER_NOT_FOUND' });
    await expect(grants.set('a1', ['i-1'])).rejects.toMatchObject({ code: 'NOT_SCOPABLE' });
    await expect(grants.list('a1')).rejects.toMatchObject({ code: 'NOT_SCOPABLE' });
    await expect(grants.set('c1', ['i-1', 'i-404'])).rejects.toMatchObject({ code: 'INSTANCE_NOT_FOUND', ids: ['i-404'] });
    expect(revoke).not.toHaveBeenCalled();
    expect((await grants.set('v1', ['i-1'])).changed).toBe(true); // a VIEWER is scopable: its sessions are revoked too
    expect(revoke).toHaveBeenCalledWith('v1');
  });
  it('set replaces the grants and revokes the client sessions; the same set again changes nothing', async () => {
    let r = await grants.set('c1', ['i-1', 'i-2']);
    expect([r.changed, r.grants.map((g) => g.traefikId).sort()]).toEqual([true, ['i-1', 'i-2']]);
    expect(revoke).toHaveBeenCalledWith('c1');
    r = await grants.set('c1', ['i-2', 'i-1']);
    expect(r.changed).toBe(false);
    expect(revoke).toHaveBeenCalledTimes(1);
    r = await grants.set('c1', ['i-2']); // a container withdrawn → sessions revoked again
    expect([r.changed, r.grants.map((g) => g.traefikId)]).toEqual([true, ['i-2']]);
    expect(revoke).toHaveBeenCalledTimes(2);
  });
  it('D5: a MASTER is never grantable (refused at the source, nothing written, no revocation); a dispatcher is', async () => {
    await expect(grants.set('c1', ['i-1', 'm-1'])).rejects.toMatchObject({ code: 'CANNOT_GRANT_MASTER', ids: ['m-1'] });
    expect(grantRows).toEqual([]);
    expect(revoke).not.toHaveBeenCalled();
    expect((await grants.set('c1', ['i-1'])).changed).toBe(true);
  });
  it('GrantError carries its code', () => { expect(new GrantError('NOT_SCOPABLE').code).toBe('NOT_SCOPABLE'); });
});
