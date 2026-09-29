/**
 * ACME modes — frozen generation baseline.
 *
 * Snapshotted on the code BEFORE Lot A1 (per-domain cert mode). Every ACME lot
 * (A1 model, A2 second resolver, A3 conditional wildcard/per-host) must keep the
 * DNS_WILDCARD default producing EXACTLY this static + dynamic output for the
 * existing kind of deployment: a Master with two dispatchers (wildcard SANs,
 * www redirect, forceHttps opt-out, lan-only zone) and a standalone dispatcher.
 * Regenerate deliberately with UPDATE_ACME_BASELINE=1 (and explain why in the commit).
 */
const svc = (host: string, port = 8080) => ({
  lbStrategy: 'ROUND_ROBIN', lbPassHostHeader: true, lbStickySessions: false, lbCookieName: null, lbHealthCheck: false, lbHealthPath: null,
  lbHealthInterval: '10s', lbHealthTimeout: '3s', healthCheckMethod: 'TCP', insecureSkipVerify: false, archivedAt: null,
  backends: [{ port, protocol: 'http', weight: null, backend: { host } }],
});
const route = (id: string, name: string, subdomain: string, host: string, over: Record<string, unknown> = {}) => ({
  id, name, type: 'HTTP', subdomain, pathPrefix: null, serviceUrl: '', tlsEnabled: true, certResolver: 'letsencrypt', priority: 0,
  stripPrefix: false, passHostHeader: true, websocket: false, responseTimeout: 0, middlewares: [], customHeaders: null, ipWhitelist: [], basicAuth: null,
  service: svc(host), ...over,
});
const domain = (name: string, routes: unknown[], over: Record<string, unknown> = {}) => ({
  name, certificateType: 'LETSENCRYPT', wwwRedirect: 'NONE', forceHttps: true, wildcardSans: [], localCertificate: null, disableLanOnly: false, routes, ...over,
});

export const HTTP_EPS = [
  { name: 'web', port: 80, transport: 'TCP', routingMode: 'HTTP', proxyProtocol: false, forwardedHeaders: true, certResolver: null },
  { name: 'websecure', port: 443, transport: 'TCP', routingMode: 'HTTPS', proxyProtocol: false, forwardedHeaders: true, certResolver: 'letsencrypt' },
];

export const GLOBAL_SETTINGS = {
  acmeEmail: 'ops@example.test', acmeServer: 'https://acme-v02.api.letsencrypt.org/directory', acmeChallengeType: 'DNS',
  dnsProvider: 'OVH', dnsDelayBeforeCheck: 30, dnsResolvers: ['8.8.8.8:53', '1.1.1.1:53'], lanRanges: ['10.0.60.0/24'],
};

export const MASTER = {
  name: 'master', role: 'MASTER', parentId: null, dashboardPort: null, metricsPort: 8082, httpPort: 80, httpsPort: 443,
  dockerEnabled: false, dockerExposedByDefault: false, dockerNetwork: null, entryPoints: HTTP_EPS, config: { acmeEmail: null, acmeStorage: null },
  domains: [domain('own.example.test', [route('11111111-1111-4111-8111-111111111111', 'own', '@', '10.0.0.10')])],
  children: [
    { name: 'lab', containerName: 'traefik-lab', wafEnabled: false, wafContainerName: null, wafPort: 8080, entryPoints: [{ routingMode: 'HTTP', port: 80 }],
      domains: [
        domain('lab.example.test', [route('22222222-2222-4222-8222-222222222222', 'pve', 'pve', '10.0.0.20'), route('33333333-3333-4333-8333-333333333333', 'api', 'api.phd', '10.0.0.21')],
          { wildcardSans: ['*.phd.lab.example.test'] }),
        domain('shop.example.test', [route('44444444-4444-4444-8444-444444444444', 'www', 'www', '10.0.0.30')], { wwwRedirect: 'APEX_TO_WWW' }),
      ] },
    { name: 'edge', containerName: 'traefik-edge', wafEnabled: true, wafContainerName: 'waf-edge', wafPort: 8080, entryPoints: [{ routingMode: 'HTTP', port: 80 }],
      domains: [domain('plain.example.test', [route('55555555-5555-4555-8555-555555555555', 'app', 'app', '10.0.0.40')], { forceHttps: false })] },
  ],
};

export const STANDALONE = {
  name: 'solo', role: 'DISPATCHER', parentId: null, dashboardPort: 8080, metricsPort: null, httpPort: 8085, httpsPort: 8443,
  dockerEnabled: false, dockerExposedByDefault: false, dockerNetwork: null, entryPoints: HTTP_EPS, config: null, children: [],
  domains: [domain('solo.example.test', [
    route('66666666-6666-4666-8666-666666666666', 'root', '@', '10.0.1.10'),
    route('77777777-7777-4777-8777-777777777777', 'grafana', 'grafana', '10.0.1.11', { middlewares: ['rate-limit'] }),
    route('88888888-8888-4888-8888-888888888888', 'any', '*', '10.0.1.12'),
  ])],
};

export const MIDDLEWARE_PRESETS = { 'rate-limit': { rateLimit: { average: 10, burst: 20, period: '1s' } } };
/** lab.example.test is resolved internally (Technitium zone) → lan-only on the Master. */
export const LOCAL_ZONES = new Set(['lab.example.test']);

export const BASELINE_CASES = [
  { name: 'master', instance: MASTER },
  { name: 'standalone', instance: STANDALONE },
] as const;
