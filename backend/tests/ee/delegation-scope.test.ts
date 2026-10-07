// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation D1 — the perimeter helper (utils/scope.ts) and the client view (utils/scopeRedact.ts):
 * resolveScope (CLIENT → its grants, other roles → null so the core is unchanged), the Prisma
 * fragments with some/every exclusivity, AND-combination (a fragment can never overwrite the
 * handler's own `id`), assertInScope → 404, and the redaction of infra/secret keys.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

const access = { role: 'CLIENT' as string | null };
const grants = jest.fn(async () => [{ traefikId: 'i1' }, { traefikId: 'i2' }]);
const count = jest.fn(async () => 0);
jest.unstable_mockModule('../../src/middleware/roleAuth.js', () => ({ accessFor: async () => ({ role: access.role, status: 'ACTIVE' }) }));
jest.unstable_mockModule('../../src/config/database.js', () => ({
  default: { userInstanceGrant: { findMany: grants }, domain: { count }, traefikInstance: { count } },
}));
const { resolveScope, scopeFor, scopeWhere, withScope, assertInScope } = await import('../../src/utils/scope.js');
const { registerDelegationHooks } = await import('../../src/eeRegistry.js');
// The delegation module's grant lookup (its real one reads the same table through Prisma).
registerDelegationHooks({ gate: (_q, _s, next) => next(), grantedInstances: async () => (await grants()).map((g) => g.traefikId), views: {} as never, clientAcmeLogs: async () => null });
const { redactDeep, silhouette } = await import('../../src/ee/delegation/scopeRedact.js');

const user = { id: 'u', dbUserId: 'u' } as never;
beforeEach(() => { access.role = 'CLIENT'; grants.mockClear(); count.mockClear(); });

describe('resolveScope / scopeFor', () => {
  it('CLIENT → its granted instances; ADMIN/OPERATOR/VIEWER → null (core unchanged)', async () => {
    expect(await resolveScope({}, user)).toEqual({ instanceIds: ['i1', 'i2'] });
    for (const role of ['ADMIN', 'OPERATOR', 'VIEWER']) {
      access.role = role;
      expect(await resolveScope({}, user)).toBeNull();
    }
  });
  it('without the delegation module, a CLIENT sees nothing (fail-closed)', async () => {
    registerDelegationHooks(null);
    expect(await resolveScope({}, user)).toEqual({ instanceIds: [] });
    registerDelegationHooks({ gate: (_q, _s, next) => next(), grantedInstances: async () => (await grants()).map((g) => g.traefikId), views: {} as never, clientAcmeLogs: async () => null });
  });
  it('a CLIENT without DB id sees nothing (fail-closed), and the scope is resolved once per request', async () => {
    expect(await resolveScope({}, { id: 'x' } as never)).toEqual({ instanceIds: [] });
    const req = { session: { user } };
    await scopeFor(req); await scopeFor(req);
    expect(grants).toHaveBeenCalledTimes(1);
    await scopeFor({ session: { user } });
    expect(grants).toHaveBeenCalledTimes(2); // a new request = a new lookup
  });
});

describe('scopeWhere', () => {
  const s = { instanceIds: ['i1'] };
  const routeIn = { domain: { traefikId: { in: ['i1'] } } };
  const serviceIn = { routes: { some: routeIn, every: routeIn } };
  it('null scope → {} for every type', () => {
    for (const f of Object.values(scopeWhere)) expect(f(null)).toEqual({});
  });
  it('instance / domain / route fragments', () => {
    expect(scopeWhere.instance(s)).toEqual({ id: { in: ['i1'] } });
    expect(scopeWhere.domain(s)).toEqual({ traefikId: { in: ['i1'] } });
    expect(scopeWhere.route(s)).toEqual(routeIn);
  });
  it('service = SOME and EVERY route in scope; backend = SOME and EVERY service in scope (exclusivity)', () => {
    expect(scopeWhere.service(s)).toEqual(serviceIn);
    expect(scopeWhere.backend(s)).toEqual({ services: { some: { service: serviceIn }, every: { service: serviceIn } } });
  });
  it('withScope ANDs — the instance fragment cannot overwrite the requested id', () => {
    expect(withScope({ id: 'other' }, scopeWhere.instance(s))).toEqual({ AND: [{ id: 'other' }, { id: { in: ['i1'] } }] });
    expect(withScope({ id: 'x' }, scopeWhere.instance(null))).toEqual({ id: 'x' });
  });
  it('no handler spreads a fragment into its own where (the key-collision bug class)', () => {
    const files: string[] = [];
    const walk = (d: string) => readdirSync(d).forEach((f) => { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.ts')) files.push(p); });
    walk(new URL('../../src', import.meta.url).pathname);
    expect(files.filter((f) => /\.\.\.scopeWhere\./.test(readFileSync(f, 'utf8')))).toEqual([]);
  });
});

describe('assertInScope', () => {
  it('null scope → no query; out of scope → 404 error; in scope → passes', async () => {
    await assertInScope(null, 'domain', 'd');
    expect(count).not.toHaveBeenCalled();
    await expect(assertInScope({ instanceIds: ['i1'] }, 'domain', 'd')).rejects.toMatchObject({ status: 404 });
    expect(count).toHaveBeenCalledWith({ where: { AND: [{ id: 'd' }, { traefikId: { in: ['i1'] } }] } });
    count.mockResolvedValueOnce(1);
    await expect(assertInScope({ instanceIds: ['i1'] }, 'instance', 'i1')).resolves.toBeUndefined();
  });
});

describe('client view', () => {
  it('redactDeep drops infra/secret keys at any depth and keeps Dates', () => {
    const at = new Date();
    const out = redactDeep({ id: 'd', at, traefik: { customConfig: 'x', config: {}, name: 'n' }, routes: [{ id: 'r', basicAuth: 'h' }], dnsCredential: {}, dynHost: {} });
    expect(out).toEqual({ id: 'd', at, traefik: { name: 'n' }, routes: [{ id: 'r' }] });
    expect(out.at).toBeInstanceOf(Date);
  });
  it('silhouette = id + role only', () => {
    expect(silhouette({ id: 'm', role: 'MASTER', name: 'secret', children: [] } as never)).toEqual({ id: 'm', role: 'MASTER', silhouette: true });
  });
});
