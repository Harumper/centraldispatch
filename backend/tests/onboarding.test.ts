/**
 * T3 — guided tour completion per user: POST /users/me/onboarding-done stamps only the
 * signed-in user's row (a second admin keeps their own tour), idempotent (first date kept).
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type Row = { id: string; onboardingDoneAt: Date | null };
let rows: Row[] = [];
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { user: {
  updateMany: async ({ where, data }: { where: { id: string; onboardingDoneAt: null }; data: { onboardingDoneAt: Date } }) => {
    const hit = rows.filter(r => r.id === where.id && r.onboardingDoneAt === null);
    hit.forEach(r => { r.onboardingDoneAt = data.onboardingDoneAt; });
    return { count: hit.length };
  },
} } }));
const router = (await import('../src/routes/users/onboarding.js')).default;
const app = express(); app.use(express.json());
app.use((req, _res, next) => { Object.defineProperty(req, 'session', { value: req.headers['x-me'] ? { user: { dbUserId: String(req.headers['x-me']) } } : {}, configurable: true }); next(); });
app.use('/users', router);

beforeEach(() => { rows = [{ id: 'admin1', onboardingDoneAt: null }, { id: 'admin2', onboardingDoneAt: null }]; });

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
