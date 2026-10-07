// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation D0/D1 — every route the app mounts must be CLASSIFIED for client accounts: either
 * in the gate's allow-list (CLIENT_ALLOWLIST) or explicitly refused (fixtures/clientDeniedRoutes.json).
 * A new or forgotten route makes this test fail, forcing a decision. And for EVERY route, the
 * real gate matcher must agree with its classification.
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'fs';

const { trackRouterMounts, listAllRoutes } = await import('./helpers/routeInventory.js');
await trackRouterMounts(); // before any router module is imported
const { CLIENT_ALLOWLIST, isClientAllowed } = await import('../../src/ee/delegation/clientGate.js');
const { observableInstance, operableInstance, operableService } = await import('../../src/middleware/scopeGuards.js');
const denied: string[] = JSON.parse(readFileSync(new URL('./fixtures/clientDeniedRoutes.json', import.meta.url), 'utf8')).denied;
const allowed = CLIENT_ALLOWLIST.map((e) => `${e.method} ${e.path}`);

/** Routes neither allowed nor denied — the decision the test forces. */
function unclassified(routes: string[]): string[] {
  return routes.filter((r) => !allowed.includes(r) && !denied.includes(r));
}
const GUESSED_ID = '5f0c2b1e-8a4d-4c1b-9e7f-2a6d3c8b9e01';
const concrete = (path: string) => path.replace(/:[^/]+/g, GUESSED_ID); // a guessed id for every :param

describe('delegation route inventory', () => {
  it('every mounted route is classified (allow-listed or explicitly refused)', async () => {
    const routes = await listAllRoutes();
    expect(routes.length).toBeGreaterThan(240);
    expect(unclassified(routes)).toEqual([]);
  });
  it('a NEW, unclassified route is caught', async () => {
    const routes = await listAllRoutes();
    expect(unclassified([...routes, 'GET /api/brand-new/:id'])).toEqual(['GET /api/brand-new/:id']);
  });
  it('no stale entry: every allow-listed and every refused route still exists; no route is in both', async () => {
    const routes = await listAllRoutes();
    expect(allowed.filter((r) => !routes.includes(r))).toEqual([]);
    expect(denied.filter((r) => !routes.includes(r))).toEqual([]);
    expect(allowed.filter((r) => denied.includes(r))).toEqual([]);
  });
  it('the REAL gate matcher agrees with the classification for every route (guessed ids included)', async () => {
    const routes = await listAllRoutes();
    const wrong = routes.filter((r) => {
      const [method, path] = r.split(' ');
      return isClientAllowed(method, concrete(path)) !== allowed.includes(r);
    });
    expect(wrong).toEqual([]);
  });
  it('a :param only matches a UUID: literal siblings of an opened /:id route stay closed', () => {
    for (const p of ['/api/domains/unassigned', '/api/domains/check-blocker', '/api/domains/check-delegation', '/api/domains/x', '/api/backends/..']) {
      expect(isClientAllowed('GET', p)).toBe(false);
    }
    expect(isClientAllowed('GET', `/api/domains/${GUESSED_ID}`)).toBe(true);
  });
  it('D0 personal endpoints + D1 reads + D2 observation (+ D4 edge metrics) + D3 operations, nothing else', () => {
    expect(allowed.sort()).toEqual([
      'GET /api/auth/check', 'GET /api/auth/me', 'GET /api/backends', 'GET /api/backends/:id',
      'GET /api/certificates/domain/:domainId/acme-logs', 'GET /api/certificates/domain/:domainId/live', 'GET /api/domains', 'GET /api/domains/:id', 'GET /api/health',
      'GET /api/routes', 'GET /api/routes/:id', 'GET /api/services', 'GET /api/services/:id', 'GET /api/services/archived',
      'GET /api/setup/status', 'GET /api/traefik/instances', 'GET /api/traefik/instances/:id',
      'GET /api/traefik/instances/:id/edge-metrics', 'GET /api/traefik/instances/:id/entrypoints', 'GET /api/traefik/instances/:id/logs', 'GET /api/traefik/instances/:id/logs/stream',
      'GET /api/traefik/instances/:id/metrics', 'GET /api/traefik/instances/:id/stats', 'GET /api/traefik/instances/:id/version',
      'GET /api/traefik/instances/:id/waf/exclusions', 'GET /api/traefik/instances/:id/waf/logs', 'GET /api/traefik/instances/:id/waf/status',
      'GET /api/users/me',
      'POST /api/auth/logout', 'POST /api/services/:id/health', 'POST /api/traefik/instances/:id/recreate', 'POST /api/traefik/instances/:id/restart',
      'POST /api/users/me/checklist-hidden', 'POST /api/users/me/onboarding-done', 'POST /api/users/me/password',
    ]);
    expect(CLIENT_ALLOWLIST.filter((e) => e.perm).map((e) => `${e.method} ${e.path} ${e.perm}`)).toEqual([
      'GET /api/backends backends:read', 'GET /api/backends/:id backends:read',
      'GET /api/traefik/instances/:id/stats traefik:read', 'GET /api/traefik/instances/:id/metrics traefik:read',
      'GET /api/traefik/instances/:id/edge-metrics traefik:read', 'POST /api/traefik/instances/:id/restart traefik:deploy', 'POST /api/traefik/instances/:id/recreate traefik:deploy',
      'POST /api/services/:id/health services:write',
    ]);
  });
  it('every opened per-instance observation route runs the observableInstance guard (own, non-Master instance)', async () => {
    const chains = new Map<string, unknown[]>();
    await listAllRoutes((r, handlers) => chains.set(r, handlers));
    const observation = allowed.filter((r) => /^GET \/api\/traefik\/instances\/:id\/.+/.test(r));
    expect(observation).toHaveLength(10);
    expect(observation.filter((r) => !chains.get(r)?.includes(observableInstance))).toEqual([]);
  });
  it('every opened OPERATION runs its guard FIRST — before requirePermission and before the acting handler', async () => {
    const chains = new Map<string, unknown[]>();
    await listAllRoutes((r, handlers) => chains.set(r, handlers));
    const expected: Record<string, unknown> = {
      'POST /api/traefik/instances/:id/restart': operableInstance,
      'POST /api/traefik/instances/:id/recreate': operableInstance,
      'POST /api/services/:id/health': operableService,
    };
    expect(allowed.filter((r) => !r.startsWith('GET ') && !r.includes('/me') && !r.startsWith('POST /api/auth/')).sort()).toEqual(Object.keys(expected).sort());
    for (const [route, g] of Object.entries(expected)) {
      const chain = chains.get(route) ?? [];
      expect([route, chain.indexOf(g), chain.length > 1]).toEqual([route, 0, true]);
    }
  });
});
