// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * T3 — guided tour completion per user: POST /users/me/onboarding-done stamps only the
 * signed-in user's row (a second admin keeps their own tour), idempotent (first date kept).
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type Row = { id: string; onboardingDoneAt: Date | null; checklistHiddenAt: Date | null };
let rows: Row[] = [];
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { user: {
  updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, Date> }) => {
    const field = Object.keys(data)[0] as 'onboardingDoneAt' | 'checklistHiddenAt';
    const hit = rows.filter(r => r.id === where.id && where[field] === null && r[field] === null);
    hit.forEach(r => { r[field] = data[field]; });
    return { count: hit.length };
  },
} } }));
const router = (await import('../src/routes/users/onboarding.js')).default;
const app = express(); app.use(express.json());
app.use((req, _res, next) => { Object.defineProperty(req, 'session', { value: req.headers['x-me'] ? { user: { dbUserId: String(req.headers['x-me']) } } : {}, configurable: true }); next(); });
app.use('/users', router);

beforeEach(() => { rows = [{ id: 'admin1', onboardingDoneAt: null, checklistHiddenAt: null }, { id: 'admin2', onboardingDoneAt: null, checklistHiddenAt: null }]; });

describe('POST /users/me/onboarding-done', () => {
  it('stamps only the caller — the second admin keeps their own tour', async () => {
    await request(app).post('/users/me/onboarding-done').set('x-me', 'admin1').expect(200);
    expect(rows[0].onboardingDoneAt).toBeInstanceOf(Date);
    expect(rows[1].onboardingDoneAt).toBeNull();
  });
  it('idempotent: a second call keeps the first date', async () => {
    await request(app).post('/users/me/onboarding-done').set('x-me', 'admin1').expect(200);
    const first = rows[0].onboardingDoneAt;
    await new Promise((r) => setTimeout(r, 5));
    await request(app).post('/users/me/onboarding-done').set('x-me', 'admin1').expect(200);
    expect(rows[0].onboardingDoneAt).toBe(first);
  });
  it('no user account on the session → 400, nothing stamped', async () => {
    await request(app).post('/users/me/onboarding-done').expect(400);
    expect(rows.every(r => r.onboardingDoneAt === null)).toBe(true);
  });
});

describe('POST /users/me/checklist-hidden (T4, separate flag)', () => {
  it('hides the checklist for the caller only, without finishing the tour; idempotent', async () => {
    await request(app).post('/users/me/checklist-hidden').set('x-me', 'admin1').expect(200);
    expect(rows[0].checklistHiddenAt).toBeInstanceOf(Date);
    expect(rows[0].onboardingDoneAt).toBeNull();
    expect(rows[1].checklistHiddenAt).toBeNull();
    const first = rows[0].checklistHiddenAt;
    await request(app).post('/users/me/checklist-hidden').set('x-me', 'admin1').expect(200);
    expect(rows[0].checklistHiddenAt).toBe(first);
    await request(app).post('/users/me/checklist-hidden').expect(400);
  });
});
