// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation — scoped viewer / operator: every mounted route is CLASSIFIED by the capability it
 * needs (self / read / write / deploy / delete, ee/delegation/scopedAllowlist.ts) or explicitly
 * refused (fixtures/scopedDeniedRoutes.json). An unclassified route fails here AND stays closed
 * at run time (the gate only opens listed entries). Every mutation runs its perimeter guard
 * before the handler.
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'fs';

const { trackRouterMounts, listAllRoutes } = await import('./helpers/routeInventory.js');
await trackRouterMounts(); // before any router module is imported
const { SCOPED_ALLOWLIST, scopedAllowlistFor } = await import('../../src/ee/delegation/scopedAllowlist.js');
const { findClientEntry } = await import('../../src/ee/delegation/clientGate.js');
const guards = await import('../../src/middleware/scopeGuards.js');
const body = await import('../../src/middleware/scopeBodyGuards.js');
const agentGuards = await import('../../src/ee/agent/agentGuards.js'); // lot T6b: the agent routes' 1:1 guards
const denied: string[] = JSON.parse(readFileSync(new URL('./fixtures/scopedDeniedRoutes.json', import.meta.url), 'utf8')).denied;
const key = (e: { method: string; path: string }) => `${e.method} ${e.path}`;
const allowed = SCOPED_ALLOWLIST.map(key);
const unclassified = (routes: string[]) => routes.filter((r) => !allowed.includes(r) && !denied.includes(r));
const GUESSED_ID = '5f0c2b1e-8a4d-4c1b-9e7f-2a6d3c8b9e01';
const concrete = (path: string) => path.replace(/:[^/]+/g, GUESSED_ID);
const chains = new Map<string, unknown[]>();
const routes = await listAllRoutes((r, handlers) => chains.set(r, handlers));
const ID_GUARDS = [guards.operableInstance, guards.operableService, guards.scopedDomain, guards.scopedRoute, guards.scopedService, guards.scopedBackend,
  agentGuards.agentById, agentGuards.agentByBackend, agentGuards.agentByRoute];

describe('scoped route inventory', () => {
  it('every mounted route is classified exactly once (a capability or explicitly refused)', () => {
    expect(routes.length).toBeGreaterThan(240);
    expect(unclassified(routes)).toEqual([]);
    expect(allowed.filter((r) => denied.includes(r))).toEqual([]);
    expect(allowed.filter((r, i) => allowed.indexOf(r) !== i)).toEqual([]);
  });
  it('a NEW, unclassified route is caught — and the gate keeps it closed for every role', () => {
    expect(unclassified([...routes, 'DELETE /api/brand-new/:id'])).toEqual(['DELETE /api/brand-new/:id']);
    for (const role of ['VIEWER', 'OPERATOR']) expect(findClientEntry('DELETE', `/api/brand-new/${GUESSED_ID}`, scopedAllowlistFor(role))).toBeUndefined();
  });
  it('no stale entry: every listed and every refused route still exists', () => {
    expect(allowed.filter((r) => !routes.includes(r))).toEqual([]);
    expect(denied.filter((r) => !routes.includes(r))).toEqual([]);
  });
  it('the REAL gate matcher agrees with the classification, per role, for every route', () => {
    const viewer = scopedAllowlistFor('VIEWER').map(key);
    const wrong = routes.filter((r) => {
      const [method, path] = r.split(' ');
      return (findClientEntry(method, concrete(path), scopedAllowlistFor('OPERATOR')) !== undefined) !== allowed.includes(r)
        || (findClientEntry(method, concrete(path), scopedAllowlistFor('VIEWER')) !== undefined) !== viewer.includes(r);
    });
    expect(wrong).toEqual([]);
  });
  it('a VIEWER gets self + read only: no write, deploy or delete; any other role gets nothing', () => {
    expect([...new Set(scopedAllowlistFor('VIEWER').map((e) => e.cap))].sort()).toEqual(['read', 'self']);
    expect(scopedAllowlistFor('VIEWER').filter((e) => e.method !== 'GET' && e.cap !== 'self').map(key)).toEqual(['POST /api/backends/:id/check']);
    for (const role of ['ADMIN', 'CLIENT', null, 'operator']) expect(scopedAllowlistFor(role)).toEqual([]);
  });
  it('deletes: domain / route / service / backend only, each vouching its *:delete; never an instance', () => {
    const deletes = SCOPED_ALLOWLIST.filter((e) => e.cap === 'delete').map((e) => `${key(e)} ${e.perm}`).sort();
    expect(deletes).toEqual([
      'DELETE /api/backends/:id backends:delete', 'DELETE /api/domains/:id domains:delete', 'DELETE /api/routes/:id routes:delete',
      'DELETE /api/services/:id services:delete', 'DELETE /api/services/:id/backends/:junctionId services:delete',
    ]);
    expect(SCOPED_ALLOWLIST.filter((e) => e.perm && e.cap !== 'delete')).toEqual([]);
    expect(denied).toEqual(expect.arrayContaining(['DELETE /api/traefik/instances/:id', 'PUT /api/traefik/instances/:id', 'POST /api/traefik/instances',
      'PATCH /api/traefik/instances/:id/parent', 'POST /api/traefik/instances/:id/entrypoints', 'PUT /api/delegation/users/:userId/grants', 'PUT /api/users/:id']));
  });
  it('every mutation on an :id runs its perimeter guard FIRST — before requirePermission and the handler', () => {
    const idMutations = SCOPED_ALLOWLIST.filter((e) => e.method !== 'GET' && e.cap !== 'self' && e.path.includes(':'));
    expect(idMutations.length).toBeGreaterThan(30);
    expect(idMutations.map(key).filter((r) => !ID_GUARDS.includes(chains.get(r)?.[0]) || (chains.get(r)?.length ?? 0) < 2)).toEqual([]);
  });
  it('creations, and edits that re-point a reference, run their body guard before the handler', () => {
    const expected: Record<string, unknown> = {
      'POST /api/domains': body.scopedDomainCreate, 'PUT /api/domains/:id': body.scopedDomainUpdate, 'PATCH /api/domains/:id/assign': body.scopedDomainAssign,
      'POST /api/routes': body.scopedRouteCreate, 'POST /api/routes/bulk': body.scopedRouteBulk, 'PUT /api/routes/:id': body.scopedRouteUpdate,
      'POST /api/services': body.scopedServiceBackends, 'PUT /api/services/:id': body.scopedServiceBackends,
      'POST /api/services/:id/backends': body.scopedBackendAttach, 'POST /api/backends': body.scopedBackendCreate,
    };
    const creations = SCOPED_ALLOWLIST.filter((e) => e.method !== 'GET' && e.cap !== 'self' && !e.path.includes(':')).map(key).sort();
    expect(creations).toEqual(Object.keys(expected).filter((r) => !r.includes(':')).sort());
    for (const [route, g] of Object.entries(expected)) {
      const chain = chains.get(route) ?? [];
      expect([route, chain.indexOf(g) >= 0, chain.indexOf(g) < chain.length - 1]).toEqual([route, true, true]);
    }
  });
});
