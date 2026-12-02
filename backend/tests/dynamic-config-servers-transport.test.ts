// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Generator — level-1 backend encryption (https + insecureSkipVerify).
 * Pins the five cases proven during the recon, on an in-memory dispatcher:
 *  A https + skip  → url https://  + serversTransport insecure-skip-verify
 *  B https, no skip → url https://  and NO serversTransport (documented: valid cert expected)
 *  C http + https mixed, skip → transport on the whole service
 *  D h2c           → url h2c://
 *  E http + skip   → transport attached (no effect for Traefik, but generated)
 * and the shared `serversTransports.insecure-skip-verify` entry emitted exactly once.
 */
import { describe, it, expect } from '@jest/globals';
import { generateDynamicConfig, INSECURE_TRANSPORT_NAME } from '../src/services/traefik/dynamicConfigGenerator.js';

const svc = (over: Record<string, unknown>) => ({
  lbStrategy: 'ROUND_ROBIN', lbPassHostHeader: true, lbStickySessions: false, lbCookieName: null,
  lbHealthCheck: true, lbHealthPath: null, lbHealthInterval: '10s', lbHealthTimeout: '3s', healthCheckMethod: 'TCP',
  insecureSkipVerify: false, ...over,
});
const route = (id: string, name: string, service: unknown) => ({
  id, name, type: 'HTTP', subdomain: name, pathPrefix: null, serviceUrl: '', tlsEnabled: true, certResolver: 'letsencrypt',
  priority: 0, stripPrefix: false, passHostHeader: true, websocket: false, responseTimeout: 0, middlewares: [],
  customHeaders: null, ipWhitelist: [], basicAuth: null, service,
});
const be = (host: string, port: number, protocol: string, weight: number | null = null) => ({ port, protocol, weight, backend: { host } });

function generate(routes: unknown[]) {
  const instance = {
    role: 'DISPATCHER', parentId: 'master-id', children: [],
    entryPoints: [{ name: 'web', port: 80, transport: 'TCP', routingMode: 'HTTP' }, { name: 'websecure', port: 443, transport: 'TCP', routingMode: 'HTTPS' }],
    domains: [{ name: 'lab.example.test', certificateType: 'LETSENCRYPT', wwwRedirect: null, forceHttps: true, wildcardSans: [], localCertificate: null, routes }],
  };
  const cfg = generateDynamicConfig(instance as never, { globalSettings: null }) as {
    http: { services: Record<string, { loadBalancer: { servers: Array<{ url: string; weight?: number }>; serversTransport?: string } }>; serversTransports?: Record<string, unknown> };
  };
  return cfg.http;
}

describe('serversTransport generation', () => {
  const http = generate([
    route('aaaaaaaa-1', 'proxmox', svc({ insecureSkipVerify: true, backends: [be('10.0.0.50', 8006, 'https')] })),
    route('bbbbbbbb-2', 'vault', svc({ backends: [be('10.0.0.60', 8200, 'https')] })),
    route('cccccccc-3', 'mixed', svc({ insecureSkipVerify: true, lbStrategy: 'WEIGHTED', backends: [be('10.0.0.70', 80, 'http', 1), be('10.0.0.71', 443, 'https', 3)] })),
    route('dddddddd-4', 'grpc', svc({ backends: [be('10.0.0.80', 50051, 'h2c')] })),
    route('eeeeeeee-5', 'plain', svc({ insecureSkipVerify: true, backends: [be('10.0.0.90', 8080, 'http')] })),
  ]);
  const lb = (name: string) => http.services[name].loadBalancer;

  it('A: https + skip → https:// url and the insecure transport', () => {
    expect(lb('service-proxmox-aaaaaaaa')).toMatchObject({ servers: [{ url: 'https://10.0.0.50:8006' }], serversTransport: INSECURE_TRANSPORT_NAME });
  });
  it('B: https without skip → https:// url and NO transport (a valid cert is expected)', () => {
    expect(lb('service-vault-bbbbbbbb').servers).toEqual([{ url: 'https://10.0.0.60:8200' }]);
    expect(lb('service-vault-bbbbbbbb').serversTransport).toBeUndefined();
  });
  it('C: mixed http + https with skip → transport on the whole service, weights kept', () => {
    expect(lb('service-mixed-cccccccc')).toMatchObject({
      servers: [{ url: 'http://10.0.0.70:80', weight: 1 }, { url: 'https://10.0.0.71:443', weight: 3 }],
      serversTransport: INSECURE_TRANSPORT_NAME,
    });
  });
  it('D: h2c → h2c:// url', () => {
    expect(lb('service-grpc-dddddddd').servers).toEqual([{ url: 'h2c://10.0.0.80:50051' }]);
    expect(lb('service-grpc-dddddddd').serversTransport).toBeUndefined();
  });
  it('E: http + skip → transport attached (no-op for Traefik, but generated)', () => {
    expect(lb('service-plain-eeeeeeee')).toMatchObject({ servers: [{ url: 'http://10.0.0.90:8080' }], serversTransport: INSECURE_TRANSPORT_NAME });
  });
  it('emits the shared insecure-skip-verify transport exactly once', () => {
    expect(http.serversTransports).toEqual({ [INSECURE_TRANSPORT_NAME]: { insecureSkipVerify: true } });
  });
  it('emits no serversTransports section when no service skips verification', () => {
    const none = generate([route('bbbbbbbb-2', 'vault', svc({ backends: [be('10.0.0.60', 8200, 'https')] }))]);
    expect(none.serversTransports).toBeUndefined();
  });
});
