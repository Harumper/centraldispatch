// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * J5 — the VPN stack lifecycle (vpnStack.ts) against a recording fake Docker client: CD creates
 * ONLY its two VPN containers, from a code-owned spec (nothing from user input), idempotently;
 * containers created by compose are adopted in place (never duplicated); stopping removes only
 * these two. And the socket-proxy whitelist is unchanged (no new permission).
 */
import { describe, it, expect, beforeEach } from '@jest/globals';
import { readFileSync, existsSync } from 'fs';
import yaml from 'js-yaml';
import type Docker from 'dockerode';
import { buildSpecs, stackUp, stackDown, stackState, type SelfInfo } from '../../src/ee/vpn/vpnStack.js';
import { NEBULA_IMAGE } from '../../src/ee/vpn/vpnConstants.js';

const self: SelfInfo = { image: 'sha256:api-image', configMount: 'traefik_manager_vpn_config', enrollMount: 'traefik_manager_vpn_enroll', relayEntrypoint: ['node', 'dist/ee/vpn/enrollRelay.js'] };
type C = { Id: string; Names: string[]; State: string; Labels: Record<string, string>; spec?: Docker.ContainerCreateOptions };
let containers: C[] = []; let images: string[] = []; const calls: string[] = []; let seq = 0;
const fake = {
  listContainers: async ({ filters }: { filters: { name: string[] } }) => containers.filter((c) => c.Names.some((n) => n.includes(filters.name[0]))),
  getContainer: (id: string) => ({
    start: async () => { calls.push(`start ${id}`); containers.find((c) => c.Id === id)!.State = 'running'; },
    remove: async () => { calls.push(`remove ${id}`); containers = containers.filter((c) => c.Id !== id); },
  }),
  createContainer: async (spec: Docker.ContainerCreateOptions) => {
    const c: C = { Id: `c${++seq}`, Names: [`/${spec.name}`], State: 'created', Labels: spec.Labels as Record<string, string>, spec };
    containers.push(c); calls.push(`create ${spec.name}`);
    return { start: async () => { c.State = 'running'; calls.push(`start ${c.Id}`); } };
  },
  getImage: (name: string) => ({ inspect: async () => { if (!images.includes(name)) throw new Error('no such image'); return {}; } }),
  pull: (name: string, cb: (e: Error | null, s: unknown) => void) => { calls.push(`pull ${name}`); images.push(name); cb(null, {}); },
  modem: { followProgress: (_s: unknown, done: (e: Error | null) => void) => done(null) },
} as unknown as Docker;

beforeEach(() => { containers = []; images = []; calls.length = 0; seq = 0; });

describe('VPN stack specs (code-owned)', () => {
  const [node, relay] = buildSpecs(self);
  it('the node: pinned image by digest, host network, NET_ADMIN (+ DAC_READ_SEARCH) + /dev/net/tun, config volume READ-ONLY, restart unless-stopped, bounded logs', () => {
    expect(node).toMatchObject({ name: 'traefik-manager-vpn', Image: NEBULA_IMAGE });
    expect(NEBULA_IMAGE).toMatch(/^nebulaoss\/nebula:1\.11\.2@sha256:[0-9a-f]{64}$/);
    expect(node.HostConfig).toMatchObject({ NetworkMode: 'host', CapAdd: ['NET_ADMIN', 'DAC_READ_SEARCH'], Binds: ['traefik_manager_vpn_config:/config:ro'], RestartPolicy: { Name: 'unless-stopped' } });
    expect(node.HostConfig!.Devices).toEqual([{ PathOnHost: '/dev/net/tun', PathInContainer: '/dev/net/tun', CgroupPermissions: 'rwm' }]);
    expect(node.HostConfig!.Privileged).toBeUndefined();
    // containment lot B: host network kept, every default capability dropped, no privilege gain, read-only rootfs; lot D3: + DAC_READ_SEARCH
    // (read-only — node.key is 0600 of the API's uid 2000), never DAC_OVERRIDE (write) nor NET_RAW (sniffing)
    expect(node.HostConfig).toMatchObject({ CapDrop: ['ALL'], CapAdd: ['NET_ADMIN', 'DAC_READ_SEARCH'], SecurityOpt: ['no-new-privileges:true'], ReadonlyRootfs: true });
    expect(node.HostConfig!.CapAdd).not.toContain('DAC_OVERRIDE');
    expect(node.HostConfig!.CapAdd).not.toContain('NET_RAW');
  });
  it('the relay: the API\'s own image, fixed entrypoint, host network, NO capability, config read-only + socket volume', () => {
    expect(relay).toMatchObject({ name: 'traefik-manager-vpn-enroll', Image: 'sha256:api-image', Entrypoint: ['node', 'dist/ee/vpn/enrollRelay.js'] });
    expect(relay.HostConfig).toMatchObject({ NetworkMode: 'host', Binds: ['traefik_manager_vpn_config:/config:ro', 'traefik_manager_vpn_enroll:/sock'] });
    expect(relay.HostConfig!.CapAdd).toBeUndefined();
    // containment lot B: no capability at all, no privilege gain, read-only rootfs (+ /tmp); a root API (dev) → the relay stays uid 0
    expect(relay.HostConfig).toMatchObject({ CapDrop: ['ALL'], SecurityOpt: ['no-new-privileges:true'], ReadonlyRootfs: true });
    expect(relay.User).toBeUndefined();
  });
  it('lot D3: an API running as 2000 → the relay runs as 2000 too (owner of the 0660 phase-2 / broker sockets), still no capability', () => {
    const [, r] = buildSpecs({ ...self, user: '2000:2000' });
    expect(r.User).toBe('2000:2000');
    expect(r.HostConfig).toMatchObject({ CapDrop: ['ALL'] });
    expect(r.HostConfig!.CapAdd).toBeUndefined();
  });
  it('the ONLY inputs are constants and the API container\'s self-inspection — nothing else can reach a spec', () => {
    const text = JSON.stringify(buildSpecs({ ...self, user: '2000:2000' }));
    const other = JSON.stringify(buildSpecs({ ...self, image: '@@IMG@@', configMount: '@@CFG@@', enrollMount: '@@ENR@@', user: '@@USR@@' }));
    // removing the self values leaves the same spec skeleton: no other variable part
    const strip = (t: string, v: string[]) => v.reduce((a, x) => a.split(x).join('§'), t).replace(/"centraldispatch\.vpn\.spec":"[0-9a-f]+"/g, '');
    expect(strip(text, ['sha256:api-image', 'traefik_manager_vpn_config', 'traefik_manager_vpn_enroll', '2000:2000'])).toBe(strip(other, ['@@IMG@@', '@@CFG@@', '@@ENR@@', '@@USR@@']));
  });
});

describe('stack lifecycle (fake docker)', () => {
  it('up from nothing: pulls the node image if missing, creates + starts exactly the two containers', async () => {
    await stackUp(fake, self);
    expect(calls).toEqual([`pull ${NEBULA_IMAGE}`, 'create traefik-manager-vpn', 'start c1', 'pull sha256:api-image', 'create traefik-manager-vpn-enroll', 'start c2']);
    expect(containers.map((c) => c.Names[0]).sort()).toEqual(['/traefik-manager-vpn', '/traefik-manager-vpn-enroll']);
  });
  it('idempotent: up again changes nothing; a stopped conforming container is just started', async () => {
    images = [NEBULA_IMAGE, 'sha256:api-image'];
    await stackUp(fake, self); calls.length = 0;
    await stackUp(fake, self);
    expect(calls).toEqual([]);
    containers[0].State = 'exited';
    await stackUp(fake, self);
    expect(calls).toEqual([`start ${containers[0].Id}`]);
    expect(containers).toHaveLength(2);
  });
  it('MIGRATION: containers created by compose (same names, no CD spec) are adopted in place — never duplicated', async () => {
    images = [NEBULA_IMAGE, 'sha256:api-image'];
    containers = [
      { Id: 'compose-vpn', Names: ['/traefik-manager-vpn'], State: 'running', Labels: { 'com.docker.compose.service': 'vpn' } },
      { Id: 'compose-relay', Names: ['/traefik-manager-vpn-enroll'], State: 'running', Labels: { 'com.docker.compose.service': 'vpn-enroll' } },
    ];
    await stackUp(fake, self);
    expect(calls).toEqual(['remove compose-vpn', 'create traefik-manager-vpn', 'start c1', 'remove compose-relay', 'create traefik-manager-vpn-enroll', 'start c2']);
    expect(containers.map((c) => c.Names[0]).sort()).toEqual(['/traefik-manager-vpn', '/traefik-manager-vpn-enroll']);
  });
  it('an API upgrade (new image) replaces the relay only', async () => {
    images = [NEBULA_IMAGE, 'sha256:api-image', 'sha256:api-v2'];
    await stackUp(fake, self); calls.length = 0;
    await stackUp(fake, { ...self, image: 'sha256:api-v2' });
    expect(calls).toEqual(['remove c2', 'create traefik-manager-vpn-enroll', 'start c3']);
  });
  it('down removes ONLY the two VPN containers', async () => {
    images = [NEBULA_IMAGE, 'sha256:api-image'];
    containers = [{ Id: 'traefik-master', Names: ['/traefik-manager-vpn-like-but-not'], State: 'running', Labels: {} }];
    await stackUp(fake, self);
    await stackDown(fake);
    expect(containers.map((c) => c.Id)).toEqual(['traefik-master']);
    expect(await stackState(fake)).toEqual({ node: 'absent', relay: 'absent' });
  });
  it('a docker failure surfaces as a StackError with docker\'s message', async () => {
    const broken = { ...fake, pull: (_n: string, cb: (e: Error | null) => void) => cb(new Error('pull access denied')) } as unknown as Docker;
    await expect(stackUp(broken, self)).rejects.toMatchObject({ code: 'DOCKER', message: 'pull access denied' });
  });
});

/** The compose files live at the repository root (CI checks out the whole repo; the dev API container only mounts backend/). */
const ROOT = process.env.REPO_ROOT ?? new URL('../../../', import.meta.url).pathname;
const hasCompose = existsSync(`${ROOT}/docker-compose.prod.yml`);
(hasCompose ? describe : describe.skip)('no new docker permission, a single owner of the VPN containers', () => {
  const compose = () => yaml.load(readFileSync(`${ROOT}/docker-compose.prod.yml`, 'utf8')) as { services: Record<string, { environment?: Record<string, unknown> }> };
  it('socket-proxy whitelist: the sections CD calls (CONTAINERS + POST, IMAGES, NETWORKS, EXEC, INFO, PING) — VOLUMES closed (containment lot A: no volume API call)', () => {
    expect(compose().services.dockerproxy.environment).toMatchObject({
      CONTAINERS: 1, IMAGES: 1, NETWORKS: 1, VOLUMES: 0, EXEC: 1, INFO: 1, PING: 1, POST: 1,
      BUILD: 0, COMMIT: 0, CONFIGS: 0, PLUGINS: 0, SERVICES: 0, SESSION: 0, SWARM: 0, SYSTEM: 0, TASKS: 0,
    });
  });
  it('the compose files no longer define the VPN containers (CD owns them — no double control)', () => {
    for (const f of ['docker-compose.prod.yml', 'docker-compose.yml']) {
      const c = yaml.load(readFileSync(`${ROOT}/${f}`, 'utf8')) as { services: Record<string, unknown> };
      expect(Object.keys(c.services).filter((s) => /vpn/.test(s))).toEqual([]);
    }
  });
});
