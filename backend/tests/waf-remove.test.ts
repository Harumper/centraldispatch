// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WAF lot C — « Remove the WAF » from a Dispatcher: every domain's WAF off, then the NORMAL reconcile (domainWaf)
 * derives the flag (false), routes the Master direct and removes the container; the Master's « recreate required »
 * is read back and said (unknown → null, never « no »); a removal that did not complete is a 502, retryable.
 * Route: admin only (403 ADMIN_ONLY), in the account's scope (another perimeter's Dispatcher → 404, nothing done).
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type Row = Record<string, any>;
const db = { instance: null as Row | null, domains: [] as Row[], updateMany: [] as Row[], instanceUpdates: [] as Row[], inScope: true, audits: [] as Row[] };
const wafOn = () => db.domains.filter((d) => d.wafEnabled);
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  domain: {
    findMany: async () => wafOn().map((d) => ({ name: d.name })),
    updateMany: async (a: Row) => { db.updateMany.push(a); for (const d of wafOn()) d.wafEnabled = false; return { count: 0 }; },
    count: async () => wafOn().length,
  },
  traefikInstance: {
    findUnique: async () => db.instance,
    update: async (a: { data: Row }) => { db.instanceUpdates.push(a.data); Object.assign(db.instance!, a.data); return {}; },
    count: async () => (db.inScope ? 1 : 0),
  },
  auditLog: { create: async (a: Row) => { db.audits.push(a); return {}; } },
} }));
const ops = { undeployFails: false };
const undeploy = jest.fn(async () => { if (ops.undeployFails) throw new Error('Master routing not applied'); db.instance!.wafContainerName = null; return { success: true }; });
const deploy = jest.fn(async () => ({ success: true }));
jest.unstable_mockModule('../src/services/waf/wafContainerOps.js', () => ({ deploy, undeploy, applyMasterRouting: jest.fn(async () => ({ applied: true })) }));
jest.unstable_mockModule('../src/services/waf/wafReload.js', () => ({ hotReloadState: async () => 'ready', reloadWafRules: jest.fn(), WafReloadError: class extends Error {} }));
const drift = { value: { recreateRequired: true, reasons: ['credential-env'] } as Row | null, fails: false };
jest.unstable_mockModule('../src/services/traefik/instanceVersion.js', () => ({ getTraefikVersion: async () => { if (drift.fails) throw new Error('docker down'); return { version: 'v3', staticConfig: drift.value ?? undefined }; } }));
let role = 'ADMIN';
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role, status: 'ACTIVE' }) }));
jest.unstable_mockModule('../src/utils/scope.js', () => ({ scopeFor: async () => (db.inScope ? null : { instanceIds: ['other'] }), scopeWhere: { observableInstance: () => ({}), service: () => ({}) }, withScope: (w: object) => w, isInScope: async () => db.inScope }));
jest.unstable_mockModule('../src/services/wafService.js', () => ({ default: {} }));
jest.unstable_mockModule('../src/services/waf/wafImage.js', () => ({ wafImageTarget: () => ({ ref: 'waf:test' }) }));

const { removeDispatcherWaf } = await import('../src/services/waf/wafRemove.js');
const router = (await import('../src/routes/traefik/waf.js')).default;
const app = express().use(express.json()).use((req, _res, next) => { (req as Row).session = { user: { id: 'u1' } }; next(); }).use(router);

beforeEach(() => {
  db.instance = { id: 'd1', role: 'DISPATCHER', parentId: 'm1', wafEnabled: true, wafContainerName: 'waf-beta' };
  db.domains = [{ name: 'a.example.test', wafEnabled: true }, { name: 'b.example.test', wafEnabled: true }, { name: 'c.example.test', wafEnabled: false }];
  db.updateMany = []; db.instanceUpdates = []; db.audits = []; db.inScope = true;
  ops.undeployFails = false; drift.value = { recreateRequired: true, reasons: ['credential-env'] }; drift.fails = false; role = 'ADMIN';
  undeploy.mockClear(); deploy.mockClear();
});

describe('removeDispatcherWaf — the normal path, honest about the Master', () => {
  it('turns every WAF domain off, then the reconcile derives the flag (false) and removes the container — never a deploy', async () => {
    const r = await removeDispatcherWaf('d1');
    expect(db.updateMany).toEqual([{ where: { traefikId: 'd1', wafEnabled: true }, data: { wafEnabled: false } }]);
    expect(db.instanceUpdates).toEqual([{ wafEnabled: false }]); // derived by reconcileDispatcherWaf: still « ≥ 1 domain on »
    expect(undeploy).toHaveBeenCalledTimes(1);
    expect(deploy).not.toHaveBeenCalled();
    expect(r).toEqual({ ok: true, domains: ['a.example.test', 'b.example.test'], reconcile: { wanted: false, action: 'undeployed' }, master: { id: 'm1', recreateRequired: true } });
  });
  it('the Master\'s drift unreadable → recreateRequired null (unknown, never « no »); none reported → false', async () => {
    drift.fails = true;
    expect((await removeDispatcherWaf('d1') as Row).master).toEqual({ id: 'm1', recreateRequired: null });
    drift.fails = false; drift.value = { recreateRequired: false, reasons: [] };
    db.instance = { id: 'd1', role: 'DISPATCHER', parentId: 'm1', wafEnabled: false, wafContainerName: null };
    expect(await removeDispatcherWaf('d1')).toMatchObject({ ok: true, domains: [], reconcile: { action: 'none' }, master: { recreateRequired: false } });
  });
  it('lot A — a suspended WAF that is removed is no longer « suspended » (a later WAF starts on its domains\' modes)', async () => {
    db.instance!.wafSuspended = true;
    await removeDispatcherWaf('d1');
    expect(db.instanceUpdates).toEqual([{ wafSuspended: false }, { wafEnabled: false }]);
  });
  it('not a Dispatcher / missing → refused, nothing written', async () => {
    db.instance = { id: 'm1', role: 'MASTER', parentId: null };
    expect(await removeDispatcherWaf('m1')).toMatchObject({ ok: false, status: 400, body: { code: 'WAF_NOT_DISPATCHER' } });
    db.instance = null;
    expect(await removeDispatcherWaf('x')).toMatchObject({ ok: false, status: 404 });
    expect([db.updateMany, db.instanceUpdates]).toEqual([[], []]);
  });
});

describe('POST /instances/:id/waf/remove', () => {
  it('admin → 200 with the domains turned off, the reconcile and the Master\'s recreate state; audited', async () => {
    const r = await request(app).post('/instances/d1/waf/remove').expect(200);
    expect(r.body).toEqual({ ok: true, domains: ['a.example.test', 'b.example.test'], reconcile: { wanted: false, action: 'undeployed' }, master: { id: 'm1', recreateRequired: true } });
    expect(db.audits).toHaveLength(1);
  });
  it('a removal that did not complete (Master routing not applied → container kept) → 502 WAF_NOT_REMOVED, the domains said', async () => {
    ops.undeployFails = true;
    const r = await request(app).post('/instances/d1/waf/remove').expect(502);
    expect(r.body).toMatchObject({ code: 'WAF_NOT_REMOVED', error: 'Master routing not applied', domains: ['a.example.test', 'b.example.test'] });
  });
  it('any other role → 403 ADMIN_ONLY; nothing turned off, nothing removed', async () => {
    for (const r of ['OPERATOR', 'VIEWER', 'CLIENT']) {
      role = r;
      expect((await request(app).post('/instances/d1/waf/remove').expect(403)).body.code).toBe('ADMIN_ONLY');
    }
    expect([db.updateMany, undeploy.mock.calls.length]).toEqual([[], 0]);
  });
  it('BOLA — a Dispatcher outside the account\'s scope → 404 before anything (even for an admin role)', async () => {
    db.inScope = false;
    await request(app).post('/instances/d1/waf/remove').expect(404);
    expect([db.updateMany, undeploy.mock.calls.length, db.audits]).toEqual([[], 0, []]);
  });
});
