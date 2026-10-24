// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Master HA, one machine (lot 3) — pure parts: the topology (active only with stateless Masters,
 * replica 1 keeps the Master's name), the edge's HAProxy config (TCP passthrough — no TLS at the
 * edge —, PROXY v2, /ping health, Docker re-resolution, every replica in round-robin), the replicas'
 * static config (/ping, PROXY protocol trusting ONLY the edge subnet), no public host port for a
 * fronted Master, the edge container spec, replicas counted on the Master's side of a cd-ctrl.
 */
import { describe, it, expect, jest } from '@jest/globals';

jest.unstable_mockModule('../../src/services/appSettingsService.js', () => ({ resolveTraefikImage: async () => 'traefik:test', getSettings: async () => ({}), onSettingsChange: () => {} }));
const t = await import('../../src/ee/masterHa/haTopology.js');
const { buildHaproxyConfig } = await import('../../src/ee/masterHa/haproxyConfig.js');
const { applyHaStatic } = await import('../../src/ee/masterHa/haStatic.js');
const { buildEdgeSpec } = await import('../../src/ee/masterHa/edge.js');
const { parseStat } = await import('../../src/ee/masterHa/haAdmin.js');
const { portMappings } = await import('../../src/services/traefik/portBindings.js');
const { nonMasterMembers } = await import('../../src/services/traefik/networkLifecycle.js');
const { generateStaticConfig } = await import('../../src/services/traefik/staticConfigGenerator.js');
// the core reaches the module through its hooks (eeRegistry), as in the full edition
(await import('../../src/eeRegistry.js')).registerMasterHaHooks((await import('../../src/ee/masterHa/masterHaModule.js')).masterHa);

const HA = { masterTlsSource: 'CD_FILES', masterReplicas: 2, masterEdgeSubnet: '172.30.0.0/16' };
const EPS = [{ name: 'web', port: 80, transport: 'TCP' }, { name: 'websecure', port: 443, transport: 'TCP' }];

describe('topology', () => {
  it('active only with STATELESS Masters, ≥ 2 replicas and a known edge subnet', () => {
    expect(t.haActive(HA)).toBe(true);
    for (const off of [{ ...HA, masterTlsSource: 'TRAEFIK_ACME' }, { ...HA, masterReplicas: 1 }, { ...HA, masterEdgeSubnet: null }, null]) expect(t.haActive(off)).toBe(false);
  });
  it('replica 1 keeps the Master\'s name (every reference stays valid); the others are -r2…; edge and its network', () => {
    expect(t.replicaNames('traefik-main', 3)).toEqual(['traefik-main', 'traefik-main-r2', 'traefik-main-r3']);
    expect([t.serverName('traefik-main', 'traefik-main'), t.serverName('traefik-main', 'traefik-main-r2')]).toEqual(['r1', 'r2']);
    expect([t.edgeName('traefik-main'), t.edgeNetworkName('traefik-main')]).toEqual(['traefik-main-edge', 'cd-edge-main']);
    expect(['traefik-main', 'traefik-main-r2', 'traefik-main-rollback', 'traefik-main-errors', 'traefik-main-edge'].map((n) => t.isReplicaOf('traefik-main', n))).toEqual([true, true, false, false, false]);
  });
  it('the public entry points the edge publishes: the TCP ones (defaults when none declared)', () => {
    expect(t.publicEntryPoints({ httpPort: 80, httpsPort: 443, entryPoints: [...EPS, { name: 'dns', port: 53, transport: 'UDP' }] })).toEqual([{ name: 'web', port: 80 }, { name: 'websecure', port: 443 }]);
    expect(t.publicEntryPoints({ httpPort: 8080, httpsPort: 8443, entryPoints: [] })).toEqual([{ name: 'web', port: 8080 }, { name: 'websecure', port: 8443 }]);
  });
});

describe('edge HAProxy config', () => {
  const cfg = buildHaproxyConfig([{ name: 'web', port: 80 }, { name: 'websecure', port: 443 }], [{ server: 'r1', host: 'traefik-main' }, { server: 'r2', host: 'traefik-main-r2' }]);
  it('TCP passthrough: no TLS at the edge (no ssl / crt anywhere), one frontend per entry point', () => {
    expect(cfg).toContain('  mode tcp');
    expect(cfg).not.toMatch(/\bssl\b|\bcrt\b/);
    expect(cfg).toContain('frontend fe_websecure\n  bind :443\n  default_backend be_websecure');
  });
  it('round-robin over every replica, PROXY v2, /ping health on :8080, out after 2 failures, Docker re-resolution', () => {
    expect(cfg).toContain('  balance roundrobin');
    expect(cfg).toContain('  option httpchk GET /ping');
    expect(cfg).toContain('default-server check port 8080 inter 1s fall 2 rise 2 send-proxy-v2 resolvers docker init-addr last,libc,none');
    expect(cfg).toContain('  server r1 traefik-main:443\n  server r2 traefik-main-r2:443');
    expect(cfg).toContain('nameserver dns 127.0.0.11:53');
    expect(cfg).toContain('  retries 3\n  option redispatch'); // a dead replica's refused connection is retried elsewhere
    expect(cfg).toContain('stats socket /var/run/haproxy/admin.sock mode 600 level admin');
  });
});

describe('replicas\' static config and ports', () => {
  const master = { id: 'm', name: 'main', role: 'MASTER', parentId: null, containerName: 'traefik-main', dashboardPort: null, metricsPort: 9100, httpPort: 80, httpsPort: 443, dockerEnabled: false, dockerExposedByDefault: false, dockerNetwork: null, config: null,
    entryPoints: EPS.map((e) => ({ ...e, routingMode: e.name === 'web' ? 'HTTP' : 'HTTPS', proxyProtocol: false, forwardedHeaders: true, certResolver: null })), domains: [], children: [] };
  type S = { ping?: unknown; entryPoints: Record<string, { proxyProtocol?: { trustedIPs: string[] } }> };
  it('/ping on, PROXY protocol on every public entry point trusting ONLY the edge subnet (never every private range)', () => {
    const s = generateStaticConfig(master as never, HA as never) as S;
    expect(s.ping).toEqual({});
    expect([s.entryPoints.web.proxyProtocol, s.entryPoints.websecure.proxyProtocol]).toEqual([{ trustedIPs: ['172.30.0.0/16'] }, { trustedIPs: ['172.30.0.0/16'] }]);
  });
  it('core edition (no module) → the single Master, untouched', async () => {
    const reg = await import('../../src/eeRegistry.js');
    const hooks = reg.masterHaHooks();
    reg.registerMasterHaHooks(null);
    try {
      expect((generateStaticConfig(master as never, HA as never) as S).ping).toBeUndefined();
      expect(nonMasterMembers(['traefik-main', 'traefik-main-r2'], 'traefik-main')).toEqual(['traefik-main-r2']);
    } finally { reg.registerMasterHaHooks(hooks); }
  });
  it('HA off → unchanged (no ping, no PROXY protocol)', () => {
    const s = generateStaticConfig(master as never, { masterTlsSource: 'CD_FILES' } as never) as S;
    expect([s.ping, s.entryPoints.web.proxyProtocol]).toEqual([undefined, undefined]);
    expect(applyHaStatic({ entryPoints: {} }, { ...master, role: 'DISPATCHER' }, HA)).toEqual({ entryPoints: {} });
  });
  it('a fronted Master publishes NO public host port (the edge holds them) — only its metrics', () => {
    expect(portMappings({ ...master, haFronted: true }).map((m) => m.hostPort)).toEqual([9100]);
    expect(portMappings(master).map((m) => m.hostPort)).toEqual([80, 443, 9100]);
  });
});

describe('edge container and runtime', () => {
  it('spec: binds the public ports, read-only, every capability dropped but NET_BIND_SERVICE, on the edge network only', () => {
    const s = buildEdgeSpec('traefik-main', [{ name: 'web', port: 80 }, { name: 'websecure', port: 443 }]);
    expect(s.HostConfig?.PortBindings).toEqual({ '80/tcp': [{ HostPort: '80' }], '443/tcp': [{ HostPort: '443' }] });
    expect([s.HostConfig?.ReadonlyRootfs, s.HostConfig?.CapDrop, s.HostConfig?.CapAdd, s.HostConfig?.NetworkMode]).toEqual([true, ['ALL'], ['NET_BIND_SERVICE'], 'cd-edge-main']);
    expect(s.Image).toMatch(/^haproxy:\d+\.\d+\.\d+-alpine$/); // pinned
    expect(s.Labels?.['centraldispatch.edge.spec']).toMatch(/^[0-9a-f]{16}$/);
  });
  it('lot D3: an API running as 2000 → the edge keeps haproxy\'s uid in the API\'s group (no capability added); root API → as before', () => {
    const ports = [{ name: 'web', port: 80 }];
    const uid = jest.spyOn(process, 'getuid').mockReturnValue(2000); const gid = jest.spyOn(process, 'getgid').mockReturnValue(2000);
    const nonRoot = buildEdgeSpec('traefik-main', ports);
    uid.mockReturnValue(0); gid.mockReturnValue(0);
    const root = buildEdgeSpec('traefik-main', ports);
    uid.mockRestore(); gid.mockRestore();
    expect([nonRoot.User, nonRoot.HostConfig?.CapAdd]).toEqual(['99:2000', ['NET_BIND_SERVICE']]);
    expect([root.User, root.HostConfig?.CapAdd]).toEqual([undefined, ['NET_BIND_SERVICE']]);
    expect(nonRoot.Labels?.['centraldispatch.edge.spec']).not.toBe(root.Labels?.['centraldispatch.edge.spec']); // a drift → explicit edge-recreate
  });
  it('lot D3: the admin socket is 0660 (the API\'s group) only when asked — 0600 by default (the standby kit)', () => {
    expect(buildHaproxyConfig([{ name: 'web', port: 80 }], [], '660')).toContain('stats socket /var/run/haproxy/admin.sock mode 660 level admin');
    expect(buildHaproxyConfig([{ name: 'web', port: 80 }], [])).toContain('mode 600 level admin');
  });
  it('show stat → the replicas of the be_* backends (sessions, status)', () => {
    const csv = '# pxname,svname,qcur,qmax,scur,smax,slim,stot,bin,bout,dreq,dresp,ereq,econ,eresp,wretr,wredis,status\nfe_web,FRONTEND,,,1,1,,,,,,,,,,,,OPEN\nbe_web,r1,0,0,2,3,,,,,,,,,,,,UP\nbe_web,r2,0,0,0,1,,,,,,,,,,,,DRAIN\nbe_web,BACKEND,0,0,2,3,,,,,,,,,,,,UP\n';
    expect(parseStat(csv)).toEqual([{ backend: 'be_web', server: 'r1', sessions: 2, status: 'UP' }, { backend: 'be_web', server: 'r2', sessions: 0, status: 'DRAIN' }]);
  });
  it('replicas ride along with the Master on a cd-ctrl (it can be removed when only they remain)', () => {
    expect(nonMasterMembers(['traefik-main', 'traefik-main-r2', 'traefik-main-errors', 'traefik-apps'], 'traefik-main')).toEqual(['traefik-apps']);
  });
});
