// SPDX-License-Identifier: AGPL-3.0-or-later
/** A2 — formerly dead settings are now read: log/service retention (cleanup job) and emergency access duration. */
import { describe, it, expect, jest } from '@jest/globals';

let settings: Record<string, unknown> = {};
const deleteMany = jest.fn(async () => ({ count: 0 }));
const userUpdate = jest.fn(async ({ data }: { data: Record<string, unknown> }) => data);
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  auditLog: { deleteMany }, notificationLog: { deleteMany }, containerUpdateLog: { deleteMany }, criticalErrorLog: { deleteMany },
  service: { findMany: async () => [] },
  user: { findUnique: async () => ({ email: 'emergency@centraldispatch.local', emergencyPasswordHash: 'x' }), update: userUpdate },
} }));
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ getSettings: async () => settings, refreshSettings: async () => settings, onSettingsChange: () => () => {}, resolveTraefikImage: async () => 'traefik:v3' }));
jest.unstable_mockModule('../src/routes/services/backendHelpers.js', () => ({ cleanupOrphanEphemeralBackends: async () => 0 }));
jest.unstable_mockModule('../src/services/metrics/registry.js', () => ({ cleanupPurgedTotal: { inc: () => {} }, cleanupRunsTotal: { inc: () => {} } }));
const { runAllCleanups } = await import('../src/services/archiveCleanup.js');
const { enableEmergencyAccess } = await import('../src/services/emergencyAccess.js');

const daysAgo = (d: Date) => Math.round((Date.now() - d.getTime()) / 86_400_000);

describe('retention settings drive the cleanup job', () => {
  it('uses AppSettings values; falls back to 30/90/30 when unset or invalid', async () => {
    settings = { auditLogRetentionDays: 7, notifLogRetentionDays: 3, archivedServicePurgeDays: 14 };
    expect(await runAllCleanups()).toEqual({ purgeAfterDays: 14, auditDays: 7, logDays: 3 });
    const cutoffs = deleteMany.mock.calls.map(c => daysAgo(((c as unknown[])[0] as { where: { createdAt?: { lt: Date }; checkedAt?: { lt: Date }; occurredAt?: { lt: Date } } }).where.createdAt?.lt
      ?? ((c as unknown[])[0] as { where: { checkedAt?: { lt: Date } } }).where.checkedAt?.lt
      ?? ((c as unknown[])[0] as { where: { occurredAt: { lt: Date } } }).where.occurredAt.lt));
    expect(cutoffs.sort((a, b) => a - b)).toEqual([3, 3, 3, 7]); // notif/container/error at 3 d, audit at 7 d
    settings = { auditLogRetentionDays: 0 };
    expect(await runAllCleanups()).toEqual({ purgeAfterDays: 30, auditDays: 90, logDays: 30 });
  });
});

describe('emergency access duration', () => {
  it('reads emergencyAccessDurationMs, defaults to 4 h', async () => {
    settings = { emergencyAccessDurationMs: 30 * 60_000 };
    const until = await enableEmergencyAccess();
    expect(Math.round((until.getTime() - Date.now()) / 60_000)).toBe(30);
    settings = {};
    const dflt = await enableEmergencyAccess();
    expect(Math.round((dflt.getTime() - Date.now()) / 3_600_000)).toBe(4);
  });
});
