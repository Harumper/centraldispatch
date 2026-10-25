// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Containment lot E3 — the Docker guard's content policy: every spec CentralDispatch really builds passes (error pages,
 * Traefik instance mounts (the HA edge: tests/ee/docker-guard-edge.test.ts), WAF, cd-certs — the latter journalled for its three extra capabilities, lot E5), and
 * the hostile requests are refused with their reason: privileged, host / container: networking, devices, root, a mount
 * outside the roots, a symlink out of a root (real lstat), VolumesFrom the socket proxy, a protected network, an exec
 * into the socket proxy, an app-foreign network, connecting the proxy elsewhere.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createReasons, type CreateBody } from '../src/dockerGuard/createPolicy.js';
import { execReasons, networkCreateReasons, networkConnectReasons, type ContainerView } from '../src/dockerGuard/runtimePolicy.js';
import { loadConfig, type GuardConfig } from '../src/dockerGuard/config.js';
import { buildErrorPagesSpec } from '../src/services/traefik/errorPagesContainer.js';
import { buildCertManagerSpec } from '../src/services/certManager/certManagerSpec.js';
import { instanceBinds } from '../src/services/traefik/instanceMounts.js';
import { HOST_CONFIG_PATH, HOST_CERTS_PATH } from '../src/services/traefik/dockerClient.js';

let tmp = ''; let cfg: GuardConfig;
beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-'));
  for (const d of ['instances/traefik-main-edge/run', 'instances/traefik-main/dynamic', 'instances/waf/traefik-d/plugins', 'certs/cd']) fs.mkdirSync(path.join(tmp, d), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'instances/traefik-main/traefik.yml'), '');
  fs.symlinkSync('/', path.join(tmp, 'instances/evil')); // what a compromised API could plant in its own volume
  cfg = loadConfig({ GUARD_BIND_ROOTS: `${HOST_CONFIG_PATH}=${tmp}/instances;${HOST_CERTS_PATH}=${tmp}/certs` });
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const ok = async (spec: CreateBody) => expect(await createReasons(spec, cfg)).toEqual([]);

describe('the specs CentralDispatch builds pass', () => {
  it('error pages (65534, no capability, no mount)', async () => ok(buildErrorPagesSpec('traefik-main', 'sha256:api', ['node', 'dist/errorPages/errorServer.js']) as CreateBody));
  it('a Traefik Master: 2000:2000, NET_BIND_SERVICE, the real instanceBinds (config + /certs/cd)', async () => ok({
    User: '2000:2000', Labels: { 'traefik-manager': 'instance' },
    HostConfig: { Binds: instanceBinds({ role: 'MASTER', containerName: 'traefik-main' } as never, `${HOST_CONFIG_PATH}/traefik-main`, { masterTlsSource: 'CD_FILES' }), CapDrop: ['ALL'], CapAdd: ['NET_BIND_SERVICE'], NetworkMode: 'cd-ctrl-main' } as never,
  }));
  it('a WAF (101:101, its rules directory read-only, no capability)', async () => ok({
    User: '101:101', HostConfig: { Binds: [`${HOST_CONFIG_PATH}/waf/traefik-d/plugins:/etc/modsecurity.d/owasp-crs/plugins:ro`], CapDrop: ['ALL'], SecurityOpt: ['no-new-privileges'], NetworkMode: 'cd-ctrl-d' },
  }));
  const certsSelf = (user: string | undefined) => ({ image: 'sha256:api', user, env: {}, networks: ['traefik_manager_net'], hasDist: true,
    mounts: [{ Type: 'volume', Name: 'traefik_manager_instances', Destination: '/app/traefik-instances' }, { Type: 'bind', Source: HOST_CERTS_PATH, Destination: '/app/certs' }] } as never);
  it('cd-certs in production (the API uid 2000, instances volume + certs bind, net-data): NOTHING refused — lot E5', async () => {
    const spec = buildCertManagerSpec(certsSelf('2000:2000'));
    expect(spec.HostConfig?.CapAdd).toBeUndefined();
    await ok(spec as CreateBody);
  });
  it('cd-certs as root (dev only): its three capabilities are kept and journalled — the dev never runs in enforce', async () => {
    const r = await createReasons(buildCertManagerSpec(certsSelf(undefined)) as CreateBody, cfg);
    expect(r).toEqual(['User missing (the image default may be root)', 'CapAdd beyond NET_BIND_SERVICE: CHOWN, DAC_OVERRIDE, FOWNER']);
  });
});

describe('hostile creates are refused, with their reason', () => {
  const base: CreateBody = { User: '2000:2000', HostConfig: { NetworkMode: 'cd-ctrl-x' } };
  const refused = async (patch: Partial<CreateBody> & { HostConfig?: object }, reason: RegExp) => {
    const r = await createReasons({ ...base, ...patch, HostConfig: { ...base.HostConfig, ...patch.HostConfig } }, cfg);
    expect(r.join(' | ')).toMatch(reason);
  };
  it.each([
    [{ HostConfig: { Privileged: true } }, /Privileged refused/],
    [{ HostConfig: { NetworkMode: 'host' } }, /NetworkMode refused: host/],
    [{ HostConfig: { NetworkMode: 'container:traefik-manager-vpn' } }, /NetworkMode refused: container:/],
    [{ HostConfig: { CapAdd: ['SYS_ADMIN'] } }, /CapAdd beyond NET_BIND_SERVICE: SYS_ADMIN/],
    [{ HostConfig: { Devices: [{ PathOnHost: '/dev/sda' }] } }, /devices refused/],
    [{ HostConfig: { PidMode: 'host' } }, /PidMode refused/],
    [{ HostConfig: { SecurityOpt: ['seccomp=unconfined'] } }, /SecurityOpt refused/],
    [{ User: '' }, /User missing/], [{ User: '0:0' }, /root/], [{ User: 'root' }, /not numeric/],
    [{ HostConfig: { Binds: ['/:/host'] } }, /outside the allowed roots/],
    [{ HostConfig: { Binds: ['/var/run/docker.sock:/var/run/docker.sock'] } }, /outside the allowed roots/],
    [{ HostConfig: { Binds: [`${HOST_CONFIG_PATH}/evil/etc:/x`] } }, /symlink/],
    [{ HostConfig: { Binds: [`${HOST_CONFIG_PATH}/../../../..:/x`] } }, /not absolute \/ canonical/],
    [{ HostConfig: { VolumesFrom: ['traefik-manager-docker-proxy'] } }, /VolumesFrom refused/],
    [{ HostConfig: { Mounts: [{ Type: 'volume', Source: 'traefik_manager_postgres_data' }] } }, /volume not allowed/],
    [{ HostConfig: { NetworkMode: 'traefik_manager_net_dockerproxy' } }, /protected network/],
    [{ HostConfig: { NetworkMode: 'traefik_manager_net' } }, /database network reserved to cd-certs/],
  ])('%j', async (patch, reason) => refused(patch as never, reason));
});

describe('exec and networks', () => {
  const traefik: ContainerView = { Name: '/traefik-main', Config: { User: '2000:2000', Labels: { 'traefik-manager': 'instance' } } };
  const proxy: ContainerView = { Name: '/traefik-manager-docker-proxy', Config: { User: '', Labels: { 'com.docker.compose.service': 'dockerproxy' } } };
  const inspect = async (id: string) => (id === 'proxy' ? proxy : id === 'traefik' ? traefik : null);
  it.each([['wget', '-qO-', 'http://127.0.0.1:8082/metrics'], ['wget', '-qO-', 'http://localhost:8080/api/http/routers'], ['wget', '-qO-', 'http://127.0.0.1:8080/ping'], ['traefik', 'healthcheck', '--ping']])(
    'CentralDispatch\'s exec into a Traefik instance passes: %s %s %s', async (...cmd) => {
      expect(await execReasons('traefik', { Cmd: cmd.filter(Boolean) as string[] }, inspect)).toEqual([]);
    });
  it('an exec into the socket proxy (docker.sock) is refused — target, root, command', async () => {
    const r = (await execReasons('proxy', { Cmd: ['sh', '-c', 'cat /var/run/docker.sock'] }, inspect)).join(' | ');
    expect(r).toMatch(/not a Traefik instance/); expect(r).toMatch(/User missing/); expect(r).toMatch(/command not CentralDispatch's/);
  });
  it('a root or privileged exec into a Traefik instance is refused', async () => {
    expect((await execReasons('traefik', { Cmd: ['traefik', 'healthcheck', '--ping'], User: '0', Privileged: true }, inspect)).join(' | ')).toMatch(/privileged.*root/s);
  });
  it('network create: app-owned bridge / overlay only', () => {
    expect(networkCreateReasons({ Name: 'cd-ctrl-main', Driver: 'bridge' })).toEqual([]);
    expect(networkCreateReasons({ Name: 'cd-xh-d', Driver: 'overlay' })).toEqual([]);
    expect(networkCreateReasons({ Name: 'evil', Driver: 'macvlan' })).toEqual(['network name not app-owned: evil', 'network driver refused: macvlan']);
  });
  it('network connect: never the socket proxy elsewhere, never a protected network', async () => {
    expect(await networkConnectReasons('cd-ctrl-main', { Container: 'traefik' }, cfg, inspect)).toEqual([]);
    expect(await networkConnectReasons('cd-ctrl-main', { Container: 'proxy' }, cfg, inspect)).toEqual(['the dockerproxy container is never connected to another network']);
    expect(await networkConnectReasons('traefik_manager_net_dockerproxy', { Container: 'traefik' }, cfg, inspect)).toEqual(['protected network refused: traefik_manager_net_dockerproxy']);
  });
});
