// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Drop of the dead `Service.protocol` column — the scheme now lives ONLY on
 * each ServiceBackend junction (`junction.protocol`), which is what the Traefik
 * generator has always used to build `servers[].url`.
 *
 * Proves the four behaviours the removal must preserve:
 *  - legacy snapshots that still carry a service-level `protocol` restore
 *    without error (field ignored, junction scheme kept);
 *  - YAML export keeps the legacy `option: insecureTransport` flag, now derived
 *    from "at least one junction talks https";
 *  - JSON (standard) and CSV (full) exports still expose a service scheme,
 *    now the primary junction's;
 *  - JSON import accepts both the standard shape (`service.protocol`) and the
 *    full shape (`service.backends[]`) when deriving `insecureTransport`.
 *
 * Prisma is mocked; no database is touched.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import yaml from 'js-yaml';

type Backend = { port: number; protocol: string; weight: number | null; backend: { host: string; name: string } };
const junction = (host: string, port: number, protocol: string): Backend =>
  ({ port, protocol, weight: 1, backend: { host, name: host } });

const service = (name: string, backends: Backend[], loadBalancer = false, insecureSkipVerify = false) => ({
  id: `svc-${name}`, name, environment: null, tags: [], healthEndpoint: null,
  type: 'HTTP', loadBalancer, lbStrategy: loadBalancer ? 'ROUND_ROBIN' : null, insecureSkipVerify, backends,
});

const route = (subdomain: string, svc: ReturnType<typeof service> | null) => ({
  id: `route-${subdomain}`, name: subdomain, subdomain, serviceName: svc?.name ?? null,
  serviceUrl: 'http://legacy:1', pathPrefix: null, tlsEnabled: true, websocket: false,
  certResolver: null, service: svc,
});

const fixtureDomains = [{
  name: 'example.com', description: null, provider: 'MANUAL', certificateType: 'LETSENCRYPT',
  traefikId: null, traefik: null,
  routes: [
    route('secure', service('secure', [junction('10.0.0.1', 8443, 'https')], false, true)),
    route('mixed', service('mixed', [junction('10.0.0.2', 80, 'http'), junction('10.0.0.3', 8080, 'h2c')], true)),
    // https backend with a VALID cert (flag off) and a plain-http backend with the flag on:
    // the export must follow the flag, not the scheme.
    route('validcert', service('validcert', [junction('10.0.0.4', 443, 'https')])),
    route('plainskip', service('plainskip', [junction('10.0.0.5', 8080, 'http')], false, true)),
  ],
}];

const serviceCreate = jest.fn(async (args: { data: Record<string, unknown> }) => ({ id: 'svc-new', ...args.data }));
const fakePrisma = {
  domain: { findMany: jest.fn(async () => fixtureDomains) },
  service: { create: serviceCreate },
  backend: { create: jest.fn(async (args: { data: Record<string, unknown> }) => ({ id: 'be-new', ...args.data })) },
};

jest.unstable_mockModule('../src/config/database.js', () => ({ default: fakePrisma, prisma: fakePrisma }));
jest.unstable_mockModule('../src/services/snapshot/matching.js', () => ({
  findInstanceByName: async () => null,
  findDomainByName: async () => null,
  findBackendByHost: async () => null,
  findServiceByIdentity: async () => null,
  findRouteByIdentity: async () => null,
  findMiddlewarePresetByName: async () => null,
  sanitizeBackendName: (host: string) => host,
}));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({
  requirePermission: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));
const runYamlImport = jest.fn(async (_yaml: string) => ({ status: 200, body: { ok: true } }));
jest.unstable_mockModule('../src/routes/import/yamlImport.js', () => ({ runYamlImport }));

const { restoreService } = await import('../src/services/snapshot/recordRestorers.js');
const { serviceSkipsVerify, primaryScheme } = await import('../src/routes/import/exportShared.js');
const yamlExport = (await import('../src/routes/import/yamlExport.js')).default;
const jsonExport = (await import('../src/routes/import/jsonExport.js')).default;
const csvExport = (await import('../src/routes/import/csvExport.js')).default;
const jsonImport = (await import('../src/routes/import/jsonImport.js')).default;

const app = express();
app.use(express.json());
app.use(yamlExport);
app.use(jsonExport);
app.use(csvExport);
app.use(jsonImport);

/** YAML export body is commented per domain; strip comments before parsing. */
function parseExportYaml(body: string): Record<string, Record<string, unknown>> {
  const bare = body.split('\n').filter(l => !l.startsWith('#')).join('\n');
  return yaml.load(bare) as Record<string, Record<string, unknown>>;
}

beforeEach(() => {
  serviceCreate.mockClear();
  runYamlImport.mockClear();
});

describe('exportShared helpers', () => {
  it('derive the scheme from junctions only, and insecureTransport from the real flag', () => {
    expect(serviceSkipsVerify(service('a', [junction('h', 80, 'http')], false, true))).toBe(true);
    expect(serviceSkipsVerify(service('b', [junction('h', 443, 'https')]))).toBe(false);
    expect(serviceSkipsVerify(null)).toBe(false);
    expect(primaryScheme(service('c', [junction('h', 443, 'https'), junction('h', 80, 'http')]))).toBe('https');
    expect(primaryScheme(service('d', []))).toBe('');
  });
});

describe('legacy snapshot restore', () => {
  it('ignores the old service-level protocol and keeps the junction scheme', async () => {
    const ctx = {
      options: { dryRun: false, strategy: 'merge' },
      counter: { created: 0, skipped: 0, updated: 0, errors: 0 },
      ids: { domains: new Map<string, string>(), services: new Map<string, string>() },
    };
    const legacy = {
      name: 'vaultwarden', type: 'HTTP', protocol: 'https', loadBalancer: false,
      backends: [{ host: '10.0.0.9', port: 8443, protocol: 'https', weight: 1 }],
    };
    await expect(restoreService(legacy, ctx as never)).resolves.toBeUndefined();

    expect(serviceCreate).toHaveBeenCalledTimes(1);
    const data = serviceCreate.mock.calls[0][0].data as { backends: { create: Array<{ protocol: string }> } };
    expect(data).not.toHaveProperty('protocol');
    expect(data.backends.create[0].protocol).toBe('https');
    expect(ctx.counter.created).toBe(1);
    expect(ctx.ids.services.get('vaultwarden')).toBe('svc-new');
  });
});

describe('exports', () => {
  it('YAML standard sets insecureTransport from the real insecureSkipVerify flag, not the scheme', async () => {
    const res = await request(app).get('/yaml/export?detail=standard').expect(200);
    const entries = parseExportYaml(res.text);
    expect(entries.secure.option).toBe('insecureTransport');     // https + flag
    expect(entries.mixed.option).toBeUndefined();               // no flag
    expect(entries.validcert.option).toBeUndefined();           // https, valid cert, no flag
    expect(entries.plainskip.option).toBe('insecureTransport');  // http + flag (kept as-is)
  });

  it('JSON standard exposes the real flag so a round-trip can preserve it', async () => {
    const res = await request(app).get('/json/export?detail=standard').expect(200);
    const body = JSON.parse(res.text) as { domains: Array<{ routes: Array<{ service: { insecureSkipVerify: boolean } }> }> };
    expect(body.domains[0].routes.map(r => r.service.insecureSkipVerify)).toEqual([true, false, false, true]);
  });

  it('YAML full exposes the junction scheme and no service-level protocol for LB services', async () => {
    const res = await request(app).get('/yaml/export?detail=full').expect(200);
    const entries = parseExportYaml(res.text);
    const secure = entries.secure.service as Record<string, unknown>;
    expect(secure.protocol).toBe('https');
    expect(secure.port).toBe(8443);
    const mixed = entries.mixed.service as { protocol?: string; backends: Array<{ protocol: string }> };
    expect(mixed.protocol).toBeUndefined();
    expect(mixed.backends.map(b => b.protocol)).toEqual(['http', 'h2c']);
  });

  it('JSON standard exposes the primary junction scheme as service.protocol', async () => {
    const res = await request(app).get('/json/export?detail=standard').expect(200);
    const body = JSON.parse(res.text) as { domains: Array<{ routes: Array<{ service: { protocol: string } }> }> };
    expect(body.domains[0].routes[0].service.protocol).toBe('https');
    expect(body.domains[0].routes[1].service.protocol).toBe('http');
  });

  it('CSV full keeps the serviceProtocol column, fed by the primary junction', async () => {
    const res = await request(app).get('/csv/export?detail=full').expect(200);
    const [header, secure, mixed] = res.text.split('\n');
    const cols = header.split(',');
    const idx = cols.indexOf('serviceProtocol');
    expect(idx).toBeGreaterThan(-1);
    expect(secure.split(',')[idx]).toBe('https');
    expect(mixed.split(',')[idx]).toBe('http');
  });
});

describe('JSON import', () => {
  it('uses the real insecureSkipVerify flag when present, and the scheme heuristic only for legacy exports', async () => {
    const config = {
      domains: [{
        name: 'example.com',
        routes: [
          // current exports: the flag wins over the scheme
          { subdomain: 'flagon', serviceUrl: 'http://a:80', service: { protocol: 'http', insecureSkipVerify: true } },
          { subdomain: 'flagoff', serviceUrl: 'https://b:443', service: { protocol: 'https', insecureSkipVerify: false } },
          // legacy exports (no flag): scheme heuristic, unchanged behaviour
          { subdomain: 'std', serviceUrl: 'https://a:443', service: { protocol: 'https' } },
          { subdomain: 'full', serviceUrl: 'https://b:443', service: { backends: [{ protocol: 'http' }, { protocol: 'https' }] } },
          { subdomain: 'plain', serviceUrl: 'http://c:80', service: { protocol: 'http' } },
        ],
      }],
    };
    await request(app).post('/json').send({ config }).expect(200);

    expect(runYamlImport).toHaveBeenCalledTimes(1);
    const flat = yaml.load(runYamlImport.mock.calls[0][0]) as Record<string, { option?: string }>;
    expect(flat.flagon_example_com.option).toBe('insecureTransport');
    expect(flat.flagoff_example_com.option).toBeUndefined();
    expect(flat.std_example_com.option).toBe('insecureTransport');
    expect(flat.full_example_com.option).toBe('insecureTransport');
    expect(flat.plain_example_com.option).toBeUndefined();
  });
});
