// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * V-fix — (1) the available notification events are DERIVED from the Prisma enum: none missing, the
 * S4 LOCAL_DNS_* ones under "Local DNS"; (2) user emails are lower-cased on manual create and on
 * Keycloak sync so "User@Ex.com" then SSO "user@ex.com" is ONE row; (3) email HTML is escaped.
 */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { NotificationEvent } from '@prisma/client';

type Row = Record<string, unknown> & { id: string; email: string; keycloakId?: string | null };
const rows: Row[] = [];
const matches = (r: Row, w: Record<string, unknown>): boolean => Object.entries(w).every(([k, v]) => r[k] === v);
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  user: {
    findUnique: async ({ where }: { where: Record<string, unknown> }) => rows.find(r => matches(r, where)) ?? null,
    findFirst: async ({ where }: { where: { OR: Record<string, unknown>[] } }) => rows.find(r => where.OR.some(w => matches(r, w))) ?? null,
    count: async () => rows.length,
    create: async ({ data }: { data: Record<string, unknown> }) => { const r = { id: `u${rows.length + 1}`, ...data } as Row; rows.push(r); return r; },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => { const r = rows.find(x => x.id === where.id)!; Object.assign(r, { ...data, loginCount: 1 }); return r; },
  },
} }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({
  requirePermission: () => (req: { session?: unknown }, _s: unknown, next: () => void) => { (req as { session: unknown }).session = { user: { email: 'admin@x' } }; next(); },
  getEffectiveRole: async () => 'ADMIN', accessSummary: async () => ({ role: 'ADMIN', permissions: [], scoped: false }), getPermissionsForRole: () => [], getAllRoles: () => [], getRoleInfo: () => null, PERMISSIONS: {}, ROLE_HIERARCHY: {},
}));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: {}, AuditCategory: {} }));

const { getAvailableEvents } = await import('../src/services/notification/channelHelpers.js');
const { formatHtmlMessage, escapeHtml } = await import('../src/services/notification/emailSender.js');
const { syncUserFromKeycloak } = await import('../src/routes/auth/keycloak.js');
const usersRoutes = (await import('../src/routes/users/users.js')).default;
const app = express(); app.use(express.json()); app.use('/users', usersRoutes);

describe('bug 1 — available events derive from the enum', () => {
  it('lists EVERY NotificationEvent value with a label and a category; LOCAL_DNS_* under "Local DNS"', () => {
    const events = getAvailableEvents();
    expect(events.map(e => e.value).sort()).toEqual(Object.values(NotificationEvent).sort());
    for (const e of events) { expect(e.label.length).toBeGreaterThan(0); expect(e.category.length).toBeGreaterThan(0); expect(e.category).not.toBe('Other'); }
    const local = events.filter(e => e.category === 'Local DNS').map(e => e.value).sort();
    expect(local).toEqual(['LOCAL_DNS_BLOCKER_MISSING', 'LOCAL_DNS_DOWN', 'LOCAL_DNS_LEAK']);
  });
});

describe('bug 2 — email normalization', () => {
  it('manual create stores lower-case; SSO login with another case matches the same row (no duplicate)', async () => {
    process.env.KEYCLOAK_ENABLED = 'true'; // SSO pre-approval needs Keycloak on (Lot A)
    const created = await request(app).post('/users').send({ provider: 'sso', email: 'User@Ex.com', name: 'U', role: 'OPERATOR' }).expect(201);
    expect(created.body.email).toBe('user@ex.com');
    expect(rows).toHaveLength(1);
    // Lot B: linking the pre-approved row requires the IdP to vouch for the email
    const { user } = await syncUserFromKeycloak({ sub: 'kc-1', email: 'USER@EX.COM', email_verified: true, name: 'U' } as never, { access_token: 'a.b.c' }, '10.0.0.1');
    expect(rows).toHaveLength(1);
    expect(user).toMatchObject({ id: 'u1', keycloakId: 'kc-1', role: 'OPERATOR' });
    // a second manual create with a different case is refused as a duplicate
    await request(app).post('/users').send({ provider: 'sso', email: 'user@EX.com' }).expect(400);
  });
});

describe('bug 3 — email HTML escaping', () => {
  it('escapes subject and message, keeps line breaks as <br>', () => {
    const html = formatHtmlMessage('Alert <b>x</b>', 'line1 <script>alert(1)</script>\nline2 & "q"');
    expect(html).toContain('<h1 class="title">Alert &lt;b&gt;x&lt;/b&gt;</h1>');
    expect(html).toContain('line1 &lt;script&gt;alert(1)&lt;/script&gt;<br>line2 &amp; &quot;q&quot;');
    expect(html).not.toContain('<script>');
    expect(escapeHtml(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&#39;');
  });
});
