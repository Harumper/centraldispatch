// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle (lot 1) — HTTP-01 served by CD: GET /.well-known/acme-challenge/<token>
 * answers the key authorization of an order CD is running (text/plain), and the same plain 404
 * for an unknown, expired or malformed token. The port stores 15-min entries and removes them.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const rows = new Map<string, { token: string; keyAuthorization: string; expiresAt: Date }>();
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { acmeHttpChallenge: {
  findUnique: async ({ where }: { where: { token: string } }) => rows.get(where.token) ?? null,
  upsert: async ({ where, create }: { where: { token: string }; create: { token: string; keyAuthorization: string; expiresAt: Date } }) => { rows.set(where.token, create); return create; },
  deleteMany: async ({ where }: { where: { OR: Array<{ token?: string; expiresAt?: { lt: Date } }> } }) => {
    for (const [k, v] of rows) if (where.OR.some((c) => c.token === k || (c.expiresAt && v.expiresAt < c.expiresAt.lt))) rows.delete(k);
  },
} } }));
const { prismaHttp01Port, HTTP01_TTL_MS } = await import('../src/services/certSocle/http01.js');
const { default: route } = await import('../src/routes/acmeChallenge.js');
const { ACME_MOUNTS } = await import('../src/routeTable.js');
const app = express();
for (const m of ACME_MOUNTS) app.use(m.prefix, m.router);

const TOKEN = 'Ab3_-xY9Ab3_-xY9Ab3_-xY9';
beforeEach(() => rows.clear());

describe('HTTP-01 served by CD', () => {
  it('mounted at the root /.well-known/acme-challenge (the path ACME servers call), not under /api', () => {
    expect(ACME_MOUNTS).toEqual([{ prefix: '/.well-known/acme-challenge', router: route }]);
  });
  it('a token of a running order → its key authorization, text/plain', async () => {
    await prismaHttp01Port().put(TOKEN, `${TOKEN}.thumbprint`);
    const r = await request(app).get(`/.well-known/acme-challenge/${TOKEN}`).expect(200);
    expect([r.text, r.headers['content-type']]).toEqual([`${TOKEN}.thumbprint`, expect.stringMatching(/^text\/plain/)]);
  });
  it('unknown, expired or malformed → the same plain 404', async () => {
    const past = new Date(Date.now() - HTTP01_TTL_MS - 1000);
    await prismaHttp01Port(() => past).put('Expired_token_0123456789', 'old');
    for (const t of ['Unknown_token_0123456789', 'Expired_token_0123456789', 'short', '..%2F..%2Fetc']) {
      const r = await request(app).get(`/.well-known/acme-challenge/${t}`);
      expect([t, r.status, r.text]).toEqual([t, 404, 'Not found']);
    }
  });
  it('remove() drops the token (and any expired leftover); a malformed token is refused at put()', async () => {
    const port = prismaHttp01Port();
    await port.put(TOKEN, 'ka');
    await port.remove(TOKEN);
    await request(app).get(`/.well-known/acme-challenge/${TOKEN}`).expect(404);
    await expect(port.put('bad token', 'x')).rejects.toThrow(/invalid ACME token/);
  });
});
