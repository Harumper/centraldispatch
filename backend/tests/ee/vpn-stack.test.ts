// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Containment lot E1 — the VPN stack is DECLARED in the compose files (profile `vpn`, created once, never started by
 * compose) and only driven by the API: start / stop / state through the socket proxy, against a recording fake Docker
 * client — never a create, an adoption nor a removal. The declared posture is the one CD used to create itself (lot B +
 * D3), and the socket-proxy whitelist is unchanged.
 */
import { describe, it, expect, beforeEach } from '@jest/globals';
import { readFileSync, existsSync } from 'fs';
import yaml from 'js-yaml';
import type Docker from 'dockerode';
import { stackUp, stackDown, stackState, StackError, DECLARE_COMMAND } from '../../src/ee/vpn/vpnStack.js';
import { NEBULA_IMAGE } from '../../src/ee/vpn/vpnConstants.js';

type C = { Id: string; Names: string[]; State: string; Labels: Record<string, string> };
let containers: C[] = []; const calls: string[] = [];
const fake = {
  listContainers: async ({ filters }: { filters: { name: string[] } }) => containers.filter((c) => c.Names.some((n) => n.includes(filters.name[0]))),
  getContainer: (id: string) => ({
    start: async () => { calls.push(`start ${id}`); containers.find((c) => c.Id === id)!.State = 'running'; },
    stop: async () => { calls.push(`stop ${id}`); containers.find((c) => c.Id === id)!.State = 'exited'; },
    remove: async () => { calls.push(`remove ${id}`); },
  }),
  createContainer: async () => { calls.push('create'); throw new Error('must never be called'); },
  pull: () => { calls.push('pull'); },
} as unknown as Docker;
const compose = { 'com.docker.compose.project': 'traefik_manager' };
const declared = (state = 'created'): C[] => [
  { Id: 'vpn', Names: ['/traefik-manager-vpn'], State: state, Labels: { ...compose, 'centraldispatch.vpn': 'node' } },
  { Id: 'relay', Names: ['/traefik-manager-vpn-enroll'], State: state, Labels: { ...compose, 'centraldispatch.vpn': 'relay' } },
];

beforeEach(() => { containers = []; calls.length = 0; });

describe('stack lifecycle (fake docker) — start / stop / state only', () => {
  it('declared (created, never started) → started, node first; nothing created, pulled nor removed', async () => {
    containers = declared();
    await stackUp(fake);
    expect(calls).toEqual(['start vpn', 'start relay']);
  });
  it('idempotent: already running → nothing; one stopped → only that one started', async () => {
    containers = declared('running');
    await stackUp(fake);
    expect(calls).toEqual([]);
    containers[1].State = 'exited';
    await stackUp(fake);
    expect(calls).toEqual(['start relay']);
  });
  it('not declared → NOT_DECLARED naming the missing container and the compose gesture; still never a create', async () => {
    containers = declared().slice(0, 1);
    const e = await stackUp(fake).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(StackError);
    expect(e).toMatchObject({ code: 'NOT_DECLARED' });
    expect((e as Error).message).toContain('traefik-manager-vpn-enroll');
    expect((e as Error).message).toContain(DECLARE_COMMAND);
    expect(calls).toEqual([]);
  });
  it('down STOPS the two (relay first) — they stay declared; an unrelated container is never touched', async () => {
    containers = [...declared('running'), { Id: 'other', Names: ['/traefik-manager-vpn-like-but-not'], State: 'running', Labels: {} }];
    await stackDown(fake);
    expect(calls).toEqual(['stop relay', 'stop vpn']);
    expect(await stackState(fake)).toEqual({ node: 'stopped', relay: 'stopped', legacy: false });
  });
  it('legacy: a container created by an older version (CD spec label, no compose project) works the same, and is flagged', async () => {
    containers = [{ Id: 'old', Names: ['/traefik-manager-vpn'], State: 'exited', Labels: { 'centraldispatch.vpn.spec': 'abc' } }, declared()[1]];
    await stackUp(fake);
    expect(calls).toEqual(['start old', 'start relay']);
    expect((await stackState(fake)).legacy).toBe(true);
  });
  it('a docker failure surfaces as a StackError with docker\'s message', async () => {
    const broken = { ...fake, listContainers: async () => { throw new Error('connect ECONNREFUSED'); } } as unknown as Docker;
    await expect(stackUp(broken)).rejects.toMatchObject({ code: 'DOCKER', message: 'connect ECONNREFUSED' });
  });
});

/** The compose files live at the repository root (CI checks out the whole repo; the dev API container only mounts backend/). */
const ROOT = process.env.REPO_ROOT ?? new URL('../../../', import.meta.url).pathname;
type Svc = Record<string, unknown> & { profiles?: string[]; environment?: Record<string, unknown> };
const load = (f: string) => (yaml.load(readFileSync(`${ROOT}/${f}`, 'utf8')) as { services: Record<string, Svc> }).services;
(existsSync(`${ROOT}/docker-compose.prod.yml`) ? describe : describe.skip)('the stack as declared in the compose files', () => {
  for (const f of ['docker-compose.prod.yml', 'docker-compose.yml']) {
    it(`${f}: the node — profile vpn only, pinned image, host network, NET_ADMIN + DAC_READ_SEARCH only, tun, config read-only`, () => {
      const vpn = load(f).vpn;
      expect(vpn).toMatchObject({
        profiles: ['vpn'], image: NEBULA_IMAGE, container_name: 'traefik-manager-vpn', restart: 'unless-stopped', network_mode: 'host',
        cap_drop: ['ALL'], cap_add: ['NET_ADMIN', 'DAC_READ_SEARCH'], security_opt: ['no-new-privileges:true'], read_only: true,
        devices: ['/dev/net/tun:/dev/net/tun'], volumes: ['vpn_config:/config:ro'],
      });
      expect(vpn.privileged).toBeUndefined();
      expect(vpn.command).toBeUndefined(); // the image's own -config /config/config.yml
    });
    it(`${f}: the relay — profile vpn only, no capability, read-only, the phase-2 socket (lot R3-bis: no broker socket) and the relay entrypoint`, () => {
      const relay = load(f)['vpn-enroll'];
      expect(relay).toMatchObject({
        profiles: ['vpn'], container_name: 'traefik-manager-vpn-enroll', network_mode: 'host', cap_drop: ['ALL'],
        security_opt: ['no-new-privileges:true'], read_only: true, volumes: ['vpn_config:/config:ro', 'vpn_enroll:/sock'],
        environment: { ENROLL_RELAY_CONFIG: '/config/enroll-relay.json', ENROLL_RELAY_SOCKET: '/sock/phase2.sock' },
      });
      expect(relay.environment).not.toHaveProperty('ENROLL_RELAY_BROKER_SOCKET');
      expect(relay.cap_add).toBeUndefined();
      expect(String((relay.entrypoint as string[]).join(' '))).toMatch(/enrollRelay\.(js|ts)$/);
    });
  }
  it('prod: the relay runs as the API\'s uid (2000) on the API\'s image — recreated in the same gesture', () => {
    const s = load('docker-compose.prod.yml');
    expect(s['vpn-enroll']).toMatchObject({ user: '2000:2000', image: s.api.image, entrypoint: ['node', 'dist/ee/vpn/enrollRelay.js'] });
  });
  it('no other service is in the vpn profile, and the VPN services are in no other profile', () => {
    for (const f of ['docker-compose.prod.yml', 'docker-compose.yml']) {
      const s = load(f);
      expect(Object.keys(s).filter((k) => s[k].profiles?.includes('vpn')).sort()).toEqual(['vpn', 'vpn-enroll']);
    }
  });
  it('socket-proxy whitelist unchanged: CONTAINERS + POST, IMAGES, NETWORKS, EXEC, INFO, PING — VOLUMES closed', () => {
    expect(load('docker-compose.prod.yml').dockerproxy.environment).toMatchObject({
      CONTAINERS: 1, IMAGES: 1, NETWORKS: 1, VOLUMES: 0, EXEC: 1, INFO: 1, PING: 1, POST: 1,
      BUILD: 0, COMMIT: 0, CONFIGS: 0, PLUGINS: 0, SERVICES: 0, SESSION: 0, SWARM: 0, SYSTEM: 0, TASKS: 0,
    });
  });
});
