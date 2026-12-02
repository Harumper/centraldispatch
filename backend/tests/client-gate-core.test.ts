// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Open-core E1-b — the core side of the delegation gate: a CLIENT session is handed to the
 * delegation module's gate when it is loaded; with the flag off, or the module absent from
 * this edition, a CLIENT is refused everywhere. Other roles and anonymous requests pass.
 * Without the module, every client view fails closed (empty).
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const access = { role: 'CLIENT' as string | null };
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ accessFor: async () => ({ role: access.role, status: 'ACTIVE' }) }));
const { clientGate } = await import('../src/middleware/clientGate.js');
const { registerDelegationHooks, clientViews } = await import('../src/eeRegistry.js');

const app = () => {
  const a = express();
  a.use((req, _res, next) => { (req as unknown as { session: object }).session = { user: { id: 'u', dbUserId: 'u' } }; next(); });
  a.use(clientGate);
  a.all(/.*/, (_req, res) => { res.json({ reached: true }); });
  return a;
};
const moduleGate = jest.fn((_q: unknown, res: { status: (c: number) => { json: (b: unknown) => void } }) => { res.status(403).json({ code: 'FROM_MODULE' }); });

beforeEach(() => { access.role = 'CLIENT'; process.env.DELEGATION_ENABLED = 'true'; moduleGate.mockClear(); registerDelegationHooks(null); });
afterEach(() => { delete process.env.DELEGATION_ENABLED; registerDelegationHooks(null); });

describe('core client gate', () => {
  it('module absent from this edition (flag on) → a CLIENT is refused everywhere: MODULE_UNAVAILABLE', async () => {
    for (const p of ['/api/users/me', '/api/domains', '/api/setup/status']) {
      const r = await request(app()).get(p);
      expect([p, r.status, r.body.code]).toEqual([p, 403, 'MODULE_UNAVAILABLE']);
    }
  });
  it('flag off → DELEGATION_DISABLED, even when the module is loaded', async () => {
    delete process.env.DELEGATION_ENABLED;
    registerDelegationHooks({ gate: moduleGate as never, grantedInstances: async () => [], views: {} as never, clientAcmeLogs: async () => null });
    expect((await request(app()).get('/api/users/me')).body.code).toBe('DELEGATION_DISABLED');
    expect(moduleGate).not.toHaveBeenCalled();
  });
  it('module loaded + flag on → the CLIENT goes through the module gate', async () => {
    registerDelegationHooks({ gate: moduleGate as never, grantedInstances: async () => [], views: {} as never, clientAcmeLogs: async () => null });
    expect((await request(app()).get('/api/domains')).body.code).toBe('FROM_MODULE');
    expect(moduleGate).toHaveBeenCalledTimes(1);
  });
  it('other roles pass untouched, with or without the module', async () => {
    for (const role of ['ADMIN', 'OPERATOR', 'VIEWER']) {
      access.role = role;
      expect((await request(app()).get('/api/domains')).body).toEqual({ reached: true });
    }
  });
  it('without the module, client views return nothing (fail-closed)', async () => {
    expect(await clientViews().clientInstanceList([{ id: 'x' }], { instanceIds: ['x'] })).toEqual([]);
    expect(clientViews().redactDeep({ secret: 1 })).toBeNull();
  });
});
