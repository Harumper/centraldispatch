/**
 * Lot 5 — the Dispatcher cran in the generated configs (pure): a domain terminated by its
 * Dispatcher is passed through by SNI at the Master (no HTTP router, no certificate there; its :80
 * handed to the Dispatcher above the files-mode ACME router), and the Dispatcher terminates on its
 * own :443 behind PROXY protocol with its L7 (lan-only, forceHttps, www, branded errors) and the TLS
 * of its custody. A WAF child, a standalone dispatcher or a Master domain keep the old behaviour.
 */
import { describe, it, expect, afterEach, jest } from '@jest/globals';
import { generateDynamicConfig } from '../src/services/traefik/dynamicConfigGenerator.js';
import { generateStaticConfig } from '../src/services/traefik/staticConfigGenerator.js';
import { lanOnlyPolicy } from '../src/services/traefik/lanOnly.js';
import { applyFileTls, ACME_ROUTER_PRIORITY } from '../src/services/certSocle/master/fileTls.js';
import { applyDispatcherTls } from '../src/services/traefik/dispatcherTls/dispatcherDynamic.js';
import { instanceBinds } from '../src/services/traefik/instanceMounts.js';
import { registerCertBrokerHooks } from '../src/eeRegistry.js';
import { MASTER, GLOBAL_SETTINGS, MIDDLEWARE_PRESETS, LOCAL_ZONES, HTTP_EPS } from './fixtures/acmeBaseline.js';

type Cfg = { http: { routers: Record<string, any>; services: Record<string, any>; middlewares: Record<string, any> }; tcp?: any; tls?: any };
const lanOnly = lanOnlyPolicy(GLOBAL_SETTINGS as never, LOCAL_ZONES);
const dyn = (instance: unknown) => generateDynamicConfig(instance as never, { globalSettings: GLOBAL_SETTINGS, middlewarePresets: MIDDLEWARE_PRESETS, lanOnly } as never) as unknown as Cfg;
const lab = MASTER.children[0];
const terminated = (over: Record<string, unknown> = {}) => ({ ...lab.domains[0], tlsTermination: 'DISPATCHER', ...over });
const masterWith = (domainOver: Record<string, unknown> = {}, childOver: Record<string, unknown> = {}) =>
  ({ ...MASTER, children: [{ ...lab, ...childOver, domains: [terminated(domainOver), lab.domains[1]] }, MASTER.children[1]] });
/** The lab dispatcher itself, as buildConfigs loads it (behind the Master, its error-page parent). */
const dispatcher = (domainOver: Record<string, unknown> = {}) => ({
  ...lab, id: 'lab-id', role: 'DISPATCHER', parentId: 'master-id', parent: { containerName: 'traefik-master' }, children: [],
  dashboardPort: null, metricsPort: null, httpPort: 80, httpsPort: 443, dockerEnabled: false, dockerExposedByDefault: false, dockerNetwork: null,
  config: null, entryPoints: [], domains: [terminated(domainOver), { ...lab.domains[1], wwwRedirect: 'APEX_TO_WWW' }],
});

afterEach(() => { registerCertBrokerHooks(null); delete process.env.DELEGATION_ENABLED; });

describe('Master: SNI passthrough for a Dispatcher-terminated domain', () => {
  const cfg = dyn(masterWith());
  it('no HTTP router nor certificate for the domain on the Master; a TCP passthrough router instead', () => {
    expect(cfg.http.routers['router-lab-example-test-root']).toBeUndefined();
    expect(cfg.http.routers['router-lab-example-test-wildcard']).toBeUndefined();
    expect(cfg.http.routers['redirect-lab-example-test-root']).toBeUndefined();
    expect(cfg.tcp.routers['tcp-lab-example-test-sni']).toEqual({
      rule: 'HostSNI(`lab.example.test`) || HostSNIRegexp(`^[a-z0-9.-]+[.]lab[.]example[.]test$`)',
      service: 'tcp-dispatcher-traefik-lab', entryPoints: ['websecure'], tls: { passthrough: true },
    });
  });
  it('the stream goes to the Dispatcher :443 wrapped in PROXY protocol v2', () => {
    expect(cfg.tcp.services['tcp-dispatcher-traefik-lab']).toEqual({ loadBalancer: { servers: [{ address: 'traefik-lab:443' }], serversTransport: 'cd-proxy-v2' } });
    expect(cfg.tcp.serversTransports['cd-proxy-v2']).toEqual({ proxyProtocol: { version: 2 } });
  });
  it('SNI isolation: the sibling domain of the same Dispatcher is still terminated by the Master', () => {
    expect(cfg.http.routers['router-shop-example-test-root'].tls.certResolver).toBe('letsencrypt');
  });
  it(':80 of the domain is handed to the Dispatcher as is, above the ACME router, without the Master error pages', () => {
    const r = cfg.http.routers['dispatch-lab-example-test-http'];
    expect(r).toMatchObject({ rule: 'Host(`lab.example.test`) || HostRegexp(`^[a-z0-9.-]+[.]lab[.]example[.]test$`)', service: 'service-dispatcher-traefik-lab', entryPoints: ['web'] });
    expect(r.priority).toBeGreaterThan(ACME_ROUTER_PRIORITY);
    expect(r.middlewares ?? []).toEqual([]);
  });
  it('files mode keeps the passthrough (no resolver to strip from it)', () => {
    const files = applyFileTls(structuredClone(cfg) as never, ['web'], 3000) as unknown as Cfg;
    expect(files.tcp.routers['tcp-lab-example-test-sni'].tls).toEqual({ passthrough: true });
    expect(files.http.routers['dispatch-lab-example-test-http'].priority).toBeGreaterThan(files.http.routers['cd-acme-challenge'].priority);
  });
  it('SNI isolation: a Master-terminated domain declared UNDER a passthrough domain is carved out of its wildcard (TLS and :80)', () => {
    const nested = { ...lab.domains[1], name: 'shop.lab.example.test' }; // Master-terminated, nested under lab.example.test
    const c = dyn({ ...MASTER, children: [{ ...lab, domains: [terminated(), nested] }, MASTER.children[1]] });
    const carve = (fn: string) => ` && !(${fn}(\`shop.lab.example.test\`) || ${fn}Regexp(\`^[a-z0-9.-]+[.]shop[.]lab[.]example[.]test$\`))`;
    expect(c.tcp.routers['tcp-lab-example-test-sni'].rule).toBe(`(HostSNI(\`lab.example.test\`) || HostSNIRegexp(\`^[a-z0-9.-]+[.]lab[.]example[.]test$\`))${carve('HostSNI')}`);
    expect(c.http.routers['dispatch-lab-example-test-http'].rule).toBe(`(Host(\`lab.example.test\`) || HostRegexp(\`^[a-z0-9.-]+[.]lab[.]example[.]test$\`))${carve('Host')}`);
    expect(c.http.routers['router-shop-lab-example-test-root'].tls).toBeDefined(); // still terminated by the Master
  });
  it('a lookalike (adispa-style suffix without a dot) is never captured: the regexp requires a label boundary', () => {
    const rule = dyn(masterWith()).tcp.routers['tcp-lab-example-test-sni'].rule as string;
    expect(new RegExp(rule.match(/HostSNIRegexp\(`(.+?)`\)/)![1]).test('evillab.example.test')).toBe(false);
    expect(new RegExp(rule.match(/HostSNIRegexp\(`(.+?)`\)/)![1]).test('pve.lab.example.test')).toBe(true);
  });
  it('behind a WAF or without a certificate the Master keeps terminating (a passthrough would bypass the WAF)', () => {
    expect(dyn(masterWith({}, { wafEnabled: true, wafContainerName: 'waf-lab' })).http.routers['router-lab-example-test-root']).toBeDefined();
    expect(dyn(masterWith({ certificateType: 'NONE' })).tcp?.routers?.['tcp-lab-example-test-sni']).toBeUndefined();
  });
});

describe('Dispatcher: terminates on its own :443', () => {
  it('HTTP-01 isolated (no broker): TLS router on websecure, lan-only kept, redirect on web excluding ACME', () => {
    const cfg = dyn(dispatcher());
    const r = cfg.http.routers['router-pve-22222222'];
    expect(r).toMatchObject({ rule: 'Host(`pve.lab.example.test`)', entryPoints: ['websecure'], tls: { certResolver: 'letsencrypt-http' } });
    expect(r.middlewares).toContain('lan-only'); // the real client arrives through PROXY protocol
    expect(cfg.http.routers['redirect-router-pve-22222222']).toMatchObject({ entryPoints: ['web'], middlewares: ['redirect-to-https'] });
    expect(cfg.http.routers['redirect-router-pve-22222222'].rule).toContain('!PathPrefix(`/.well-known/acme-challenge/`)');
  });
  it('the sibling Master-terminated domain stays plain HTTP behind the Master', () => {
    const r = dyn(dispatcher()).http.routers['router-www-44444444'];
    expect(r.entryPoints).toEqual(['web']);
    expect(r.tls).toBeUndefined();
  });
  it('broker available (Pro hook + module on): one wildcard certificate over DNS-01 through cd-broker', () => {
    registerCertBrokerHooks({ dispatcherEnv: async () => [] }); process.env.DELEGATION_ENABLED = 'true';
    expect(dyn(dispatcher()).http.routers['router-pve-22222222'].tls).toEqual({ certResolver: 'cd-broker', domains: [{ main: 'lab.example.test', sans: ['*.lab.example.test', '*.phd.lab.example.test'] }] });
  });
  it('CENTRAL custody: tls {} + tls.certificates of its own /certs only', () => {
    const inst = dispatcher({ dispatcherCustody: 'CENTRAL' });
    const cfg = applyDispatcherTls(dyn(inst), inst as never, [{ names: ['lab.example.test', '*.lab.example.test'], certFile: '/certs/lab.example.test-abc.crt', keyFile: '/certs/lab.example.test-abc.key' }]);
    expect(cfg.http.routers['router-pve-22222222'].tls).toEqual({});
    expect(cfg.tls).toEqual({ certificates: [{ certFile: '/certs/lab.example.test-abc.crt', keyFile: '/certs/lab.example.test-abc.key' }] });
  });
  it('branded errors move with the TLS: cd-errors on its HTTPS content routers, an HTTPS catch-all without resolver', () => {
    const inst = dispatcher();
    const cfg = applyDispatcherTls(dyn(inst), inst as never, []);
    expect(cfg.http.routers['router-pve-22222222'].middlewares).toContain('cd-errors');
    expect(cfg.http.routers['redirect-router-pve-22222222'].middlewares).not.toContain('cd-errors');
    expect(cfg.http.routers['cd-catch-all-https']).toMatchObject({ entryPoints: ['websecure'], tls: {} });
  });
  it('the www redirect of a terminated domain gets an HTTPS router with the Dispatcher TLS', () => {
    const inst = { ...dispatcher(), domains: [terminated({ wwwRedirect: 'APEX_TO_WWW' })] };
    const cfg = applyDispatcherTls(dyn(inst), inst as never, []);
    expect(cfg.http.routers['redirect-www-lab-example-test-https']).toMatchObject({ entryPoints: ['websecure'], tls: { certResolver: 'letsencrypt-http' } });
  });
  it('a standalone dispatcher ignores the field (it already terminates everything)', () => {
    const solo = { ...dispatcher(), parentId: null, parent: null, entryPoints: HTTP_EPS };
    expect(dyn(solo).http.routers['router-pve-22222222'].tls).toEqual({ certResolver: 'letsencrypt' });
  });
});

describe('Dispatcher static config and mounts', () => {
  it(':443 with PROXY protocol from private ranges, its own resolvers on the socle ACME directory (staging by default, the Master on staging too)', () => {
    const s = generateStaticConfig(dispatcher() as never, { ...GLOBAL_SETTINGS, acmeServer: 'https://acme-staging-v02.api.letsencrypt.org/directory' } as never) as any;
    expect(s.entryPoints.websecure).toMatchObject({ address: ':443', proxyProtocol: { trustedIPs: ['127.0.0.1/32', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'] } });
    expect(s.certificatesResolvers['letsencrypt-http'].acme).toMatchObject({ email: 'ops@example.test', caServer: 'https://acme-staging-v02.api.letsencrypt.org/directory', httpChallenge: { entryPoint: 'web' }, storage: '/letsencrypt/acme-http.json' });
    expect(s.certificatesResolvers.letsencrypt).toBeUndefined(); // never the Master's DNS resolver, never a DNS credential
  });
  it('lot C2: the Master issuing from production → the Dispatcher too, never STAGING (the directory guard)', () => {
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    const s = generateStaticConfig(dispatcher() as never, { ...GLOBAL_SETTINGS, acmeServer: 'https://acme-v02.api.letsencrypt.org/directory' } as never) as any;
    expect(s.certificatesResolvers['letsencrypt-http'].acme.caServer).toBe('https://acme-v02.api.letsencrypt.org/directory');
    err.mockRestore();
  });
  it('broker: a cd-broker DNS-01 resolver with the httpreq provider', () => {
    registerCertBrokerHooks({ dispatcherEnv: async () => [] }); process.env.DELEGATION_ENABLED = 'true';
    const s = generateStaticConfig(dispatcher() as never, GLOBAL_SETTINGS as never) as any;
    expect(s.certificatesResolvers['cd-broker'].acme).toMatchObject({ storage: '/letsencrypt/acme-broker.json', dnsChallenge: { provider: 'httpreq' } });
    expect(s.certificatesResolvers['letsencrypt-http']).toBeUndefined();
  });
  it('CENTRAL needs no resolver; a non-terminating internal dispatcher is unchanged (no :443)', () => {
    const central = generateStaticConfig(dispatcher({ dispatcherCustody: 'CENTRAL' }) as never, GLOBAL_SETTINGS as never) as any;
    expect(central.certificatesResolvers).toBeUndefined();
    const plain = generateStaticConfig({ ...dispatcher(), domains: [lab.domains[1]] } as never, GLOBAL_SETTINGS as never) as any;
    expect(plain.entryPoints.websecure).toBeUndefined();
  });
  it('C4-like: a terminating Dispatcher mounts ITS OWN certificate directory only, never the root', () => {
    const binds = instanceBinds(dispatcher() as never, '/data/traefik-lab', null);
    expect(binds.filter((b) => b.includes(':/certs'))).toEqual([expect.stringMatching(/\/dispatchers\/traefik-lab:\/certs:ro$/)]);
    expect(instanceBinds({ ...dispatcher(), domains: [lab.domains[1]] } as never, '/data/traefik-lab', null).some((b) => b.includes(':/certs'))).toBe(false);
    expect(instanceBinds({ role: 'MASTER' }, '/data/traefik-master', null).filter((b) => b.includes(':/certs'))).toEqual([expect.stringMatching(/\/cd:\/certs\/cd:ro$/)]); // the Master never sees a Dispatcher's keys
  });
});
