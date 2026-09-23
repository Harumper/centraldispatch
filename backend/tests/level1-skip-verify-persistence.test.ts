/**
 * Level-1 backend encryption (https + insecureSkipVerify) — persistence off the
 * form path. Before this fix the flag was silently dropped by snapshot restore
 * and by YAML/JSON import, and export derived it from the backend scheme.
 *
 *  - restore: a snapshot carrying insecureSkipVerify + lb* comes back identical;
 *    a legacy snapshot without them leaves the fields undefined (Prisma defaults).
 *  - YAML import: `option: insecureTransport` → service created with the flag.
 *  - round-trip: YAML export (real flag) → YAML import keeps the exact flag per
 *    service, whatever the backend scheme.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type Backend = { port: number; protocol: string; weight: number | null; backend: { host: string; name: string } };
const junction = (host: string, port: number, protocol: string): Backend =>
  ({ port, protocol, weight: 1, backend: { host, name: host } });
const service = (name: string, backends: Backend[], insecureSkipVerify: boolean) => ({
  id: `svc-${name}`, name, environment: null, tags: [], healthEndpoint: null,
  type: 'HTTP', loadBalancer: false, lbStrategy: null, insecureSkipVerify, backends,
});
const route = (subdomain: string, svc: ReturnType<typeof service>, serviceUrl: string) => ({
  id: `route-${subdomain}`, name: subdomain, subdomain, serviceName: svc.name, serviceUrl,
  pathPrefix: null, tlsEnabled: true, websocket: false, certResolver: null, service: svc,
});

// Four services covering flag × scheme.
const fixtureDomains = [{
  name: 'example.com', description: null, provider: 'MANUAL', certificateType: 'LETSENCRYPT',
  traefikId: null, traefik: null,
  routes: [
    route('pve', service('pve', [junction('10.0.0.50', 8006, 'https')], true), 'https://10.0.0.50:8006'),
    route('vault', service('vault', [junction('10.0.0.60', 8200, 'https')], false), 'https://10.0.0.60:8200'),
    route('plainskip', service('plainskip', [junction('10.0.0.90', 8080, 'http')], true), 'http://10.0.0.90:8080'),
    route('plain', service('plain', [junction('10.0.0.91', 80, 'http')], false), 'http://10.0.0.91:80'),
  ],
}];

const serviceCreate = jest.fn(async (args: { data: Record<string, unknown> }) => ({ id: `svc-${String(args.data.name)}`, ...args.data }));
const fakePrisma = {
  domain: {
    findMany: jest.fn(async () => fixtureDomains),
    findUnique: jest.fn(async () => ({ id: 'dom-1', name: 'example.com' })),
  },
  service: { create: serviceCreate },
  backend: { create: jest.fn(async (args: { data: Record<string, unknown> }) => ({ id: `be-${String(args.data.host)}`, ...args.data })) },
  route: {
    findFirst: jest.fn(async () => null),
    create: jest.fn(async (args: { data: Record<string, unknown> }) => ({ id: 'route-new', ...args.data })),
  },
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: fakePrisma, prisma: fakePrisma }));
jest.unstable_mockModule('../src/services/snapshot/matching.js', () => ({
  findInstanceByName: async () => null, findDomainByName: async () => null, findBackendByHost: async () => null,
  findServiceByIdentity: async () => null, findRouteByIdentity: async () => null, findMiddlewarePresetByName: async () => null,
  sanitizeBackendName: (host: string) => host,
}));
jest.unstable_mockModule('../src/services/dnsService.js', () => ({ default: { isLocalDomain: () => false, setupLocalDomain: async () => {} } }));
jest.unstable_mockModule('../src/services/certificateService.js', () => ({ default: { generateCertificate: async () => {} } }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({
  logAudit: async () => {}, AuditAction: { CREATE: 'CREATE' }, AuditCategory: { SYSTEM: 'SYSTEM' },
}));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({
  requirePermission: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const { restoreService } = await import('../src/services/snapshot/recordRestorers.js');
const { runYamlImport } = await import('../src/routes/import/yamlImport.js');
const yamlExport = (await import('../src/routes/import/yamlExport.js')).default;

const app = express();
app.use(yamlExport);

const ctx = () => ({
  options: { dryRun: false, strategy: 'merge' },
  counter: { created: 0, skipped: 0, updated: 0, errors: 0 },
  ids: { domains: new Map<string, string>(), services: new Map<string, string>() },
});
const createdData = (i: number) => serviceCreate.mock.calls[i][0].data;

beforeEach(() => { serviceCreate.mockClear(); });

describe('snapshot restore', () => {
  it('restores insecureSkipVerify and every lb* field exactly as captured', async () => {
    const snap = {
      name: 'pve', type: 'HTTP', loadBalancer: true, lbStrategy: 'WEIGHTED', lbStickySessions: true, lbCookieName: 'pve_sticky',
      lbHealthCheck: false, lbHealthPath: '/health', lbHealthInterval: '30s', lbHealthTimeout: '5s', lbPassHostHeader: false,
      insecureSkipVerify: true,
      backends: [{ host: '10.0.0.50', port: 8006, protocol: 'https', weight: 2 }],
    };
    await restoreService(snap, ctx() as never);

    expect(createdData(0)).toMatchObject({
      name: 'pve', loadBalancer: true, lbStrategy: 'WEIGHTED', lbStickySessions: true, lbCookieName: 'pve_sticky',
      lbHealthCheck: false, lbHealthPath: '/health', lbHealthInterval: '30s', lbHealthTimeout: '5s', lbPassHostHeader: false,
      insecureSkipVerify: true,
      backends: { create: [{ port: 8006, protocol: 'https', weight: 2 }] },
    });
  });

  it('legacy snapshot without those fields → left undefined so Prisma applies its defaults', async () => {
    await restoreService({ name: 'old', type: 'HTTP', protocol: 'https', backends: [{ host: '10.0.0.9', port: 8443, protocol: 'https' }] }, ctx() as never);
    const data = createdData(0);
    expect(data).not.toHaveProperty('protocol');
    for (const k of ['insecureSkipVerify', 'lbStrategy', 'lbHealthCheck', 'lbPassHostHeader']) expect(data[k]).toBeUndefined();
  });
});

describe('YAML import', () => {
  it('`option: insecureTransport` creates the service with insecureSkipVerify=true, its absence with false', async () => {
    const out = await runYamlImport([
      'pve:', '  domain: pve.example.com', '  target: https://10.0.0.50:8006', '  option: insecureTransport',
      'vault:', '  domain: vault.example.com', '  target: https://10.0.0.60:8200',
    ].join('\n'), undefined, false, 'u1');
    expect(out.status).toBe(200);
    expect(serviceCreate).toHaveBeenCalledTimes(2);
    expect(createdData(0)).toMatchObject({ name: 'pve', insecureSkipVerify: true, backends: { create: [{ port: 8006, protocol: 'https' }] } });
    expect(createdData(1)).toMatchObject({ name: 'vault', insecureSkipVerify: false });
  });
});

describe('round-trip export → import', () => {
  it('keeps the real flag per service, independent of the backend scheme', async () => {
    const res = await request(app).get('/yaml/export?detail=standard').expect(200);
    const out = await runYamlImport(res.text, undefined, false, 'u1');
    expect(out.status).toBe(200);

    const flags = Object.fromEntries(serviceCreate.mock.calls.map(c => [String(c[0].data.name), c[0].data.insecureSkipVerify]));
    expect(flags).toEqual({ pve: true, vault: false, plainskip: true, plain: false });
  });
});
