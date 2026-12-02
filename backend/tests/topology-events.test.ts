// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Topology events (SSE Lot 1): the write filter (topology models, write ops, timestamp-only
 * updates ignored), coalescing, the SSE route (connected comment, topology events, heartbeat,
 * permission, cleanup on disconnect), and — against a real database when TOPOLOGY_DB_URL is set —
 * the Prisma extension firing for a plain write AND for a write inside an interactive transaction.
 */
import { describe, it, expect, jest } from '@jest/globals';
import http from 'node:http';
import express from 'express';
import request from 'supertest';

const guard = { allow: true };
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({
  requirePermission: () => (_r: unknown, res: { status: (c: number) => { json: (b: unknown) => void } }, next: () => void) => (guard.allow ? next() : res.status(403).json({ error: 'forbidden' })),
}));

const { isTopologyWrite, TopologyEmitter, topologyEvents, TIMESTAMP_ONLY_FIELDS } = await import('../src/services/topologyEvents.js');
const { createEventsRouter } = await import('../src/routes/traefik/events.js');

describe('isTopologyWrite', () => {
  it('writes on topology models count; reads and other models do not', () => {
    expect(isTopologyWrite('Domain', 'create', { data: { name: 'a.fr' } })).toBe(true);
    expect(isTopologyWrite('Route', 'delete', { where: { id: 'x' } })).toBe(true);
    expect(isTopologyWrite('ServiceBackend', 'createMany', { data: [] })).toBe(true);
    expect(isTopologyWrite('EntryPoint', 'upsert', { where: {}, create: {}, update: { updatedAt: new Date() } })).toBe(true);
    expect(isTopologyWrite('Domain', 'findMany', {})).toBe(false);
    expect(isTopologyWrite('User', 'update', { data: { role: 'ADMIN' } })).toBe(false);
    expect(isTopologyWrite('ContainerUpdateLog', 'create', { data: {} })).toBe(false);
    expect(isTopologyWrite(undefined, 'create', {})).toBe(false);
  });
  it('timestamp-only updates are ignored (sweeps), substantive fields are not', () => {
    expect(isTopologyWrite('Backend', 'updateMany', { data: { lastCheckedAt: new Date() } })).toBe(false);
    expect(isTopologyWrite('Service', 'update', { data: { lastCheckedAt: new Date(), updatedAt: new Date() } })).toBe(false);
    expect(isTopologyWrite('Domain', 'update', { data: { localCheckedAt: new Date(), certCheckedAt: new Date() } })).toBe(false);
    expect(isTopologyWrite('Backend', 'update', { data: { lastCheckedAt: new Date(), reachable: false } })).toBe(true);
    expect(isTopologyWrite('Service', 'update', { data: { status: 'OFFLINE' } })).toBe(true);
    expect(isTopologyWrite('Domain', 'update', { data: { certCheckStatus: 'EXPIRING', certNotAfter: new Date() } })).toBe(true);
    expect(isTopologyWrite('Service', 'update', { data: { archivedAt: new Date() } })).toBe(true); // archive = topology
    expect(isTopologyWrite('TraefikInstance', 'update', { data: {} })).toBe(false);
    expect(TIMESTAMP_ONLY_FIELDS.has('certNotAfter')).toBe(false);
  });
});

describe('TopologyEmitter coalescing', () => {
  it('N touches within the window → ONE event with sorted unique models and the write count', async () => {
    const em = new TopologyEmitter(20);
    const events: unknown[] = [];
    em.onTopology(e => events.push(e));
    for (const m of ['Domain', 'Route', 'Domain', 'Service', 'Route']) em.touch(m);
    expect(events).toHaveLength(0);
    await new Promise(r => setTimeout(r, 40));
    expect(events).toEqual([expect.objectContaining({ models: ['Domain', 'Route', 'Service'], writes: 5 })]);
    em.touch('Backend');
    em.flush();
    expect(events).toHaveLength(2);
    expect((events[1] as { models: string[] }).models).toEqual(['Backend']);
    em.flush(); // nothing pending → nothing emitted
    expect(events).toHaveLength(2);
  });
});

/** Open the SSE stream and collect chunks for `ms` milliseconds (supertest cannot read an open stream). */
function readStream(server: http.Server, path: string, ms: number, between?: () => void): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const { port } = server.address() as { port: number };
    const req = http.get({ host: '127.0.0.1', port, path }, (res) => {
      let body = '';
      res.on('data', (c: Buffer) => { body += c.toString('utf8'); });
      setTimeout(() => between?.(), 10);
      setTimeout(() => { req.destroy(); resolve({ status: res.statusCode ?? 0, headers: res.headers, body }); }, ms);
    });
    req.on('error', (e) => { if ((e as NodeJS.ErrnoException).code !== 'ECONNRESET') reject(e); });
  });
}

describe('GET /traefik/events (SSE)', () => {
  it('streams a connected comment, topology events and heartbeats; releases the listener on disconnect; 403 without permission', async () => {
    const em = new TopologyEmitter(10);
    const app = express();
    app.use('/traefik', createEventsRouter({ emitter: em, heartbeatMs: 30 }));
    const server = app.listen(0);
    try {
      const out = await readStream(server, '/traefik/events', 150, () => { em.touch('Domain'); em.touch('Route'); });
      expect(out.status).toBe(200);
      expect(out.headers['content-type']).toMatch(/text\/event-stream/);
      expect(out.headers['x-accel-buffering']).toBe('no');
      expect(out.body).toMatch(/^: connected /);
      expect(out.body).toMatch(/event: topology\ndata: \{"models":\["Domain","Route"\],"writes":2,"at":\d+\}\n\n/);
      expect(out.body.match(/: ping\n\n/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
      await new Promise(r => setTimeout(r, 20));
      expect(em.listenerCount('topology')).toBe(0);

      guard.allow = false;
      await request(app).get('/traefik/events').expect(403);
      guard.allow = true;
    } finally {
      server.close();
    }
  });
});

// Real database: run with TOPOLOGY_DB_URL=postgresql://… (dev stack); skipped elsewhere (CI has no Postgres service).
const dbUrl = process.env.TOPOLOGY_DB_URL;
(dbUrl ? describe : describe.skip)('Prisma extension against a real database', () => {
  it('emits for a plain write and for a write inside an interactive $transaction; a timestamp-only update stays silent', async () => {
    process.env.DATABASE_URL = dbUrl;
    const prisma = (await import('../src/config/database.js')).default;
    const seen: string[][] = [];
    const off = topologyEvents.onTopology(e => seen.push(e.models));
    const name = `topology-events-test-${Date.now()}.invalid`;
    try {
      const created = await prisma.domain.create({ data: { name } });
      topologyEvents.flush();
      expect(seen.pop()).toEqual(['Domain']);

      await prisma.domain.update({ where: { id: created.id }, data: { certCheckedAt: new Date() } });
      topologyEvents.flush();
      expect(seen).toHaveLength(0);

      await prisma.$transaction(async (tx) => {
        await tx.domain.update({ where: { id: created.id }, data: { certCheckStatus: 'EXPIRING' } });
      });
      topologyEvents.flush();
      expect(seen.pop()).toEqual(['Domain']);

      const read = await prisma.domain.findUnique({ where: { id: created.id } });
      expect(read?.certCheckStatus).toBe('EXPIRING');
    } finally {
      await prisma.domain.deleteMany({ where: { name } });
      topologyEvents.flush();
      off();
      await prisma.$disconnect();
    }
  });
});
