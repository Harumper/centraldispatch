// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Delegation hardening (recon 24/10) — the perimeter guard compared host TEXT only: a name resolving to another perimeter's
 * VPN machine (`10.88.0.5.nip.io`), another case (`NAS.lan`), an EDITED backend host or a TCP route's `host:port`
 * serviceUrl (read as an empty host) went through, and nothing kept a delegate off the CentralDispatch host. For a
 * delegated account the host is now a canonical IPv4 literal, never reserved, never another perimeter's VPN address,
 * never an address of the CD host or its container networks. An administrator is unchanged.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

type Row = Record<string, any>;
const st = { scoped: true, dockerFails: false, findFirst: [] as Row[] };
// backends: host → { id, inScope }; mesh nodes: meshIp → backend id
const BACKENDS: Record<string, { id: string; inScope: boolean }> = { '10.88.0.9': { id: 'b-other-vpn', inScope: false }, '10.88.0.6': { id: 'b-own-vpn', inScope: true }, '192.168.1.60': { id: 'b-other-lan', inScope: false } };
const MESH: Record<string, string> = { '10.88.0.9': 'b-other-vpn', '10.88.0.6': 'b-own-vpn' };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  backend: { findUnique: async () => null, findFirst: async (a: Row) => { st.findFirst.push(a.where); const h = String(a.where.host.equals).toLowerCase(); const b = BACKENDS[h]; return b ? { id: b.id } : null; } },
  vpnSettings: { findUnique: async () => ({ cidr: '10.88.0.0/16' }) },
  meshNode: { findUnique: async (a: Row) => (MESH[a.where.meshIp] ? { revokedAt: null, backend: { id: MESH[a.where.meshIp] } } : null) },
  appSettings: { findUnique: async () => ({ localDnsTargetIp: '192.168.1.10' }) },
  traefikInstance: { count: async () => 1 },
  route: { findMany: async () => [], findUnique: async () => null }, // lot G: no route URL targets these hosts (own suite: delegation-bola-flag-gaps)
  serviceBackend: { findMany: async () => [] }, // lot G2: no junction names them
} }));
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({ docker: { listNetworks: async () => {
  if (st.dockerFails) throw new Error('socket unreachable');
  return [{ IPAM: { Config: [{ Subnet: '172.20.0.0/16', Gateway: '172.20.0.1' }] } }, { IPAM: { Config: [{ Subnet: '172.17.0.0/16', Gateway: '172.17.0.1' }] } }];
} } }));
jest.unstable_mockModule('../src/utils/scope.js', () => ({
  scopeFor: async () => (st.scoped ? { instanceIds: ['mine'] } : null),
  isInScope: async (_s: unknown, type: string, id: string) => (type === 'backend' ? Object.values(BACKENDS).find((b) => b.id === id)?.inScope ?? false : id !== 'out'),
  scopeWhere: { observableInstance: () => ({}) }, withScope: (w: object) => w,
}));

const guards = await import('../src/middleware/scopeBodyGuards.js');
const { scopedBackend } = await import('../src/middleware/scopeGuards.js');
const { CreateBackendSchema } = await import('../src/schemas/backend.js');
/** Runs a middleware: the HTTP status it answers (200 = it let the request through), and the code. */
const run = (mw: (req: never, res: never, next: () => void) => unknown, body: Row, params: Row = { id: 'x' }) => new Promise<{ status: number; code?: string }>((resolve) => {
  const res = { status: (status: number) => ({ json: (b: Row) => resolve({ status, code: b.code }) }) };
  void mw({ body, params } as never, res as never, () => resolve({ status: 200 }));
});
const create = (host: string) => run(guards.scopedBackendCreate as never, { host });

beforeEach(() => { st.scoped = true; st.dockerFails = false; st.findFirst = []; });

describe('a delegated account — every bypass of the recon is refused', () => {
  it.each([
    ['10.88.0.5.nip.io', 400, 'BACKEND_HOST_IP_REQUIRED'], // a name resolving into the VPN overlay
    ['NAS.lan', 400, 'BACKEND_HOST_IP_REQUIRED'], // another case of a name
    ['10.088.0.5', 400, 'BACKEND_HOST_NOT_CANONICAL'],
    ['fd00::1', 400, 'BACKEND_HOST_IPV4_ONLY'],
    ['10.88.0.9', 403, 'BACKEND_HOST_OUT_OF_PERIMETER'], // another perimeter's VPN machine
    ['10.88.0.77', 403, 'BACKEND_HOST_OUT_OF_PERIMETER'], // an overlay address that is no machine of mine
    ['172.20.0.1', 403, 'BACKEND_HOST_INTERNAL'], // a Docker gateway = the CD host
    ['172.17.0.5', 403, 'BACKEND_HOST_INTERNAL'], // a container network
    ['192.168.1.10', 403, 'BACKEND_HOST_INTERNAL'], // the host's LAN address (split-DNS target)
    ['127.0.0.1', 403, 'BACKEND_HOST_RESERVED'], ['169.254.169.254', 403, 'BACKEND_HOST_RESERVED'], ['0.0.0.0', 403, 'BACKEND_HOST_RESERVED'],
    ['224.0.0.1', 403, 'BACKEND_HOST_RESERVED'], ['255.255.255.255', 403, 'BACKEND_HOST_RESERVED'],
    ['192.168.1.60', 409, 'BACKEND_HOST_UNAVAILABLE'], // the existing dedup: a host of another perimeter
  ])('%s → %i %s', async (host, status, code) => {
    expect(await create(host)).toEqual({ status, code });
  });
  it('allowed: a VPN machine of its OWN perimeter; another LAN / public IPv4 (decision pending: no IP ownership in the model)', async () => {
    expect(await create('10.88.0.6')).toEqual({ status: 200 });
    expect(await create('192.168.1.50')).toEqual({ status: 200 });
  });
  it('Docker unreadable → refused (503), never guessed', async () => {
    st.dockerFails = true;
    expect(await create('192.168.1.50')).toEqual({ status: 503, code: 'BACKEND_HOST_UNVERIFIABLE' });
  });
  it('the same rules on every write: an EDITED backend host, a service backend list, a TCP route serviceUrl (host:port) on create and on edit', async () => {
    expect(await run(guards.scopedBackendUpdate as never, { host: '10.88.0.5.nip.io' })).toEqual({ status: 400, code: 'BACKEND_HOST_IP_REQUIRED' });
    expect(await run(guards.scopedBackendUpdate as never, { name: 'renamed' })).toEqual({ status: 200 }); // no host: nothing to check
    expect(await run(guards.scopedServiceBackends as never, { backends: [{ host: '10.88.0.9', port: 22 }] })).toEqual({ status: 403, code: 'BACKEND_HOST_OUT_OF_PERIMETER' });
    expect(await run(guards.scopedRouteCreate as never, { domainId: 'd1', serviceUrl: '10.88.0.9:22' })).toEqual({ status: 403, code: 'BACKEND_HOST_OUT_OF_PERIMETER' }); // was an empty host → let through
    expect(await run(guards.scopedRouteUpdate as never, { serviceUrl: 'http://172.20.0.1:5432' })).toEqual({ status: 403, code: 'BACKEND_HOST_INTERNAL' });
    expect(await run(guards.scopedRouteBulk as never, { domainId: 'd1', routes: [{ serviceUrl: 'nas.lan:80' }] })).toEqual({ status: 400, code: 'BACKEND_HOST_IP_REQUIRED' });
  });
  it('BOLA — editing a backend outside the perimeter → 404 before the host is even looked at', async () => {
    expect(await run(scopedBackend as never, { host: '192.168.1.50' }, { id: 'out' })).toEqual({ status: 404, code: undefined });
  });
});

describe('an administrator is unchanged; the host is one spelling', () => {
  it('unscoped: names and any host pass the guards (nothing looked up)', async () => {
    st.scoped = false;
    for (const host of ['10.88.0.5.nip.io', 'NAS.lan', '172.20.0.1', '10.88.0.9']) expect(await create(host)).toEqual({ status: 200 });
    expect(await run(guards.scopedRouteCreate as never, { domainId: 'd1', serviceUrl: 'db.lan:5432' })).toEqual({ status: 200 });
  });
  it('the schema lower-cases the host before the guard and the storage; the dedup lookup is case-insensitive', async () => {
    expect(CreateBackendSchema.parse({ name: 'nas', host: 'NAS.Lan' }).host).toBe('nas.lan');
    expect(CreateBackendSchema.parse({ name: 'ip', host: '10.0.0.5' }).host).toBe('10.0.0.5');
    await create('192.168.1.50');
    expect(st.findFirst.at(-1)).toEqual({ host: { equals: '192.168.1.50', mode: 'insensitive' } });
  });
});
