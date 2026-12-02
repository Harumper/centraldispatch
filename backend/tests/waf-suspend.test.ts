// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WAF lot A — suspend / reactivate a Dispatcher's WAF:
 *  - suspended, the generated rules put EVERY domain DetectionOnly (BLOCK ones included), said in the file;
 *    reactivated, each domain's own mode again;
 *  - applied by the normal reconcile as a HOT RELOAD: no deploy, no undeploy, no Master routing change (no 502);
 *  - `wafEnabled` is never written (its meaning unchanged) — and the drift / termination code never reads wafSuspended;
 *  - a refused reload puts the flag back; nothing to suspend → 409; admin only (403), in scope (404).
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { readFileSync } from 'fs';
import express from 'express';
import request from 'supertest';

type Row = Record<string, any>;
const db = { instance: null as Row | null, domains: [] as Row[], instanceUpdates: [] as Row[], inScope: true, audits: [] as Row[] };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  domain: { count: async () => db.domains.filter((d) => d.wafEnabled).length, findMany: async () => [], updateMany: async () => ({}) },
  traefikInstance: {
    findUnique: async () => db.instance && { ...db.instance, domains: db.domains },
    update: async (a: { data: Row }) => { db.instanceUpdates.push(a.data); Object.assign(db.instance!, a.data); return {}; },
    count: async () => (db.inScope ? 1 : 0),
  },
  auditLog: { create: async (a: Row) => { db.audits.push(a); return {}; } },
} }));
const deploy = jest.fn(async () => ({ success: true }));
const undeploy = jest.fn(async () => ({ success: true }));
const applyMasterRouting = jest.fn(async () => ({ applied: true }));
jest.unstable_mockModule('../src/services/waf/wafContainerOps.js', () => ({ deploy, undeploy, applyMasterRouting }));
const hot = { fail: null as null | string, served: [] as string[] };
class WafReloadError extends Error { constructor(readonly code: string, m: string) { super(m); } }
let renderRulesConfig: (d: Row) => string;
jest.unstable_mockModule('../src/services/waf/wafReload.js', () => ({
  hotReloadState: async () => 'ready',
  reloadWafRules: jest.fn(async () => { if (hot.fail) throw new WafReloadError(hot.fail, 'nginx: [emerg] Rules error'); hot.served.push(renderRulesConfig({ ...db.instance, domains: db.domains })); }),
  WafReloadError,
}));
let role = 'ADMIN';
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role, status: 'ACTIVE' }) }));
jest.unstable_mockModule('../src/utils/scope.js', () => ({ scopeFor: async () => (db.inScope ? null : { instanceIds: ['other'] }), scopeWhere: { observableInstance: () => ({}), service: () => ({}) }, withScope: (w: object) => w, isInScope: async () => db.inScope }));
jest.unstable_mockModule('../src/services/wafService.js', () => ({ default: {} }));
jest.unstable_mockModule('../src/services/waf/wafImage.js', () => ({ wafImageTarget: () => ({ ref: 'waf:test' }), ensureWafImage: async () => {} }));
jest.unstable_mockModule('../src/services/traefik/instanceVersion.js', () => ({ getTraefikVersion: async () => ({ version: 'v3' }) }));

({ renderRulesConfig } = await import('../src/services/waf/wafConfigGenerator.js'));
const { setWafSuspended } = await import('../src/services/waf/wafSuspend.js');
const router = (await import('../src/routes/traefik/waf.js')).default;
const app = express().use(express.json()).use((req, _res, next) => { (req as Row).session = { user: { id: 'u1' } }; next(); }).use(router);

const dom = (name: string, wafMode: string) => ({ name, wafEnabled: true, wafMode, wafLevel: 'MEDIUM', wafExclusions: [] });
const engines = (rules: string) => [...rules.matchAll(/ctl:ruleEngine=(\w+)/g)].map((m) => m[1]);

beforeEach(() => {
  db.instance = { id: 'd1', name: 'beta', containerName: 'traefik-beta', role: 'DISPATCHER', parentId: 'm1', wafEnabled: true, wafSuspended: false, wafContainerName: 'waf-beta', wafMode: 'BLOCK', wafLevel: 'MEDIUM' };
  db.domains = [dom('shop.example.test', 'BLOCK'), dom('blog.example.test', 'DETECT')];
  db.instanceUpdates = []; db.audits = []; db.inScope = true; hot.fail = null; hot.served = []; role = 'ADMIN';
  deploy.mockClear(); undeploy.mockClear(); applyMasterRouting.mockClear();
});

describe('the generated rules', () => {
  it('suspended → every domain DetectionOnly (the BLOCK one too), said in the file; not suspended → each domain\'s mode', () => {
    const suspended = renderRulesConfig({ ...db.instance, wafSuspended: true, domains: db.domains });
    expect(engines(suspended)).toEqual(['DetectionOnly', 'DetectionOnly']);
    expect(suspended).toContain('# SUSPENDED — every domain observes (DetectionOnly), whatever its own mode');
    expect(suspended).toContain('# shop.example.test — DetectionOnly (suspended; its mode: On)');
    const normal = renderRulesConfig({ ...db.instance, wafSuspended: false, domains: db.domains });
    expect(engines(normal).sort()).toEqual(['DetectionOnly', 'On']);
    expect(normal).not.toContain('SUSPENDED');
  });
});

describe('setWafSuspended — the normal reconcile, a hot reload, wafEnabled untouched', () => {
  it('suspend → flag on, the rules hot-reloaded DetectionOnly everywhere; no deploy / undeploy / routing change; wafEnabled never written', async () => {
    const r = await setWafSuspended('d1', true);
    expect(r).toEqual({ ok: true, suspended: true, reconcile: { wanted: true, action: 'reloaded', masterRoutingApplied: true, error: undefined } });
    expect(engines(hot.served[0])).toEqual(['DetectionOnly', 'DetectionOnly']);
    expect([deploy.mock.calls.length, undeploy.mock.calls.length, applyMasterRouting.mock.calls.length]).toEqual([0, 0, 0]);
    expect(db.instanceUpdates).toEqual([{ wafSuspended: true }]);
    expect(db.instanceUpdates.some((u) => 'wafEnabled' in u)).toBe(false);
  });
  it('reactivate → each domain\'s mode again (BLOCK blocks), hot-reloaded', async () => {
    db.instance!.wafSuspended = true;
    await setWafSuspended('d1', false);
    expect(engines(hot.served[0]).sort()).toEqual(['DetectionOnly', 'On']);
    expect(db.instanceUpdates).toEqual([{ wafSuspended: false }]);
  });
  it('a refused reload → the flag is put back (the previous rules still serve), the code said', async () => {
    hot.fail = 'WAF_CONFIG_INVALID';
    expect(await setWafSuspended('d1', true)).toMatchObject({ ok: false, status: 409, body: { code: 'WAF_CONFIG_INVALID' } });
    expect(db.instanceUpdates).toEqual([{ wafSuspended: true }, { wafSuspended: false }]);
    expect(db.instance!.wafSuspended).toBe(false);
  });
  it('nothing to suspend (no domain on) → 409 WAF_NOT_ACTIVE, nothing written; already in that state → no reload', async () => {
    db.instance!.wafEnabled = false;
    expect(await setWafSuspended('d1', true)).toMatchObject({ ok: false, status: 409, body: { code: 'WAF_NOT_ACTIVE' } });
    db.instance!.wafEnabled = true; db.instance!.wafSuspended = true;
    expect(await setWafSuspended('d1', true)).toEqual({ ok: true, suspended: true, reconcile: null });
    expect([db.instanceUpdates, hot.served]).toEqual([[], []]);
  });
});

describe('POST /instances/:id/waf/suspend | resume', () => {
  it('admin → 200, audited', async () => {
    expect((await request(app).post('/instances/d1/waf/suspend').expect(200)).body).toMatchObject({ ok: true, suspended: true });
    expect((await request(app).post('/instances/d1/waf/resume').expect(200)).body).toMatchObject({ ok: true, suspended: false });
    expect(db.audits).toHaveLength(2);
  });
  it('any other role → 403 ADMIN_ONLY; out of scope → 404 — nothing written', async () => {
    role = 'OPERATOR';
    expect((await request(app).post('/instances/d1/waf/suspend').expect(403)).body.code).toBe('ADMIN_ONLY');
    role = 'ADMIN'; db.inScope = false;
    await request(app).post('/instances/d1/waf/resume').expect(404);
    expect([db.instanceUpdates, db.audits]).toEqual([[], []]);
  });
});

describe('wafEnabled\'s readers are untouched — none of them reads the suspension', () => {
  it.each(['services/traefik/driftCompute.ts', 'services/traefik/acmeModes.ts', 'services/traefik/staticDrift.ts', 'services/traefik/dispatcherTls/validateTermination.ts', 'services/traefik/dispatcherTls/termination.ts'])('%s never mentions wafSuspended', (f) => {
    expect(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')).not.toContain('wafSuspended');
  });
});
