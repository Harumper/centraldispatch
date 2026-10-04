// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * DEMO seed for screenshots (README placeholders: example data only).
 * Creates a believable topology on top of the EXISTING Master:
 *   2 dispatchers, 4 domains, 5 backends, 6 services (incl. a weighted LB), routes.
 * Only fictional names (example.test) and documentation IPs (192.0.2.0/24 — TEST-NET-1).
 * Refuses to run if domains/services already exist (never pollutes real data).
 * Run:    docker exec -w /app traefik-manager-api npx tsx scripts/seed-demo.ts
 * Undo:   docker exec -w /app traefik-manager-api npx tsx scripts/seed-demo.ts --undo
 */
import prisma from '../src/config/database.js';

const DEMO_TAG = 'demo-seed';

async function undo(): Promise<void> {
  await prisma.route.deleteMany({ where: { domain: { description: DEMO_TAG } } });
  await prisma.service.deleteMany({ where: { description: DEMO_TAG } });
  await prisma.backend.deleteMany({ where: { description: DEMO_TAG } });
  await prisma.domain.deleteMany({ where: { description: DEMO_TAG } });
  await prisma.entryPoint.deleteMany({ where: { description: DEMO_TAG } });
  await prisma.traefikInstance.deleteMany({ where: { description: DEMO_TAG } });
  console.log('[seed-demo] demo data removed');
}

async function main(): Promise<void> {
  if (process.argv.includes('--undo')) return undo();
  const [domainCount, serviceCount] = await Promise.all([prisma.domain.count(), prisma.service.count()]);
  if (domainCount > 0 || serviceCount > 0) {
    console.error(`[seed-demo] refusing: the database already holds ${domainCount} domain(s) / ${serviceCount} service(s)`);
    process.exit(1);
  }
  const master = await prisma.traefikInstance.findFirst({ where: { role: 'MASTER' } });
  if (!master) { console.error('[seed-demo] no Master instance — run the setup wizard first'); process.exit(1); }

  const disp = async (name: string, status: 'RUNNING' | 'STOPPED', x: number, waf = false) =>
    prisma.traefikInstance.create({ data: {
      name, description: DEMO_TAG, role: 'DISPATCHER', parentId: master.id, containerName: `traefik-${name}`,
      status, positionX: x, positionY: 160, metricsPort: null,
      wafEnabled: waf, wafMode: 'BLOCK', wafLevel: 'MEDIUM',
      config: { create: { staticConfig: {}, dynamicConfig: {}, entrypoints: [] } },
    } });
  const apps = await disp('apps', 'RUNNING', -220, true);
  const lab = await disp('lab', 'STOPPED', 220);

  const mkDomain = (data: Record<string, unknown>) => prisma.domain.create({ data: { description: DEMO_TAG, forceHttps: true, ...data } as never });
  const shop = await mkDomain({ name: 'shop.example.test', traefikId: master.id, certMode: 'DNS_WILDCARD', certificateType: 'LETSENCRYPT', certCheckStatus: 'OK', certIssuer: "Let's Encrypt", certHost: 'shop.example.test', certNotAfter: new Date(Date.now() + 71 * 86_400_000), wwwRedirect: 'WWW_TO_APEX', positionX: -300, positionY: 340 });
  const appd = await mkDomain({ name: 'app.example.test', traefikId: apps.id, certMode: 'DNS_WILDCARD', certificateType: 'LETSENCRYPT', certCheckStatus: 'OK', certIssuer: "Let's Encrypt", certHost: 'app.example.test', certNotAfter: new Date(Date.now() + 54 * 86_400_000), positionX: -100, positionY: 340 });
  const status = await mkDomain({ name: 'status.example.test', traefikId: master.id, certMode: 'HTTP_PER_HOST', certificateType: 'LETSENCRYPT', certCheckStatus: 'EXPIRING', certIssuer: "Let's Encrypt", certHost: 'status.example.test', certNotAfter: new Date(Date.now() + 9 * 86_400_000), positionX: 100, positionY: 340 });
  const lan = await mkDomain({ name: 'lab.example.test', traefikId: lab.id, certMode: 'DNS_WILDCARD', certificateType: 'LETSENCRYPT', provider: 'LOCAL', localCheckStatus: 'OK', localCheckedAt: new Date(), positionX: 300, positionY: 340 });

  const hosts: Array<[string, string, boolean]> = [
    ['web-01', '192.0.2.11', true], ['web-02', '192.0.2.12', true], ['api-01', '192.0.2.21', true],
    ['api-02', '192.0.2.22', false], ['nas', '192.0.2.40', true],
  ];
  const backends: Record<string, { id: string }> = {};
  for (const [name, host, reachable] of hosts) {
    backends[name] = await prisma.backend.create({ data: { name, host, description: DEMO_TAG, reachable, lastCheckedAt: new Date(), tags: ['demo'] } });
  }

  interface Svc { name: string; status: 'ONLINE' | 'OFFLINE' | 'UNKNOWN'; env?: string; lb?: boolean; junctions: Array<[string, number, number?]>; x: number }
  const svcDefs: Svc[] = [
    { name: 'storefront', status: 'ONLINE', env: 'production', junctions: [['web-01', 3000]], x: -300 },
    { name: 'checkout-api', status: 'ONLINE', env: 'production', lb: true, junctions: [['api-01', 8080, 3], ['api-02', 8080, 1]], x: -180 },
    { name: 'webapp', status: 'ONLINE', env: 'production', junctions: [['web-02', 8443]], x: -60 },
    { name: 'uptime-kuma', status: 'ONLINE', junctions: [['nas', 3001]], x: 60 },
    { name: 'grafana', status: 'OFFLINE', env: 'staging', junctions: [['api-02', 3030]], x: 180 },
    { name: 'files', status: 'UNKNOWN', junctions: [['nas', 8081]], x: 300 },
  ];
  const services: Record<string, { id: string }> = {};
  for (const d of svcDefs) {
    services[d.name] = await prisma.service.create({ data: {
      name: d.name, description: DEMO_TAG, status: d.status, environment: d.env,
      loadBalancer: !!d.lb, lbStrategy: d.lb ? 'WEIGHTED' : 'ROUND_ROBIN', lbHealthPath: d.lb ? '/healthz' : null,
      lastCheckedAt: new Date(), positionX: d.x, positionY: 520, tags: ['demo'],
      backends: { create: d.junctions.map(([b, port, weight]) => ({ backendId: backends[b].id, port, weight: weight ?? 1, protocol: port === 8443 ? 'https' : 'http' })) },
    } });
  }

  const route = (domainId: string, serviceName: string, sub: string, extra: Record<string, unknown> = {}) =>
    prisma.route.create({ data: { name: `${sub}.${serviceName}`, domainId, serviceId: services[serviceName].id, subdomain: sub, serviceUrl: `http://${serviceName}.internal`, serviceName, ...extra } as never });
  await route(shop.id, 'storefront', '@');
  await route(shop.id, 'checkout-api', 'api', { pathPrefix: '/v1', stripPrefix: true });
  await route(appd.id, 'webapp', '@', { websocket: true });
  await route(appd.id, 'grafana', 'grafana');
  await route(status.id, 'uptime-kuma', '@', { certResolver: 'letsencrypt-http' });
  await route(lan.id, 'files', 'files');

  console.log('[seed-demo] created: 2 dispatchers, 4 domains, 5 backends, 6 services, 6 routes (tag:', DEMO_TAG + ')');
}

main().then(() => process.exit(0)).catch((e) => { console.error('[seed-demo] failed:', e.message); process.exit(1); });
