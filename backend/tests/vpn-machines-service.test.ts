/**
 * VPN L2 — machine service: enrollment allocates the next address, stores only the
 * fingerprint (the key is in the one-time command), pending → active when seen, revocation
 * appends to the persistent blocklist and reloads Nebula, purge only for revoked machines.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import yaml from 'js-yaml';

type Node = { id: string; name: string; meshIp: string; status: string; certFingerprint: string; certExpiresAt: Date; lastSeenAt: Date | null; revokedAt: Date | null };
let nodes: Node[] = [];
let vpn: Record<string, unknown> = {};
const backendsOf: Record<string, Array<{ id: string; name: string }>> = {};
const creates: Array<Record<string, unknown>> = [];
const pick = (n: Node | undefined) => n && { ...n };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  vpnSettings: {
    findUnique: async () => vpn,
    update: async ({ data }: { data: Record<string, unknown> }) => { vpn = { ...vpn, ...data }; return vpn; },
  },
  meshNode: {
    findUnique: async ({ where }: { where: { id?: string; name?: string } }) => pick(nodes.find((n) => (where.id ? n.id === where.id : n.name === where.name))),
    findMany: async ({ where }: { where?: { status?: { in: string[] } } } = {}) => nodes.filter((n) => !where?.status || where.status.in.includes(n.status)).map((n) => ({ ...n })),
    create: async ({ data }: { data: Record<string, unknown> }) => {
      creates.push(data);
      const n = { id: `id-${nodes.length + 1}`, status: 'PENDING', lastSeenAt: null, revokedAt: null, ...data } as Node; nodes.push(n); return { ...n };
    },
    update: async ({ where, data }: { where: { id: string }; data: Partial<Node> }) => { const n = nodes.find((x) => x.id === where.id)!; Object.assign(n, data); return { ...n }; },
    updateMany: async ({ where, data }: { where: { id: { in: string[] } }; data: Partial<Node> }) => { nodes.filter((n) => where.id.in.includes(n.id)).forEach((n) => Object.assign(n, data)); return { count: where.id.in.length }; },
    delete: async ({ where }: { where: { id: string } }) => { nodes = nodes.filter((n) => n.id !== where.id); },
  },
  backend: { findMany: async ({ where }: { where: { meshNodeId: string } }) => backendsOf[where.meshNodeId] ?? [] },
  $transaction: async (ops: Array<Promise<unknown>>) => Promise.all(ops),
} }));
jest.unstable_mockModule('../src/utils/encryption.js', () => ({ encrypt: (v: string) => `enc:${v}`, decrypt: (v: string) => v.replace(/^enc:/, '') }));
const signCert = jest.fn(async (i: { name: string; address: string }) => ({ certPem: `CERT ${i.name} ${i.address}`, keyPem: `PRIVATE-KEY-OF-${i.name}` }));
jest.unstable_mockModule('../src/modules/vpn/nebulaCert.js', () => ({
  signCert, certInfo: async (pem: string) => ({ fingerprint: `fp(${pem})`, notAfter: new Date('2027-10-07T00:00:00Z') }),
}));
const reload = jest.fn(async () => ({}));
jest.unstable_mockModule('../src/modules/vpn/vpnService.js', () => ({ default: { reload } }));

const { default: machines, MachineError } = await import('../src/modules/vpn/machineService.js');
const decode = (cmd: string) => Buffer.from(cmd.match(/^echo '([A-Za-z0-9+/=]+)'/)![1], 'base64').toString();

beforeEach(() => {
  nodes = []; creates.length = 0; signCert.mockClear(); reload.mockClear();
  vpn = { id: 'vpn', cidr: '10.88.0.0/16', publicEndpoint: 'vpn.example.test:4242', caCert: 'CA', caKeyEnc: 'enc:CAKEY', nodeAddress: '10.88.0.1/16', blocklist: [] };
});

describe('enroll', () => {
  it('allocates .2 then .3, signs with the offlan group (1 y), stores the fingerprint but NEVER the key', async () => {
    const a = await machines.enroll({ name: 'srv-a' });
    const b = await machines.enroll({ name: 'srv-b' });
    expect([a.machine.meshIp, b.machine.meshIp]).toEqual(['10.88.0.2', '10.88.0.3']);
    expect(signCert).toHaveBeenCalledWith(expect.objectContaining({ name: 'srv-a', address: '10.88.0.2/16', groups: ['offlan'], duration: '8760h' }));
    expect(creates[0]).toEqual({ name: 'srv-a', meshIp: '10.88.0.2', certFingerprint: 'fp(CERT srv-a 10.88.0.2/16)', certExpiresAt: new Date('2027-10-07T00:00:00Z') });
    expect(JSON.stringify(creates)).not.toContain('PRIVATE-KEY');
    expect(a.machine.status).toBe('PENDING');
  });
  it('the command (once) carries cert, key and a config pointing at the public endpoint', async () => {
    const { command } = await machines.enroll({ name: 'srv-a' });
    const script = decode(command);
    const files = [...script.matchAll(/echo '([A-Za-z0-9+/=]+)' \| base64 -d > \/etc\/nebula\/(\S+)/g)].map((m) => [m[2], Buffer.from(m[1], 'base64').toString()]);
    expect(Object.fromEntries(files)).toMatchObject({ 'ca.crt': 'CA', 'host.crt': 'CERT srv-a 10.88.0.2/16', 'host.key': 'PRIVATE-KEY-OF-srv-a' });
    expect((yaml.load(Object.fromEntries(files)['config.yml']) as { static_host_map: unknown }).static_host_map).toEqual({ '10.88.0.1': ['vpn.example.test:4242'] });
  });
  it('refuses: VPN not activated, no public endpoint, name taken', async () => {
    vpn.caCert = null;
    await expect(machines.enroll({ name: 'x' })).rejects.toMatchObject({ code: 'VPN_NOT_READY' });
    vpn.caCert = 'CA'; vpn.publicEndpoint = null;
    await expect(machines.enroll({ name: 'x' })).rejects.toMatchObject({ code: 'NO_ENDPOINT' });
    vpn.publicEndpoint = 'vpn.example.test:4242';
    await machines.enroll({ name: 'dup' });
    await expect(machines.enroll({ name: 'dup' })).rejects.toBeInstanceOf(MachineError);
  });
  it('the list never carries key material', async () => {
    await machines.enroll({ name: 'srv-a' });
    expect(JSON.stringify(await machines.list())).not.toMatch(/PRIVATE|command/);
  });
});

describe('presence', () => {
  it('sweep: a machine seen becomes ACTIVE with lastSeenAt; one not seen stays PENDING', async () => {
    await machines.enroll({ name: 'up' }); await machines.enroll({ name: 'down' });
    expect(await machines.sweep(async (ip) => ip === '10.88.0.2')).toBe(1);
    expect(nodes.map((n) => [n.name, n.status, !!n.lastSeenAt])).toEqual([['up', 'ACTIVE', true], ['down', 'PENDING', false]]);
  });
  it('check: probes one machine on demand; never revives a REVOKED one', async () => {
    const { machine } = await machines.enroll({ name: 'srv-a' });
    expect((await machines.check(machine.id, async () => true))?.status).toBe('ACTIVE');
    await machines.revoke(machine.id);
    expect((await machines.check(machine.id, async () => true))?.status).toBe('REVOKED');
  });
});

describe('revoke / remove', () => {
  it('revoke: status REVOKED, fingerprint appended to the persistent blocklist, Nebula reloaded; idempotent', async () => {
    const { machine } = await machines.enroll({ name: 'srv-a' });
    const r = await machines.revoke(machine.id);
    expect(r.machine?.status).toBe('REVOKED');
    expect(vpn.blocklist).toEqual(['fp(CERT srv-a 10.88.0.2/16)']);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(r.uninstallCommand).toContain('systemctl disable --now nebula');
    await machines.revoke(machine.id);
    expect(vpn.blocklist).toHaveLength(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it('remove: only a REVOKED machine; the purge frees its name and IP but keeps the blocklist', async () => {
    const { machine } = await machines.enroll({ name: 'srv-a' });
    await expect(machines.remove(machine.id)).rejects.toMatchObject({ code: 'NOT_REVOKED' });
    await machines.revoke(machine.id);
    await machines.remove(machine.id);
    expect(nodes).toHaveLength(0);
    expect(vpn.blocklist).toHaveLength(1);
    expect((await machines.enroll({ name: 'srv-a' })).machine.meshIp).toBe('10.88.0.2');
  });
  it('remove: refused while the machine still serves backends (Restrict), with their names', async () => {
    const { machine } = await machines.enroll({ name: 'srv-a' });
    await machines.revoke(machine.id);
    backendsOf[machine.id] = [{ id: 'b1', name: 'nas-site-a' }];
    await expect(machines.remove(machine.id)).rejects.toMatchObject({ code: 'HAS_BACKENDS', backends: [{ id: 'b1', name: 'nas-site-a' }] });
    delete backendsOf[machine.id];
  });
});
