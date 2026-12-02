// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — the cd-certs container, provisioned by the API without the error-pages traps:
 *  - spec (pure): the API's image, CD_ROLE, only the env it needs (no session secret), the instances
 *    and certs mounts (+ dev source), NO Docker socket, no port, capabilities dropped, a stable hash
 *    whatever order `docker inspect` lists the mounts in;
 *  - ensure: image FIRST (pulled before any container is touched); missing → created; drift (image and/or settings:
 *    all derive from the API) → RECREATED at start, the new container running BEFORE the old one is removed; a leftover
 *    cd-certs-next removed first; a failure RECORDED (driftReason → the UI alert), never a log line alone.
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import os from 'node:os';
import { existsSync } from 'node:fs';

const drift: Array<string | null> = [];
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  certManagerState: { upsert: async ({ update }: { update: { driftReason: string | null } }) => { drift.push(update.driftReason); } },
} }));
let found: Record<string, unknown> | null = null;
let foundNext: Record<string, unknown> | null = null; // a leftover cd-certs-next (an interrupted recreate)
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({ docker: {}, findContainerByName: async (name: string) => (name === 'cd-certs-next' ? foundNext : found) }));
const { buildCertManagerSpec, SPEC_LABEL } = await import('../src/services/certManager/certManagerSpec.js');
const { ensureCertManager, recreateCertManager, certManagerNetworks } = await import('../src/services/certManager/certManagerContainer.js');

const mounts = [
  { Type: 'volume', Name: 'traefik_manager_instances', Destination: '/app/traefik-instances' },
  { Type: 'bind', Source: '/srv/cd/certs', Destination: '/app/certs' },
  { Type: 'bind', Source: '/var/run/docker.sock', Destination: '/var/run/docker.sock' },
  { Type: 'volume', Name: 'vpn', Destination: '/app/vpn' },
];
const self = (over: Record<string, unknown> = {}) => ({
  image: 'sha256:abc', env: { DATABASE_URL: 'postgresql://x', ENCRYPTION_KEY: 'k', SESSION_SECRET: 'never', EXP02_WILDCARD_ISSUER: '1', CERTS_DIR: '/app/certs' },
  mounts, networks: ['traefik_manager_net', 'cd-acme-master'], hasDist: true, ...over,
});

describe('lot CM — cd-certs spec (pure)', () => {
  it('the API image, its role, only the env it needs, instances + certs mounts — no Docker socket, no port', () => {
    const s = buildCertManagerSpec(self());
    expect([s.name, s.Image, s.Entrypoint]).toEqual(['cd-certs', 'sha256:abc', ['node', 'dist/certManager/main.js']]);
    expect(s.Env).toEqual(['DATABASE_URL=postgresql://x', 'ENCRYPTION_KEY=k', 'EXP02_WILDCARD_ISSUER=1', 'CERTS_DIR=/app/certs', 'CD_ROLE=cert-manager', 'HOME=/tmp']);
    expect(s.HostConfig!.Mounts!.map((m) => m.Target)).toEqual(['/app/certs', '/app/traefik-instances']);
    expect(JSON.stringify(s)).not.toContain('docker.sock');
    expect([s.HostConfig!.PortBindings, s.ExposedPorts, s.HostConfig!.NetworkMode]).toEqual([undefined, undefined, 'traefik_manager_net']);
    expect([s.HostConfig!.CapDrop, s.HostConfig!.ReadonlyRootfs, s.HostConfig!.Privileged]).toEqual([['ALL'], true, undefined]);
  });
  it('dev (no dist): tsx on the source bind mount and node_modules', () => {
    const dev = buildCertManagerSpec(self({ hasDist: false, mounts: [...mounts, { Type: 'bind', Source: '/home/x/backend', Destination: '/app' }, { Type: 'volume', Name: 'nm', Destination: '/app/node_modules' }] }));
    expect(dev.Entrypoint).toEqual(['npx', 'tsx', 'src/certManager/main.ts']);
    expect(dev.HostConfig!.Mounts!.map((m) => m.Target)).toEqual(['/app', '/app/certs', '/app/node_modules', '/app/traefik-instances']);
  });
  it('the spec hash does not depend on the order `docker inspect` lists the mounts in', () => {
    expect(buildCertManagerSpec(self({ mounts: [...mounts].reverse() })).Labels![SPEC_LABEL]).toBe(buildCertManagerSpec(self()).Labels![SPEC_LABEL]);
  });
});

function fakeDocker(opts: { imagePresent: boolean; networks?: string[]; failCreate?: string }) {
  const calls: string[] = [];
  const container = (id: string) => ({ id, start: async () => { calls.push(`start:${id}`); }, stop: async () => { calls.push(`stop:${id}`); }, remove: async () => { calls.push(`remove:${id}`); }, rename: async ({ name }: { name: string }) => { calls.push(`rename:${id}->${name}`); } });
  const client = {
    getContainer: (id: string) => (id === os.hostname() // the API inspecting itself
      ? { inspect: async () => ({ Image: 'sha256:abc', Config: { Image: 'cd/api:1', Env: ['DATABASE_URL=postgresql://x'], User: '' }, Mounts: mounts, NetworkSettings: { Networks: Object.fromEntries((opts.networks ?? ['traefik_manager_net']).map((n) => [n, {}])) } }) }
      : container(id)),
    getImage: () => ({ inspect: async () => { if (!opts.imagePresent) throw new Error('no such image'); return {}; } }),
    pull: (tag: string, cb: (e: null, s: unknown) => void) => { calls.push(`pull:${tag}`); opts.imagePresent = true; cb(null, {}); },
    modem: { followProgress: (_s: unknown, done: (e: null) => void) => done(null) },
    createContainer: async (spec: { name: string; HostConfig?: { NetworkMode?: string } }) => { if (opts.failCreate) throw new Error(opts.failCreate); calls.push(`create:${spec.name}@${spec.HostConfig?.NetworkMode}`); return container(spec.name); },
    getNetwork: (n: string) => ({ connect: async () => { calls.push(`connect:${n}`); } }),
  };
  return { client: client as never, calls };
}
beforeEach(() => { drift.length = 0; found = null; foundNext = null; delete process.env.CERT_ENGINE; jest.spyOn(console, 'log').mockImplementation(() => {}); jest.spyOn(console, 'warn').mockImplementation(() => {}); jest.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { process.env.CERT_ENGINE = 'local'; jest.restoreAllMocks(); });

describe('lot CM — cd-certs provisioning', () => {
  it('missing image → pulled FIRST, then created and started', async () => {
    const d = fakeDocker({ imagePresent: false });
    expect(await ensureCertManager(d.client)).toEqual({ action: 'created' });
    expect(d.calls).toEqual(['pull:cd/api:1', 'create:cd-certs@traefik_manager_net', 'start:cd-certs']);
  });
  const NEW_BEFORE_OLD = ['create:cd-certs-next@traefik_manager_net', 'start:cd-certs-next', 'stop:old', 'remove:old', 'rename:cd-certs-next->cd-certs'];
  it('recreate: the new container runs BEFORE the old one is stopped and removed', async () => {
    found = { Id: 'old', State: 'running', Labels: { [SPEC_LABEL]: 'stale' } };
    const d = fakeDocker({ imagePresent: true });
    await recreateCertManager(d.client);
    expect(d.calls).toEqual(NEW_BEFORE_OLD);
    expect(drift).toEqual([null]);
  });
  // The API's image is sha256:abc (fakeDocker); what cd-certs was created with, as `docker ps` lists it
  const specWith = (image: string) => buildCertManagerSpec({ ...self({ mounts }), image, env: { DATABASE_URL: 'postgresql://x' }, user: undefined, networks: ['traefik_manager_net'], hasDist: existsSync('/app/dist/certManager/main.js') }).Labels![SPEC_LABEL]; // exactly what ensureCertManager reads of itself
  it('PURE image drift (an older image, same settings) → recreated at API start, new before old', async () => {
    found = { Id: 'old', State: 'running', ImageID: 'sha256:old', Labels: { [SPEC_LABEL]: specWith('sha256:old') } };
    const d = fakeDocker({ imagePresent: true });
    expect(await ensureCertManager(d.client)).toEqual({ action: 'recreated', reason: 'image' });
    expect(d.calls).toEqual(NEW_BEFORE_OLD);
    expect(drift).toEqual([null]);
  });
  it('same image, same spec → kept: no recreate at every start (idempotent)', async () => {
    found = { Id: 'cur', State: 'running', ImageID: 'sha256:abc', Labels: { [SPEC_LABEL]: specWith('sha256:abc') } };
    const d = fakeDocker({ imagePresent: true });
    expect(await ensureCertManager(d.client)).toEqual({ action: 'kept' });
    expect(d.calls).toEqual([]);
  });
  it('image AND settings differ (a release that changed the spec template — the 3.0.0 case) → recreated, never merely reported', async () => {
    found = { Id: 'old', State: 'running', ImageID: 'sha256:old', Labels: { [SPEC_LABEL]: 'spec-of-the-previous-release' } };
    const d = fakeDocker({ imagePresent: true });
    expect(await ensureCertManager(d.client)).toEqual({ action: 'recreated', reason: 'image' });
    expect([d.calls, drift]).toEqual([NEW_BEFORE_OLD, [null]]);
  });
  it('a SETTINGS drift (same image — the API restarted on a changed .env) → recreated: cd-certs follows the API', async () => {
    found = { Id: 'old', State: 'running', ImageID: 'sha256:abc', Labels: { [SPEC_LABEL]: 'spec-of-other-settings' } };
    const d = fakeDocker({ imagePresent: true });
    expect(await ensureCertManager(d.client)).toEqual({ action: 'recreated', reason: 'settings' });
    expect(d.calls).toEqual(NEW_BEFORE_OLD);
  });
  it('an unknown image id with a stale spec → recreated too (never a guess that leaves it behind)', async () => {
    found = { Id: 'old', State: 'running', Labels: { [SPEC_LABEL]: specWith('sha256:old') } }; // no ImageID listed
    const d = fakeDocker({ imagePresent: true });
    expect((await ensureCertManager(d.client)).action).toBe('recreated');
    expect(d.calls).toEqual(NEW_BEFORE_OLD);
  });
  it('a leftover cd-certs-next (interrupted recreate) is removed BEFORE anything is created — at a recreate, and when cd-certs is gone', async () => {
    foundNext = { Id: 'next-left', State: 'running' };
    found = { Id: 'old', State: 'running', ImageID: 'sha256:old', Labels: { [SPEC_LABEL]: 'stale' } };
    const d = fakeDocker({ imagePresent: true });
    expect((await ensureCertManager(d.client)).action).toBe('recreated');
    expect(d.calls).toEqual(['remove:next-left', ...NEW_BEFORE_OLD]);
    found = null; // the old one already removed: cd-certs-next would be a SECOND engine beside a fresh cd-certs
    const e = fakeDocker({ imagePresent: true });
    expect((await ensureCertManager(e.client)).action).toBe('created');
    expect(e.calls).toEqual(['remove:next-left', 'create:cd-certs@traefik_manager_net', 'start:cd-certs']);
  });
  it('a failed recreate is RECORDED (driftReason → the UI alert), the old container untouched; the API still comes up', async () => {
    found = { Id: 'old', State: 'running', ImageID: 'sha256:old', Labels: { [SPEC_LABEL]: 'stale' } };
    const d = fakeDocker({ imagePresent: true, failCreate: 'Conflict. The container name is already in use' });
    const r = await ensureCertManager(d.client);
    expect(r).toEqual({ action: 'drift', reason: expect.stringMatching(/not brought in line with the API: Conflict/) });
    expect([d.calls, drift]).toEqual([[], [r.reason]]);
  });
  it('a failure before any container is touched (the image pull) is recorded too, never a log line alone', async () => {
    const d = fakeDocker({ imagePresent: false });
    (d.client as unknown as { pull: unknown }).pull = (_t: string, cb: (e: Error) => void) => cb(new Error('pull access denied'));
    expect(await ensureCertManager(d.client)).toEqual({ action: 'drift', reason: expect.stringMatching(/pull access denied/) });
    expect(drift).toEqual([expect.stringMatching(/pull access denied/)]);
  });
  it('APP_VERSION is no spec setting: a per-release value never churns the hash', () => {
    const a = buildCertManagerSpec(self({ env: { ...self().env, APP_VERSION: '2.0.0' } }));
    const b = buildCertManagerSpec(self({ env: { ...self().env, APP_VERSION: '3.0.0' } }));
    expect([a.Labels![SPEC_LABEL] === b.Labels![SPEC_LABEL], a.Env!.some((e) => e.startsWith('APP_VERSION='))]).toEqual([true, false]);
  });
  it('CERT_ENGINE=local (the engine in the API) → never provisioned', async () => {
    process.env.CERT_ENGINE = 'local';
    expect(await ensureCertManager(fakeDocker({ imagePresent: true }).client)).toEqual({ action: 'disabled' });
  });
});

describe('containment lot D1 — cd-certs pinned to net-data by name', () => {
  const ALL = ['traefik_manager_net', 'traefik_manager_net_docker', 'traefik_manager_net_dns', 'traefik_manager_net_front', 'cd-acme-master'];
  afterEach(() => { delete process.env.CERT_MANAGER_NETWORK; });
  it('the API on every network → cd-certs on traefik_manager_net ONLY, whatever the order Docker lists them in', () => {
    expect(certManagerNetworks(ALL)).toEqual(['traefik_manager_net']);
    expect(certManagerNetworks([...ALL].reverse())).toEqual(['traefik_manager_net']);
  });
  it('CERT_MANAGER_NETWORK overrides the name; API not on it → its first compose network alone, never all of them', () => {
    process.env.CERT_MANAGER_NETWORK = 'traefik_manager_net_dns';
    expect(certManagerNetworks(ALL)).toEqual(['traefik_manager_net_dns']);
    process.env.CERT_MANAGER_NETWORK = 'absent_net';
    expect(certManagerNetworks(['cd-acme-master', 'other_net', 'third_net'])).toEqual(['other_net']);
  });
  it('created on net-data with NO other network connected (UI / DNS / Docker-proxy networks stay out)', async () => {
    const d = fakeDocker({ imagePresent: true, networks: ['traefik_manager_net_front', 'traefik_manager_net_docker', 'traefik_manager_net', 'traefik_manager_net_dns'] });
    expect(await ensureCertManager(d.client)).toEqual({ action: 'created' });
    expect(d.calls).toEqual(['create:cd-certs@traefik_manager_net', 'start:cd-certs']);
  });
});

describe('containment lot D3 — cd-certs inherits the uid the API process runs as', () => {
  it('Config.User empty (the image drops to 2000 in its entrypoint) → cd-certs created as 2000:2000; root API → no User, as before', async () => {
    const created: Array<{ User?: string }> = [];
    const run = async (uid: number) => {
      const u = jest.spyOn(process, 'getuid').mockReturnValue(uid); const g = jest.spyOn(process, 'getgid').mockReturnValue(uid);
      const d = fakeDocker({ imagePresent: true });
      const cc = (d.client as { createContainer: (s: { name: string }) => Promise<unknown> }).createContainer;
      (d.client as { createContainer: unknown }).createContainer = async (spec: { name: string; User?: string }) => { created.push(spec); return cc(spec); };
      await ensureCertManager(d.client);
      u.mockRestore(); g.mockRestore();
    };
    await run(2000); await run(0);
    expect(created.map((s) => s.User)).toEqual(['2000:2000', undefined]);
  });
});

describe('lot E5 — cd-certs capabilities follow its user', () => {
  const spec = (user: string | undefined) => buildCertManagerSpec({ ...self({ mounts }), user, env: { DATABASE_URL: 'postgresql://x' }, networks: ['traefik_manager_net'] });
  it('non-root (production, 2000): every capability dropped, none added back', () => {
    expect(spec('2000:2000').HostConfig).toMatchObject({ CapDrop: ['ALL'] });
    expect(spec('2000:2000').HostConfig!.CapAdd).toBeUndefined();
  });
  it('root (the dev image): CHOWN / DAC_OVERRIDE / FOWNER kept — it writes the Master\'s files into a 2000-owned 0700 directory', () => {
    for (const u of [undefined, '0', '0:0', 'root']) expect(spec(u).HostConfig).toMatchObject({ CapDrop: ['ALL'], CapAdd: ['CHOWN', 'DAC_OVERRIDE', 'FOWNER'] });
  });
});

