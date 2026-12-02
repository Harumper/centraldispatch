// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Mini-lot cron — an impossible cron is refused at the entrance (never stored: stored, it threw from cron.schedule —
 * the auto-backup an unhandled rejection that took the API down and kept it restarting — or a task silently off),
 * and the scheduler status routes await their async source (they served « {} »).
 */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const STATUS = { dynHost: { running: true, schedule: '* * * * *' }, localDnsCheck: { running: false, enabled: true, schedule: '0 4 * * *' } };
jest.unstable_mockModule('../src/services/schedulerService.js', () => ({ default: { getSchedulerStatus: async () => STATUS }, getSchedulerStatus: async () => STATUS }));
jest.unstable_mockModule('../src/services/validationService.js', () => ({ default: {} }));
// The DynHost route's own services are not on the status path: stubbed so nothing DNS-side is even loaded
jest.unstable_mockModule('../src/services/dynhostService.js', () => ({ getPublicIp: async () => '1.2.3.4', checkAndUpdateConfig: async () => ({}), encryptCredentials: (v: unknown) => v }));
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {} }));

const { UpdateAppSettingsSchema } = await import('../src/schemas/settings.js');
const { UpdateContainerConfigSchema } = await import('../src/schemas/containerUpdates.js');
const systemServices = (await import('../src/routes/system/systemServices.js')).default;
const dynhost = (await import('../src/routes/dynhost.js')).default;

const VALID = ['*/5 * * * *', '0 9-17/2 * * MON-FRI', '0,30 1,13 * * 1-5', '0 0 4 * * *', '15 2 1,15 * *'];
const INVALID = ['99 * * * *', '0 25 * * *', '0 4 * * 9']; // exactly what node-cron itself refuses (and what made cron.schedule throw)

describe('cron fields: refused when node-cron cannot run them (the shape alone let « 99 * * * * » through)', () => {
  it.each(['autoBackupSchedule', 'localDnsCheckSchedule', 'certCheckSchedule'])('settings %s: valid accepted, impossible refused — the field named', (field) => {
    for (const v of VALID) expect(UpdateAppSettingsSchema.safeParse({ [field]: v }).success).toBe(true);
    for (const v of INVALID) {
      const r = UpdateAppSettingsSchema.safeParse({ [field]: v });
      expect(r.success).toBe(false);
      expect(JSON.stringify(r.error?.issues)).toContain(field);
      expect(JSON.stringify(r.error?.issues)).toContain('invalid cron expression');
    }
  });
  it('container updates checkSchedule: same rule', () => {
    for (const v of VALID) expect(UpdateContainerConfigSchema.safeParse({ checkSchedule: v }).success).toBe(true);
    for (const v of INVALID) expect(UpdateContainerConfigSchema.safeParse({ checkSchedule: v }).success).toBe(false);
  });
});

describe('scheduler status routes await their async source', () => {
  const app = express();
  app.use((req, _res, next) => { (req as unknown as { user: unknown }).user = { role: 'ADMIN', permissions: ['*'] }; next(); });
  app.use('/system', systemServices);
  app.use('/dynhost', dynhost);
  it.each(['/system/scheduler/status', '/dynhost/scheduler/status'])('%s serves the status object, not « {} »', async (path) => {
    const res = await request(app).get(path);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(STATUS);
  });
});
