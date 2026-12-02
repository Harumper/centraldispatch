// SPDX-License-Identifier: AGPL-3.0-or-later
/** V-clarté — emailFrom accepts "Name <address>", the phantom WEBHOOK type is gone, manual user creation defaults useKeycloakRole to true. */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const created: Record<string, unknown>[] = [];
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { user: {
  findUnique: async () => null, findFirst: async () => null, count: async () => 0,
  create: async ({ data }: { data: Record<string, unknown> }) => { created.push(data); return { id: 'u1', ...data }; },
} } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({
  requirePermission: () => (req: { session?: unknown }, _s: unknown, next: () => void) => { (req as { session: unknown }).session = { user: { email: 'admin@x' } }; next(); },
  getEffectiveRole: async () => 'ADMIN', accessSummary: async () => ({ role: 'ADMIN', permissions: [], scoped: false }), getPermissionsForRole: () => [], getAllRoles: () => [], getRoleInfo: () => null,
}));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: {}, AuditCategory: {} }));
const { CreateChannelSchema, NotificationChannelTypeSchema, isEmailOrNamedEmail } = await import('../src/schemas/notification.js');
const usersRoutes = (await import('../src/routes/users/users.js')).default;
const app = express(); app.use(express.json()); app.use('/users', usersRoutes);

const base = { name: 'ops', type: 'EMAIL', smtpHost: 'smtp.x', emailTo: ['a@b.fr'] };

describe('emailFrom', () => {
  it('accepts a bare address and "Name <address>", refuses garbage', () => {
    expect(CreateChannelSchema.safeParse({ ...base, emailFrom: 'alerts@ex.com' }).success).toBe(true);
    expect(CreateChannelSchema.safeParse({ ...base, emailFrom: 'CentralDispatch <alerts@ex.com>' }).success).toBe(true);
    expect(CreateChannelSchema.safeParse({ ...base, emailFrom: '"Ops Team" <alerts@ex.com>' }).success).toBe(true);
    expect(CreateChannelSchema.safeParse({ ...base, emailFrom: 'pas un email' }).success).toBe(false);
    expect(CreateChannelSchema.safeParse({ ...base, emailFrom: 'Name <not-an-address>' }).success).toBe(false);
    expect(isEmailOrNamedEmail('<a@b.fr>')).toBe(false); // empty display name is not the named form
  });
});

describe('channel types', () => {
  it('WEBHOOK is no longer accepted by the schema (only the three implemented types)', () => {
    expect(NotificationChannelTypeSchema.options).toEqual(['EMAIL', 'DISCORD', 'SIGNAL']);
    expect(CreateChannelSchema.safeParse({ name: 'w', type: 'WEBHOOK' }).success).toBe(false);
  });
});

describe('manual user creation', () => {
  it('defaults useKeycloakRole to true (same as SSO provisioning); explicit false still honoured', async () => {
    process.env.KEYCLOAK_ENABLED = 'true'; // SSO pre-approval needs Keycloak on (Lot A)
    await request(app).post('/users').send({ provider: 'sso', email: 'a@ex.com' }).expect(201);
    expect(created[0]).toMatchObject({ email: 'a@ex.com', useKeycloakRole: true, status: 'ACTIVE', role: 'VIEWER' });
    await request(app).post('/users').send({ provider: 'sso', email: 'b@ex.com', useKeycloakRole: false }).expect(201);
    expect(created[1]).toMatchObject({ useKeycloakRole: false });
  });
});
