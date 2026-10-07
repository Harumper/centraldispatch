// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * VPN F1 + JIT — the remote backend lifecycle (machine folded in, internal 1-1 MeshNode):
 * enrollment creates MeshNode + Backend together (pending) and opens a single-use 10-min
 * window; the cert/key are signed only when the machine fetches them (never stored);
 * state fed by the VPN presence detection (never checkHost), emergency cut keeps the
 * backend, deletion revokes THEN removes both, refused while services use it.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import yaml from 'js-yaml';

type Node = { id: string; name: string; meshIp: string; status: 'PENDING' | 'ACTIVE' | 'REVOKED'; certFingerprint: string | null; certExpiresAt: Date | null; lastSeenAt: Date | null; revokedAt: Date | null };
type Back = { id: string; name: string; host: string; meshNodeId: string | null; reachable: boolean; lastError: string | null; lastCheckedAt?: Date; description: string | null; tags: string[] };
let nodes: Node[] = []; let backends: Back[] = []; let vpn: Record<string, unknown> = {};
let junctions: Array<{ backendId: string; port: number; service: { id: string; name: string; archivedAt?: Date | null } }> = [];
const order: string[] = [];
type Sess = { id: string; meshNodeId: string; tokenHash: string; baseUrl: string; status: 'PENDING' | 'USED'; expiresAt: Date; usedAt: Date | null; createdAt: Date };
let sessions: Sess[] = [];
const db = {
  vpnPendingEnrollment: { findFirst: async () => null },
  vpnEnrollmentSession: {
    deleteMany: async ({ where }: { where: { meshNodeId: string } }) => { sessions = sessions.filter((x) => x.meshNodeId !== where.meshNodeId); },
    create: async ({ data }: { data: Partial<Sess> }) => { const x = { id: `s${sessions.length + 1}-${Date.now()}`, status: 'PENDING', usedAt: null, createdAt: new Date(), ...data } as Sess; sessions.push(x); return x; },
    findUnique: async ({ where }: { where: { tokenHash: string } }) => { const x = sessions.find((y) => y.tokenHash === where.tokenHash); return x ? { ...x, meshNode: nodes.find((n) => n.id === x.meshNodeId)! } : null; },
    findFirst: async ({ where }: { where: { meshNodeId: string } }) => sessions.filter((x) => x.meshNodeId === where.meshNodeId).at(-1) ?? null,
    updateMany: async ({ where, data }: { where: { id: string; status: string; expiresAt: { gt: Date } }; data: Partial<Sess> }) => {
      const x = sessions.find((y) => y.id === where.id && y.status === where.status && y.expiresAt > where.expiresAt.gt);
      if (x) Object.assign(x, data);
      return { count: x ? 1 : 0 };
    },
  },
  vpnSettings: { findUnique: async () => vpn, update: async ({ data }: { data: object }) => { vpn = { ...vpn, ...data }; order.push('blocklist'); return vpn; } },
  meshNode: {
    findUnique: async ({ where }: { where: { id?: string; name?: string } }) => nodes.find((n) => (where.id ? n.id === where.id : n.name === where.name)) ?? null,
    findMany: async ({ where }: { where?: { status?: { in: string[] } } } = {}) => nodes.filter((n) => !where?.status || where.status.in.includes(n.status)),
    create: async ({ data }: { data: Partial<Node> }) => { const n = { id: `n${nodes.length + 1}`, status: 'PENDING', lastSeenAt: null, revokedAt: null, ...data } as Node; nodes.push(n); return n; },
    update: async ({ where, data }: { where: { id: string }; data: Partial<Node> }) => Object.assign(nodes.find((n) => n.id === where.id)!, data),
    delete: async ({ where }: { where: { id: string } }) => { order.push('delete-node'); nodes = nodes.filter((n) => n.id !== where.id); },
  },
  backend: {
    findUnique: async ({ where, include }: { where: { id?: string; name?: string }; include?: { meshNode?: boolean } }) => {
      const b = backends.find((x) => (where.id ? x.id === where.id : x.name === where.name));
      return b ? { ...b, ...(include?.meshNode ? { meshNode: nodes.find((n) => n.id === b.meshNodeId) ?? null } : {}) } : null;
    },
    create: async ({ data }: { data: Partial<Back> }) => { const b = { id: `b${backends.length + 1}`, ...data } as Back; backends.push(b); return b; },
    updateMany: async ({ where, data }: { where: { meshNodeId: string }; data: Partial<Back> }) => { backends.filter((b) => b.meshNodeId === where.meshNodeId).forEach((b) => Object.assign(b, data)); return { count: 1 }; },
    delete: async ({ where }: { where: { id: string } }) => { order.push('delete-backend'); backends = backends.filter((b) => b.id !== where.id); },
  },
  serviceBackend: { findMany: async ({ where }: { where: { backendId: string } }) => junctions.filter((j) => j.backendId === where.backendId) },
  $transaction: async (arg: unknown) => (typeof arg === 'function' ? (arg as (tx: typeof db) => unknown)(db) : Promise.all(arg as Array<Promise<unknown>>)),
};
jest.unstable_mockModule('../../src/config/database.js', () => ({ default: db }));
jest.unstable_mockModule('../../src/utils/encryption.js', () => ({ encrypt: (v: string) => `enc:${v}`, decrypt: (v: string) => v.replace(/^enc:/, '') }));
jest.unstable_mockModule('../../src/ee/vpn/nebulaCert.js', () => ({
  signCert: async (i: { name: string; address: string }) => ({ certPem: `CERT ${i.name} ${i.address}`, keyPem: `PRIVATE-KEY-OF-${i.name}` }),
  certInfo: async (pem: string) => ({ fingerprint: `fp(${pem})`, notAfter: new Date('2027-10-09T00:00:00Z') }),
  signPublicKey: async () => 'unused', isNebulaPublicKey: () => false,
}));
const reload = jest.fn(async () => { order.push('sighup'); return {}; });
jest.unstable_mockModule('../../src/ee/vpn/vpnService.js', () => ({ default: { reload } }));

const { default: remote, RemoteBackendError } = await import('../../src/ee/vpn/remoteBackendService.js');
const { default: machines } = await import('../../src/ee/vpn/machineService.js');
const { default: windows } = await import('../../src/ee/vpn/enrollSession.js');

const BASE = 'https://cd.example.test';
const enroll = (name: string, extra: object = {}) => remote.enroll({ name, ...extra }, BASE);
const tokenOf = (command: string) => command.match(/token=([A-Za-z0-9_-]+)/)![1];
/** What the machine does at the end of the script: fetch the bundle once. */
async function fetchCert(command: string) {
  const session = await windows.consume(tokenOf(command));
  return session ? machines.issueBundle(session.meshNode) : null;
}

beforeEach(() => {
  nodes = []; backends = []; junctions = []; sessions = []; order.length = 0; reload.mockClear();
  vpn = { id: 'vpn', cidr: '10.88.0.0/16', publicHost: 'vpn.example.test', caCert: 'CA', caKeyEnc: 'enc:CAKEY', nodeAddress: '10.88.0.1/16', blocklist: [] };
});

describe('enroll (just-in-time)', () => {
  it("enrollment 'throwaway' (v2, the UI): the backend is created pending and NO public link is opened", async () => {
    const r = await remote.enroll({ name: 'v2-nas', enrollment: 'throwaway' }, BASE);
    expect(r.enrollment).toBeNull();
    expect(nodes[0]).toMatchObject({ name: 'v2-nas', status: 'PENDING' });
    expect(sessions).toEqual([]);
  });
  it('creates the internal machine AND the backend together (pending), no cert yet; a SHORT command; the token is stored hashed', async () => {
    const { backend, enrollment } = await enroll('nas-site-b', { description: 'NAS' });
    expect(backend).toMatchObject({ name: 'nas-site-b', host: '10.88.0.2', meshNodeId: nodes[0].id, reachable: false, lastError: 'VPN: waiting for the machine to join', description: 'NAS' });
    expect(nodes[0]).toMatchObject({ name: 'nas-site-b', meshIp: '10.88.0.2', status: 'PENDING' });
    expect(nodes[0].certFingerprint).toBeUndefined();
    expect(enrollment.command).toBe(`curl -fsSL "${BASE}/api/vpn/enroll?token=${tokenOf(enrollment.command)}" | sh`);
    expect(enrollment.script).toContain(`${BASE}/api/vpn/enroll/bundle?token=`);
    expect(enrollment.expiresAt.getTime() - Date.now()).toBeGreaterThan(9 * 60_000);
    expect(JSON.stringify(sessions)).not.toContain(tokenOf(enrollment.command));
    expect(JSON.stringify([nodes, backends, sessions, enrollment])).not.toContain('PRIVATE-KEY');
  });
  it('the machine fetches ONCE: cert+key signed at that moment (never stored), endpoint DERIVED (public host + VPN_PUBLIC_PORT)', async () => {
    const { enrollment } = await enroll('p1');
    const files = (await fetchCert(enrollment.command))!;
    expect(files.key).toBe('PRIVATE-KEY-OF-p1');
    expect((yaml.load(files.config) as { static_host_map: Record<string, string[]> }).static_host_map['10.88.0.1'][0]).toBe('vpn.example.test:4242');
    expect(nodes[0].certFingerprint).toBe('fp(CERT p1 10.88.0.2/16)');
    expect(await fetchCert(enrollment.command)).toBeNull(); // single use
    expect(await windows.live(tokenOf(enrollment.command))).toBeNull();
    expect(JSON.stringify([nodes, sessions])).not.toContain('PRIVATE-KEY');
    process.env.VPN_LISTEN_PORT = '4245'; process.env.VPN_PUBLIC_PORT = '443';
    const p2 = (await fetchCert((await enroll('p2')).enrollment.command))!;
    expect((yaml.load(p2.config) as { static_host_map: Record<string, string[]> }).static_host_map['10.88.0.1'][0]).toBe('vpn.example.test:443');
    delete process.env.VPN_LISTEN_PORT; delete process.env.VPN_PUBLIC_PORT;
  });
  it('dead links: unknown/guessed, malformed, expired (after 10 min) → no window', async () => {
    const { enrollment } = await enroll('nas');
    expect(await windows.live('B'.repeat(43))).toBeNull();
    expect(await windows.live('short')).toBeNull();
    expect(await windows.live(undefined)).toBeNull();
    expect(await windows.live(tokenOf(enrollment.command), new Date(Date.now() + 11 * 60_000))).toBeNull();
    expect(await windows.consume(tokenOf(enrollment.command), new Date(Date.now() + 11 * 60_000))).toBeNull();
    expect((await remote.state(backends[0].id)).enrollment).toMatchObject({ status: 'PENDING' });
  });
  it('relaunch: a NEW window, the old link dies; a cert fetched by an earlier window is blocklisted when the new one is fetched', async () => {
    const { backend, enrollment: first } = await enroll('nas');
    await fetchCert(first.command); // fetched, but say the install failed: still PENDING
    const second = await remote.relaunch(backend.id, BASE);
    expect(tokenOf(second.command)).not.toBe(tokenOf(first.command));
    expect(await windows.live(tokenOf(first.command))).toBeNull();
    await fetchCert(second.command);
    expect(vpn.blocklist).toEqual(['fp(CERT nas 10.88.0.2/16)']);
    expect(reload).toHaveBeenCalledTimes(1);
    expect((await remote.state(backend.id)).enrollment).toMatchObject({ status: 'USED' });
  });
  it('relaunch is for a machine that has not joined; a revoked machine\'s link is dead', async () => {
    const { backend, enrollment } = await enroll('nas');
    await remote.cut(backend.id);
    expect(await windows.live(tokenOf(enrollment.command))).toBeNull();
    await expect(remote.relaunch(backend.id, BASE)).rejects.toMatchObject({ code: 'NOT_PENDING' });
  });
  it('refuses a taken name (backend or machine) and a VPN not ready', async () => {
    await enroll('a');
    await expect(enroll('a')).rejects.toMatchObject({ code: 'NAME_TAKEN' });
    vpn.publicHost = null;
    await expect(enroll('b')).rejects.toMatchObject({ code: 'NO_ENDPOINT' });
  });
});

describe('state fed by the VPN presence detection (not checkHost)', () => {
  it('machine not seen → backend reachable=false; seen → ACTIVE and reachable=true; later lost → unreachable', async () => {
    const { backend } = await enroll('nas');
    await machines.sweep(async () => false);
    expect(backends[0]).toMatchObject({ reachable: false, lastError: 'VPN: waiting for the machine to join' });
    await machines.sweep(async () => true);
    expect(nodes[0].status).toBe('ACTIVE');
    expect(backends[0]).toMatchObject({ reachable: true, lastError: null });
    await machines.sweep(async () => false);
    expect(backends[0]).toMatchObject({ reachable: false, lastError: 'VPN: machine not reachable' });
    expect((await remote.state(backend.id)).state).toBe('ACTIVE');
  });
  it('check: probes now (the wizard polls it)', async () => {
    const { backend } = await enroll('nas');
    expect((await remote.check(backend.id, async () => true)).state).toBe('ACTIVE');
  });
  it('port test: joined + port answers on the VPN address; pending machine → port not probed', async () => {
    const { backend } = await enroll('nas');
    const probe = jest.fn(async () => ({ online: true, responseTime: 2 }));
    expect(await remote.test(backend.id, 8080, probe)).toMatchObject({ joined: false, reachable: false });
    expect(probe).not.toHaveBeenCalled();
    nodes[0].status = 'ACTIVE';
    expect(await remote.test(backend.id, 8080, probe)).toMatchObject({ joined: true, port: { responds: true }, reachable: true });
    expect(probe).toHaveBeenCalledWith('10.88.0.2', 8080);
  });
});

describe('cut access / delete', () => {
  it('cut: cert blocklisted + SIGHUP, the backend STAYS (access cut, unreachable), even with services attached', async () => {
    const { backend, enrollment } = await enroll('nas');
    await fetchCert(enrollment.command);
    junctions = [{ backendId: backend.id, port: 8080, service: { id: 's1', name: 'files' } }];
    const s = await remote.cut(backend.id);
    expect(s.state).toBe('REVOKED');
    expect(vpn.blocklist).toEqual(['fp(CERT nas 10.88.0.2/16)']);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(backends).toHaveLength(1);
    expect(backends[0]).toMatchObject({ reachable: false, lastError: 'VPN: access cut' });
    await machines.sweep(async () => true); // a revoked machine is never revived by the sweep
    expect(backends[0].reachable).toBe(false);
  });
  it('delete: refused while services use it (with their names); otherwise revoke THEN delete backend + machine', async () => {
    const { backend, enrollment } = await enroll('nas');
    await fetchCert(enrollment.command);
    junctions = [{ backendId: backend.id, port: 8080, service: { id: 's1', name: 'files', archivedAt: null } }, { backendId: backend.id, port: 9000, service: { id: 's2', name: 'old', archivedAt: new Date() } }];
    await expect(remote.remove(backend.id)).rejects.toMatchObject({ code: 'HAS_SERVICES', services: [{ id: 's1', name: 'files (:8080)', archived: false }, { id: 's2', name: 'old (:9000)', archived: true }] });
    junctions = [];
    await remote.remove(backend.id);
    expect(order).toEqual(['blocklist', 'sighup', 'delete-backend', 'delete-node']);
    expect([backends, nodes]).toEqual([[], []]);
    expect(vpn.blocklist).toHaveLength(1); // the cert stays refused after the purge
  });
  it('a machine that never fetched its cert is deleted without a blocklist entry (nothing was ever issued)', async () => {
    const { backend } = await enroll('never');
    await remote.remove(backend.id);
    expect(vpn.blocklist).toEqual([]);
  });
  it('a LAN backend is not a remote one', async () => {
    backends.push({ id: 'lan', name: 'nas-lan', host: '10.0.20.5', meshNodeId: null, reachable: true, lastError: null, description: null, tags: [] });
    await expect(remote.cut('lan')).rejects.toBeInstanceOf(RemoteBackendError);
    await expect(remote.state('lan')).rejects.toMatchObject({ code: 'NOT_REMOTE' });
  });
});
