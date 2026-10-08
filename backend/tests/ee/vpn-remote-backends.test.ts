// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * VPN F1 — the remote backend lifecycle (machine folded in, internal 1-1 MeshNode):
 * enrollment creates MeshNode + Backend together (pending), no cert until the machine enrolls
 * (throwaway identity, tested in vpn-throwaway-abuse); state fed by the VPN presence detection (never checkHost), emergency cut keeps the
 * backend, deletion revokes THEN removes both, refused while services use it.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

type Node = { id: string; name: string; meshIp: string; status: 'PENDING' | 'ACTIVE' | 'REVOKED'; certFingerprint: string | null; certExpiresAt: Date | null; lastSeenAt: Date | null; revokedAt: Date | null };
type Back = { id: string; name: string; host: string; meshNodeId: string | null; reachable: boolean; lastError: string | null; lastCheckedAt?: Date; description: string | null; tags: string[] };
let nodes: Node[] = []; let backends: Back[] = []; let vpn: Record<string, unknown> = {};
let junctions: Array<{ backendId: string; port: number; service: { id: string; name: string; archivedAt?: Date | null } }> = [];
const order: string[] = [];
const db = {
  vpnPendingEnrollment: { findFirst: async () => null },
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

const enroll = (name: string, extra: object = {}) => remote.enroll({ name, ...extra });
/** What phase 2 leaves on the machine once it is enrolled: its cert fingerprint. */
const issued = (name: string) => { const n = nodes.find((x) => x.name === name)!; n.certFingerprint = `fp(CERT ${name} ${n.meshIp}/16)`; };

beforeEach(() => {
  nodes = []; backends = []; junctions = []; order.length = 0; reload.mockClear();
  vpn = { id: 'vpn', cidr: '10.88.0.0/16', publicHost: 'vpn.example.test', caCert: 'CA', caKeyEnc: 'enc:CAKEY', nodeAddress: '10.88.0.1/16', blocklist: [] };
});

describe('enroll', () => {
  it('creates the internal machine AND the backend together (pending), no cert yet, nothing else', async () => {
    const r = await enroll('nas-site-b', { description: 'NAS' });
    expect(Object.keys(r)).toEqual(['backend']);
    expect(r.backend).toMatchObject({ name: 'nas-site-b', host: '10.88.0.2', meshNodeId: nodes[0].id, reachable: false, lastError: 'VPN: waiting for the machine to join', description: 'NAS' });
    expect(nodes[0]).toMatchObject({ name: 'nas-site-b', meshIp: '10.88.0.2', status: 'PENDING' });
    expect(nodes[0].certFingerprint).toBeUndefined();
    expect((await remote.state(r.backend.id)).throwaway).toBeNull();
    expect((await remote.state(r.backend.id)).uninstallCommands).toContain('sudo systemctl disable --now nebula');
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
    const { backend } = await enroll('nas');
    issued('nas');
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
    const { backend } = await enroll('nas');
    issued('nas');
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
