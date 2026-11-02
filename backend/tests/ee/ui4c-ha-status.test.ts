/**
 * Lot UI-4c — the Master HA state over HTTP (read only) and the explicit edge recreate: HA off → the
 * state says so and the edge's admin socket is never asked; on → per Master its edge (state, drift),
 * its replicas (state, the edge's view), its standby hosts; a rolling under way in this process shows;
 * the edge recreate is an ADMIN's (403 ADMIN_ONLY), refused while HA is off (409), never automatic.
 * Docker and HAProxy are recorded, not touched.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const db = { replicas: 1, subnet: null as string | null, source: 'CD_FILES' };
let role = 'ADMIN';
const calls: string[] = [];
jest.unstable_mockModule('../../src/config/database.js', () => ({ default: {
  appSettings: { findUnique: async () => ({ masterTlsSource: db.source, masterReplicas: db.replicas, masterEdgeSubnet: db.subnet }) },
  traefikInstance: {
    findMany: async () => [{ id: 'm1', name: 'master', containerName: 'traefik-master', httpPort: 80, httpsPort: 443, entryPoints: [] }],
    findFirst: async ({ where }: { where: { id: string } }) => (where.id === '11111111-1111-4111-8111-111111111111' ? { id: where.id, name: 'master', containerName: 'traefik-master', httpPort: 80, httpsPort: 443, entryPoints: [] } : null),
  },
} }));
jest.unstable_mockModule('../../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_q: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role, status: 'ACTIVE' }) }));
jest.unstable_mockModule('../../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { UPDATE: 'UPDATE' }, AuditCategory: { SYSTEM: 'SYSTEM' } }));
jest.unstable_mockModule('../../src/services/traefik/dockerClient.js', () => ({ findContainerByName: async (n: string) => (n.endsWith('-r3') ? null : { State: 'running' }), docker: {}, CONFIG_BASE_PATH: '/tmp/none' }));
jest.unstable_mockModule('../../src/ee/masterHa/edge.js', () => ({
  edgeAdminSocket: (m: string) => `/tmp/${m}.sock`, edgeDrift: async () => 'image differs (haproxy:3.0.11 → haproxy:3.0.12-alpine)',
  recreateEdge: async (m: string, ports: unknown[], replicas: string[]) => { calls.push(`recreate:${m}:${replicas.join(',')}:${ports.length}`); },
}));
jest.unstable_mockModule('../../src/ee/masterHa/haAdmin.js', () => ({
  serverStats: async (_s: string, server: string) => { calls.push(`stat:${server}`); return [{ backend: 'websecure', server, sessions: 0, status: 'UP' }]; },
  setServerState: async () => {}, setServerAddr: async () => {}, waitServer: async () => true,
}));
jest.unstable_mockModule('../../src/ee/masterHa/replicas.js', () => ({ pingsInside: async () => true, edgeIp: async () => null, cloneReplica: async () => {}, removeReplica: async () => {} }));
jest.unstable_mockModule('../../src/ee/masterHa/standby/standbyService.js', () => ({ listStandby: async () => [{ id: 's1', name: 'standby-b', masterId: 'm1', consumerId: 'k9', lastSyncAt: null, lastError: null, consumer: { revokedAt: null, agentVersion: '1.4.0', agentHost: 'host-b', lastUsedAt: null } }] }));
jest.unstable_mockModule('../../src/ee/agent/agentRegistry.js', () => ({ isOnline: () => true, cut: () => {} }));

const { haRouter } = await import('../../src/ee/masterHa/haRoutes.js');
const { haSwap } = await import('../../src/ee/masterHa/rolling.js');
const app = express(); app.use(express.json()); app.use('/api/master-ha', haRouter);
const MASTER = '11111111-1111-4111-8111-111111111111';

beforeEach(() => { Object.assign(db, { replicas: 1, subnet: null, source: 'CD_FILES' }); role = 'ADMIN'; calls.length = 0; });

describe('lot UI-4c — the HA state', () => {
  it('HA off: said, one replica (the Master), no edge drift, the edge\'s admin socket never asked', async () => {
    const r = await request(app).get('/api/master-ha/status').expect(200);
    expect(r.body).toMatchObject({ active: false, masterReplicas: 1, rolling: null });
    expect(r.body.masters[0].replicas.map((x: { name: string }) => x.name)).toEqual(['traefik-master']);
    expect(r.body.masters[0].edge.drift).toBeNull();
    expect(calls).toEqual([]);
  });
  it('HA on: the edge (state, drift), every replica (state, the edge\'s view), the standby host', async () => {
    Object.assign(db, { replicas: 3, subnet: '172.30.0.0/24' });
    const m = (await request(app).get('/api/master-ha/status').expect(200)).body.masters[0];
    expect(m.edge).toEqual({ name: 'traefik-master-edge', state: 'running', drift: 'image differs (haproxy:3.0.11 → haproxy:3.0.12-alpine)' });
    expect(m.replicas).toEqual([
      { name: 'traefik-master', server: 'r1', state: 'running', edge: ['UP'] },
      { name: 'traefik-master-r2', server: 'r2', state: 'running', edge: ['UP'] },
      { name: 'traefik-master-r3', server: 'r3', state: 'absent', edge: ['UP'] },
    ]);
    expect(m.standby).toEqual([expect.objectContaining({ name: 'standby-b', online: true, agentVersion: '1.4.0', host: 'host-b' })]);
  });
  it('a rolling under way in this process shows, then clears', async () => {
    Object.assign(db, { replicas: 2, subnet: '172.30.0.0/24' });
    let release!: () => void;
    const swapping = haSwap({ role: 'MASTER', containerName: 'traefik-master' }, () => {}, () => new Promise<void>((r) => { release = r; }));
    await new Promise((r) => setTimeout(r, 30));
    expect((await request(app).get('/api/master-ha/status')).body.rolling).toMatchObject({ master: 'traefik-master' });
    release(); await swapping;
    expect((await request(app).get('/api/master-ha/status')).body.rolling).toBeNull();
  });
});

describe('lot UI-4c — the explicit edge recreate', () => {
  it('any other role → 403 ADMIN_ONLY; HA off → 409; nothing recreated', async () => {
    role = 'OPERATOR';
    expect((await request(app).post('/api/master-ha/edge-recreate').send({ masterId: MASTER }).expect(403)).body.code).toBe('ADMIN_ONLY');
    role = 'ADMIN';
    expect((await request(app).post('/api/master-ha/edge-recreate').send({ masterId: MASTER }).expect(409)).body.code).toBe('HA_OFF');
    expect(calls.filter((c) => c.startsWith('recreate'))).toEqual([]);
  });
  it('an admin, HA on → the edge recreated with the Master\'s ports and replicas; the state comes back', async () => {
    Object.assign(db, { replicas: 2, subnet: '172.30.0.0/24' });
    const r = await request(app).post('/api/master-ha/edge-recreate').send({ masterId: MASTER }).expect(200);
    expect(calls).toContain('recreate:traefik-master:traefik-master,traefik-master-r2:2');
    expect(r.body.active).toBe(true);
    await request(app).post('/api/master-ha/edge-recreate').send({ masterId: '22222222-2222-4222-8222-222222222222' }).expect(404);
  });
});
