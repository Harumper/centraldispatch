// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T6-renfort — no route under /api/agent can exist without the 1:1 guard: every MOUNTED agent route (Express router
 * introspection, the delegation inventory's helper) starts with a head guard (agentGuards.AGENT_HEAD_GUARDS), or is
 * classified in agentGuards.UNGUARDED_AGENT_ROUTES with why. A new route that is neither fails here, NAMED. And the guarded
 * routes are exactly the scoped gate's `agent` capability (one source with the delegation inventory, no second list).
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'fs';

const { trackRouterMounts, listAllRoutes } = await import('./helpers/routeInventory.js');
await trackRouterMounts(); // before any router module is imported
const { AGENT_HEAD_GUARDS, UNGUARDED_AGENT_ROUTES } = await import('../../src/ee/agent/agentGuards.js');
const { SCOPED_ALLOWLIST } = await import('../../src/ee/delegation/scopedAllowlist.js');
const chains = new Map<string, unknown[]>();
const routes = (await listAllRoutes((r, handlers) => chains.set(r, handlers))).filter((r) => r.split(' ')[1].startsWith('/api/agent/'));
const denied = (f: string): string[] => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8')).denied;

/** The agent routes neither guarded at their head nor classified — the invariant's violations. */
const violations = (rs: string[], chainOf: (r: string) => unknown[] | undefined) =>
  rs.filter((r) => !AGENT_HEAD_GUARDS.includes(chainOf(r)?.[0] as never) && !(r in UNGUARDED_AGENT_ROUTES));
const guarded = (r: string) => AGENT_HEAD_GUARDS.includes(chains.get(r)?.[0] as never);

describe('lot T6-renfort — every agent route is guarded or classified', () => {
  it('every mounted /api/agent route starts with a head guard, or is classified (the 14 of T6b + the classified read)', () => {
    expect(violations(routes, (r) => chains.get(r))).toEqual([]); // first: a violation fails NAMING the route
    expect(routes.length).toBe(15);
    expect(routes.filter(guarded)).toHaveLength(14);
  });

  it('a NEW agent route without a guard is caught, named; the same route behind a head guard passes', () => {
    const fake = 'POST /api/agent/agents/:id/brand-new';
    const fakeChains = (head: unknown) => (r: string) => (r === fake ? [head, () => {}] : chains.get(r));
    expect(violations([...routes, fake], fakeChains(() => {}))).toEqual([fake]);
    expect(violations([...routes, fake], fakeChains(AGENT_HEAD_GUARDS[2]))).toEqual([]);
  });

  it('the classification is honest: every classified route is mounted and NOT guarded, and refused to scoped and client accounts', () => {
    const classified = Object.keys(UNGUARDED_AGENT_ROUTES);
    expect(classified.filter((r) => !routes.includes(r))).toEqual([]); // no stale entry
    expect(classified.filter(guarded)).toEqual([]); // guarded → not an exemption
    expect(classified.filter((r) => !denied('scopedDeniedRoutes.json').includes(r) || !denied('clientDeniedRoutes.json').includes(r))).toEqual([]);
  });

  it('one source with the delegation inventory: the guarded agent routes are exactly the scoped gate\'s `agent` capability', () => {
    const cap = SCOPED_ALLOWLIST.filter((e) => e.cap === 'agent').map((e) => `${e.method} ${e.path}`).sort();
    expect(routes.filter(guarded).sort()).toEqual(cap);
    expect(SCOPED_ALLOWLIST.filter((e) => e.path.startsWith('/api/agent/') && e.cap !== 'agent')).toEqual([]);
  });
});
