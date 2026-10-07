// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation D4 — edge metrics isolated server-side: a client's Master→dispatcher and
 * Traefik→domain hops sum ONLY its own series of the Master's metrics (names derived from
 * the DB, exact match — no wildcard), never another dispatcher's traffic, even a look-alike
 * domain whose routers share the prefix; the Master is never named in the answer.
 */
import { describe, it, expect, jest } from '@jest/globals';

const instances: Record<string, { id: string; name: string; containerName: string; parentId: string | null; metricsPort?: number | null }> = {
  m: { id: 'm', name: 'master-secret-name', containerName: 'traefik-master', parentId: null, metricsPort: 8082 },
  a: { id: 'a', name: 'disp-a', containerName: 'traefik-disp-a', parentId: 'm' },
  b: { id: 'b', name: 'disp-b', containerName: 'traefik-disp-b', parentId: 'm' },
};
const domains = [
  { id: 'dA', traefikId: 'a', name: 'a.test', routes: [{ subdomain: 'app', name: 'app' }, { subdomain: '@', name: 'root' }] },
  { id: 'dB', traefikId: 'b', name: 'a.test.host.x', routes: [] }, // look-alike: its routers start with router-a-test-host-
];
jest.unstable_mockModule('../../src/config/database.js', () => ({ default: {
  traefikInstance: { findUnique: async ({ where }: { where: { id: string } }) => instances[where.id] ?? null },
  domain: { findFirst: async ({ where }: { where: { id: string; traefikId: string } }) => domains.find((d) => d.id === where.id && d.traefikId === where.traefikId) ?? null },
} }));
const { readEdgeMetrics, masterRoutersFor } = await import('../../src/ee/delegation/edgeMetrics.js');

const line = (kind: 'service' | 'router', name: string, n: number) => `traefik_${kind}_requests_total{code="200",method="GET",protocol="http",${kind}="${name}@file"} ${n}`;
const MASTER_TEXT = [
  line('service', 'service-dispatcher-traefik-disp-a', 10), line('service', 'service-dispatcher-traefik-disp-b', 1000),
  line('router', 'router-a-test-root', 3), line('router', 'router-a-test-host-app', 4),
  line('router', 'router-a-test-host-x-root', 500), // dB's root router — would match a `router-a-test-host-*` wildcard
  'traefik_entrypoint_requests_total{code="200",entrypoint="websecure",method="GET",protocol="http"} 99999',
].join('\n');
const reader = jest.fn(async () => ({ text: MASTER_TEXT }));

describe('edge metrics (client hops on the Master)', () => {
  it('exact router names derived from the DB: root, wildcard, one per concrete host', () => {
    expect(masterRoutersFor(domains[0])).toEqual(['router-a-test-root', 'router-a-test-wildcard', 'router-a-test-host-app']);
  });
  it('Master → dispatcher: only ITS dispatcher service (10), never B\'s (1000) nor the entry point aggregate', async () => {
    const r = await readEdgeMetrics('a', 'dispatcher', undefined, reader);
    expect(reader).toHaveBeenCalledWith('traefik-master');
    expect(r).toMatchObject({ available: true, instance: { id: 'a', name: 'disp-a' }, flow: { requestsTotal: 10, scope: 'service' } });
    expect(JSON.stringify(r)).not.toContain('master-secret-name');
  });
  it('Traefik → domain: its routers only (3 + 4) — the look-alike domain\'s router (500) is NOT summed', async () => {
    const r = await readEdgeMetrics('a', 'domain', 'dA', reader);
    expect(r).toMatchObject({ available: true, flow: { requestsTotal: 7, scope: 'router' } });
  });
  it('a domain that is not on this dispatcher → 404, nothing read', async () => {
    reader.mockClear();
    await expect(readEdgeMetrics('a', 'domain', 'dB', reader)).rejects.toMatchObject({ status: 404 });
    expect(reader).not.toHaveBeenCalled();
  });
  it('a standalone instance has no Master hop; Master metrics unavailable → reason without Master detail', async () => {
    expect(await readEdgeMetrics('m', 'dispatcher', undefined, reader)).toMatchObject({ available: false, reason: 'Not behind a Master' });
    const r = await readEdgeMetrics('a', 'dispatcher', undefined, async () => ({ text: null, reason: 'exec failed in traefik-master: boom' }));
    expect(r).toEqual(expect.objectContaining({ available: false, reason: 'Metrics unavailable right now' }));
  });
});
