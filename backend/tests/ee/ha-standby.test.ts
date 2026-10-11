// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Étape 5 (pure) — the data-plane bundle is a CLOSED list (static, dynamic *.yml, /certs/cd), keys
 * 0600, never anything else next to them; the standby kit wires stateless read-only replicas, a
 * local cd-edge on the primary's subnet and the external cross-host overlays; the overlay is an
 * encrypted attachable swarm network per Dispatcher, created only when the daemon is a swarm manager.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import yaml from 'js-yaml';

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-standby-'));
process.env.TRAEFIK_CONFIG_PATH = path.join(base, 'instances');
process.env.CERTS_DIR = path.join(base, 'certs');

const { buildBundle, readBundleFiles, digestOf, MIRROR_PATH } = await import('../../src/ee/masterHa/standby/standbyBundle.js');
const { buildStandbyKit } = await import('../../src/ee/masterHa/standby/standbyKit.js');
const { xhNetworkSpec, ensureCrossHostNetworks } = await import('../../src/ee/masterHa/standby/overlay.js');

describe('étape 5 — data plane bundle, standby kit, overlay', () => {
  beforeAll(() => {
    const m = path.join(base, 'instances', 'traefik-master');
    fs.mkdirSync(path.join(m, 'dynamic'), { recursive: true }); fs.mkdirSync(path.join(base, 'certs', 'cd'), { recursive: true });
    fs.writeFileSync(path.join(m, 'traefik.yml'), 'static');
    fs.writeFileSync(path.join(m, 'dynamic', 'generated.yml'), 'routers');
    fs.writeFileSync(path.join(m, 'dynamic', 'tls.yml'), 'tls');
    fs.writeFileSync(path.join(m, 'dynamic', 'notes.txt'), 'not config');
    fs.writeFileSync(path.join(m, 'docker-compose.yml'), 'not data plane');
    fs.writeFileSync(path.join(base, 'certs', 'cd', 'shop-abc.crt'), 'CERT');
    fs.writeFileSync(path.join(base, 'certs', 'cd', 'shop-abc.key'), 'KEY');
    fs.writeFileSync(path.join(base, 'certs', 'secrets.env'), 'ENCRYPTION_KEY=nope');
  });
  afterAll(() => fs.rmSync(base, { recursive: true, force: true }));

  it('the bundle lists ONLY static, dynamic *.yml and /certs/cd — keys 0600 — with a stable digest', async () => {
    const b = await buildBundle('traefik-master');
    expect(b.files.map((f) => f.path)).toEqual(['traefik.yml', 'dynamic/generated.yml', 'dynamic/tls.yml', 'certs/cd/shop-abc.crt', 'certs/cd/shop-abc.key']);
    expect(b.files.find((f) => f.path.endsWith('.key'))!.mode).toBe(0o600);
    expect(b.digest).toBe(digestOf([...b.files].reverse()));
  });
  it('nothing outside the closed list can be read, whatever the path', async () => {
    for (const p of ['../certs/secrets.env', 'docker-compose.yml', 'dynamic/notes.txt', 'certs/secrets.env', 'certs/cd/../../secrets.env', '/etc/passwd']) {
      expect(MIRROR_PATH.test(p)).toBe(false);
      await expect(readBundleFiles('traefik-master', [p])).rejects.toThrow();
    }
    expect(await readBundleFiles('traefik-master', ['certs/cd/shop-abc.key'])).toEqual([{ path: 'certs/cd/shop-abc.key', content: Buffer.from('KEY').toString('base64') }]);
  });

  it('the kit: read-only stateless replicas, a local edge on the SAME subnet, the overlays external', () => {
    const k = buildStandbyKit({ master: 'traefik-master', replicas: 2, ports: [{ name: 'web', port: 80 }, { name: 'websecure', port: 443 }], edgeSubnet: '172.30.9.0/24', traefikImage: 'traefik:v3.7.13', xhNetworks: ['cd-xh-lab'], mirrorRoot: '/srv/cd-standby/', errorsImage: 'cd:1' });
    const c = yaml.load(k.compose) as { services: Record<string, any>; networks: Record<string, any> };
    expect(c.services['traefik-master-sb1']).toMatchObject({ user: '2000:2000', cap_drop: ['ALL'], volumes: ['/srv/cd-standby/traefik-master/traefik.yml:/etc/traefik/traefik.yml:ro', '/srv/cd-standby/traefik-master/dynamic:/etc/traefik/dynamic:ro', '/srv/cd-standby/traefik-master/certs/cd:/certs/cd:ro'] });
    expect(c.services['traefik-master-sb1'].networks).toEqual(['cd-edge-master', 'cd-err-master', 'cd-xh-lab']);
    expect(c.services['traefik-master-edge'].ports).toEqual(['80:80', '443:443']);
    expect(c.networks['cd-edge-master']).toMatchObject({ ipam: { config: [{ subnet: '172.30.9.0/24' }] } });
    expect(c.networks['cd-xh-lab']).toEqual({ name: 'cd-xh-lab', external: true });
    expect(k.haproxyCfg).toContain('server sb1 traefik-master-sb1:443');
    expect(k.haproxyCfg).toContain('send-proxy-v2');
    expect(k.compose).not.toMatch(/ENCRYPTION_KEY|DATABASE_URL|postgres/i);
  });

  it('the overlay: encrypted, attachable, one per Dispatcher; nothing created without an active swarm', async () => {
    expect(xhNetworkSpec('traefik-lab')).toMatchObject({ Name: 'cd-xh-lab', Driver: 'overlay', Attachable: true, Options: { encrypted: 'true' } });
    const calls: string[] = [];
    const fake = (swarm: boolean) => ({
      info: async () => ({ Swarm: swarm ? { LocalNodeState: 'active', ControlAvailable: true } : { LocalNodeState: 'inactive' } }),
      getNetwork: (n: string) => ({ inspect: async () => { throw new Error('absent'); }, connect: async ({ Container }: { Container: string }) => { calls.push(`connect ${n} ${Container}`); } }),
      createNetwork: async (spec: { Name: string }) => { calls.push(`create ${spec.Name}`); },
      getContainer: (name: string) => ({ inspect: async () => ({ NetworkSettings: { Networks: {} }, Name: name }) }),
    }) as never;
    const off = await ensureCrossHostNetworks('traefik-master', 2, [{ containerName: 'traefik-lab' }], fake(false));
    expect([off.networks, calls]).toEqual([[], []]);
    expect(off.error).toMatch(/swarm/);
    const on = await ensureCrossHostNetworks('traefik-master', 2, [{ containerName: 'traefik-apps', wafEnabled: true, wafContainerName: 'waf-apps' }], fake(true));
    expect(on.networks).toEqual(['cd-xh-apps']);
    expect(calls).toEqual(['create cd-xh-apps', 'connect cd-xh-apps traefik-apps', 'connect cd-xh-apps waf-apps', 'connect cd-xh-apps traefik-master', 'connect cd-xh-apps traefik-master-r2']);
  });
});
