// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Robustness lot — generation-level proofs:
 *  - dashboard: api.insecure only with a dashboardPort, and that port is
 *    published on 127.0.0.1 only (compose `ports` + Docker PortBindings);
 *  - HostRegexp rules are anchored (^…$) on the three generated sites, so
 *    `x.example.test.attacker.tld` no longer matches.
 */
import { describe, it, expect, jest, beforeAll } from '@jest/globals';

const created: Array<Record<string, unknown>> = [];
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ resolveTraefikImage: async () => 'traefik:test' }));
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({
  docker: {
    getImage: () => ({ inspect: async () => ({}) }),
    pull: async () => {},
    createContainer: async (cfg: Record<string, unknown>) => { created.push(cfg); return { id: 'c1', start: async () => {} }; },
    getNetwork: () => ({ inspect: async () => ({}) }),
  },
  connectContainerToNetwork: async () => {},
  ensureControlNetwork: async () => {},
  findContainerByName: async () => null,
  listNetworkContainerNames: async () => [],
  disconnectContainerFromNetwork: async () => {},
  removeNetworkIfExists: async () => {},
  controlNetworkName: (n: string) => `cd-ctrl-${n}`,
  isExternal: (n: string) => n.startsWith('cd-ext-'),
  LEGACY_FLAT_NETWORK: 'traefik_network',
  CONFIG_BASE_PATH: '/app/traefik-instances', HOST_CONFIG_PATH: '/data', HOST_CERTS_PATH: '/certs', TRAEFIK_IMAGE: 'traefik:test',
}));

type Compose = typeof import('../src/services/traefik/composeGenerator.js');
type Static = typeof import('../src/services/traefik/staticConfigGenerator.js');
type Dyn = typeof import('../src/services/traefik/dynamicConfigGenerator.js');
let compose: Compose; let staticGen: Static; let dyn: Dyn;
beforeAll(async () => {
  compose = await import('../src/services/traefik/composeGenerator.js');
  staticGen = await import('../src/services/traefik/staticConfigGenerator.js');
  dyn = await import('../src/services/traefik/dynamicConfigGenerator.js');
});

const base = {
  id: 'd1', name: 'edge', containerName: 'traefik-edge', role: 'DISPATCHER', parentId: null, httpPort: 80, httpsPort: 443,
  metricsPort: null, dockerEnabled: false, dockerNetwork: null, dockerExposedByDefault: false, config: null, entryPoints: [], domains: [], children: [],
};

describe('dashboard exposure', () => {
  it('no dashboardPort → api.insecure false, no 8080 published', async () => {
    const s = staticGen.generateStaticConfig({ ...base, dashboardPort: null } as never, null) as { api: { insecure: boolean } };
    expect(s.api.insecure).toBe(false);
    const c = await compose.generateDockerCompose({ ...base, dashboardPort: null } as never, '/cfg', {});
    const ports = (c.services['traefik-edge'] as { ports: string[] }).ports;
    expect(ports.some(p => p.endsWith(':8080'))).toBe(false);
  });

  it('dashboardPort → published on 127.0.0.1 only, in compose and in Docker PortBindings', async () => {
    const inst = { ...base, dashboardPort: 9000 };
    const s = staticGen.generateStaticConfig(inst as never, null) as { api: { insecure: boolean } };
    expect(s.api.insecure).toBe(true); // needed for :8080 to serve the dashboard at all
    const c = await compose.generateDockerCompose(inst as never, '/cfg', {});
    const ports = (c.services['traefik-edge'] as { ports: string[] }).ports;
    expect(ports).toContain('127.0.0.1:9000:8080');
    expect(ports.filter(p => p.includes('8080'))).toEqual(['127.0.0.1:9000:8080']);

    await compose.createContainer(inst as never, '/cfg', {}, ['cd-ctrl-edge']);
    const host = created[0].HostConfig as { PortBindings: Record<string, Array<{ HostIp?: string; HostPort: string }>> };
    expect(host.PortBindings['8080/tcp']).toEqual([{ HostIp: '127.0.0.1', HostPort: '9000' }]);
    expect(host.PortBindings['80/tcp']).toEqual([{ HostPort: '80' }]); // other ports unchanged
  });
});

describe('HostRegexp anchoring', () => {
  const svc = { lbStrategy: 'ROUND_ROBIN', lbPassHostHeader: true, lbStickySessions: false, lbCookieName: null, lbHealthCheck: false, lbHealthPath: null, lbHealthInterval: '10s', lbHealthTimeout: '3s', healthCheckMethod: 'TCP', insecureSkipVerify: false, backends: [{ port: 80, protocol: 'http', weight: null, backend: { host: '10.0.0.5' } }] };
  const route = { id: 'aaaaaaaa-1', name: 'wild', type: 'HTTP', subdomain: '*', pathPrefix: null, serviceUrl: '', tlsEnabled: true, certResolver: 'letsencrypt', priority: 0, stripPrefix: false, passHostHeader: true, websocket: false, responseTimeout: 0, middlewares: [], customHeaders: null, ipWhitelist: [], basicAuth: null, service: svc };
  const eps = [{ name: 'web', port: 80, transport: 'TCP', routingMode: 'HTTP' }, { name: 'websecure', port: 443, transport: 'TCP', routingMode: 'HTTPS' }];
  const domain = { name: 'example.test', certificateType: 'LETSENCRYPT', wwwRedirect: 'NONE', forceHttps: true, wildcardSans: [], localCertificate: null, routes: [route] };
  const regexOf = (rule: string) => new RegExp(/HostRegexp\(`([^`]+)`\)/.exec(rule)![1]);

  it('route wildcard on a standalone dispatcher', () => {
    const http = (dyn.generateDynamicConfig({ role: 'DISPATCHER', parentId: null, children: [], entryPoints: eps, domains: [domain] } as never, { globalSettings: null }) as { http: { routers: Record<string, { rule: string }> } }).http;
    const rule = http.routers['router-wild-aaaaaaaa'].rule;
    expect(rule).toBe('HostRegexp(`^[a-z0-9.-]+[.]example[.]test$`)');
    expect(regexOf(rule).test('api.example.test')).toBe(true);
    expect(regexOf(rule).test('api.example.test.attacker.tld')).toBe(false);
    expect(regexOf(rule).test('evilexample.test')).toBe(false);
  });

  it('master wildcard + redirect wildcard routers', () => {
    const master = { role: 'MASTER', parentId: null, entryPoints: eps, domains: [], children: [{ name: 'beta', containerName: 'traefik-beta', wafEnabled: false, wafContainerName: null, wafPort: 8080, entryPoints: [{ routingMode: 'HTTP', port: 80 }], domains: [domain] }] };
    const http = (dyn.generateDynamicConfig(master as never, { globalSettings: null }) as { http: { routers: Record<string, { rule: string }> } }).http;
    for (const name of ['router-example-test-wildcard', 'redirect-example-test-wildcard']) {
      const rule = http.routers[name].rule;
      expect(rule.startsWith('HostRegexp(`^[a-z0-9.-]+[.]example[.]test$`)')).toBe(true);
      expect(regexOf(rule).test('www.example.test')).toBe(true);
      expect(regexOf(rule).test('www.example.test.attacker.tld')).toBe(false);
    }
  });
});
