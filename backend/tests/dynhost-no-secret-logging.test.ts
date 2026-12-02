// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * SÉCU — POST /dynhost/domain/:domainId used to console.log the whole request
 * body (provider username / password / API token in clear text) into the
 * container logs. Pins: nothing written to console contains the secret values,
 * while the request still succeeds and the credentials are still encrypted.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const created: Array<Record<string, unknown>> = [];
const fakePrisma = {
  domain: { findUnique: async () => ({ id: 'dom-1', name: 'lab.example.test', dnsCredentialId: null }), updateMany: async () => ({ count: 0 }) },
  dynHostConfig: {
    findUnique: async () => null,
    create: async (args: { data: Record<string, unknown> }) => { created.push(args.data); return { id: 'dh-1', ...args.data, domain: { id: 'dom-1', name: 'lab.example.test', dnsCredentialId: null } }; },
  },
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: fakePrisma, prisma: fakePrisma }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({
  logAudit: async () => {}, AuditAction: { CREATE: 'CREATE', UPDATE: 'UPDATE', DELETE: 'DELETE' }, AuditCategory: { DOMAIN: 'DOMAIN' },
}));
jest.unstable_mockModule('../src/services/dynhostService.js', () => ({
  getPublicIp: async () => '203.0.113.7',
  checkAndUpdateConfig: async () => ({}),
  encryptCredentials: (u: string, p: string) => ({ username: `enc:${u}`, password: `enc:${p}` }),
}));
jest.unstable_mockModule('../src/services/schedulerService.js', () => ({ getSchedulerStatus: () => ({}) }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({
  requirePermission: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const router = (await import('../src/routes/dynhost.js')).default;
const app = express();
app.use(express.json());
app.use('/dynhost', router);

const USERNAME = 'ovh-user-XYZ';
const PASSWORD = 'S3cr3t-T0ken-9f8e7d';

beforeEach(() => { created.length = 0; });

describe('POST /dynhost/domain/:domainId', () => {
  it('never writes the credentials to the console, still stores them encrypted', async () => {
    const logged: string[] = [];
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map(m =>
      jest.spyOn(console, m).mockImplementation((...args: unknown[]) => { logged.push(args.map(String).join(' ')); })
    );
    try {
      const res = await request(app).post('/dynhost/domain/dom-1')
        .send({ provider: 'OVH', hostname: 'home.lab.example.test', username: USERNAME, password: PASSWORD, enabled: true, checkInterval: 300 })
        .expect(200);

      const all = logged.join('\n');
      expect(all).not.toContain(USERNAME);
      expect(all).not.toContain(PASSWORD);
      expect(all).toContain('provider=OVH');
      expect(all).toContain('hostname=home.lab.example.test');
      expect(all).toContain('credentials=provided');

      expect(created[0]).toMatchObject({ username: `enc:${USERNAME}`, password: `enc:${PASSWORD}`, provider: 'OVH' });
      expect(res.body).toMatchObject({ username: '********', password: '********', hasCredentials: true });
      expect(JSON.stringify(res.body)).not.toContain(PASSWORD);
    } finally {
      spies.forEach(s => s.mockRestore());
    }
  });
});
