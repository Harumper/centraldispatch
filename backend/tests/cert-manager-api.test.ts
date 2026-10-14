/**
 * Lot CM — what remains in the API process:
 *  - initScheduler schedules NO certificate job (renewal, missing) when the engine is the
 *    cert-manager — even with the issuer on — and starts the follower instead; CERT_ENGINE=local
 *    keeps the C1 in-process schedule;
 *  - the follower: a stored CENTRAL certificate → the Dispatchers regenerate and its consumer's
 *    agent gets it; the cert-manager needed but silent → one alert per outage.
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

const scheduled: string[] = [];
jest.unstable_mockModule('node-cron', () => ({ default: { schedule: (expr: string) => { scheduled.push(expr); return { stop: () => {} }; } } }));
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ getSettings: async () => ({ autoBackupEnabled: false, autoBackupSchedule: '0 3 * * *' }), onSettingsChange: () => {}, resolveTraefikImage: async () => 'traefik:test' }));
jest.unstable_mockModule('../src/services/containerUpdateService.js', () => ({ scanForUpdates: async () => [], getUpdateConfig: async () => ({ enabled: false }), cleanupOldLogs: async () => 0 }));
jest.unstable_mockModule('../src/services/scheduler/localDnsMonitor.js', () => ({ applyLocalDnsMonitorSchedule: () => {}, stopLocalDnsMonitor: () => {}, isLocalDnsMonitorRunning: () => false, runLocalDnsMonitor: async () => {} }));
jest.unstable_mockModule('../src/services/scheduler/certSweep.js', () => ({ applyCertSweepSchedule: () => {}, stopCertSweep: () => {}, isCertSweepRunning: () => false, runCertSweep: async () => {}, runRecordedCertSweep: async () => {} }));

const db = { certs: [] as Array<{ consumerId: string | null; updatedAt: Date }>, settings: { masterTlsSource: 'TRAEFIK_ACME' }, beatAt: new Date() as Date | null };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  issuedCertificate: { findMany: async ({ where }: { where: { updatedAt: { gt: Date } } }) => db.certs.filter((c) => c.updatedAt > where.updatedAt.gt) },
  appSettings: { findUnique: async () => db.settings },
  certManagerState: { findUnique: async () => (db.beatAt ? { beatAt: db.beatAt } : null) },
} }));
const refreshed: number[] = [];
jest.unstable_mockModule('../src/services/traefik/dispatcherTls/refresh.js', () => ({ refreshDispatcherTls: async () => { refreshed.push(1); return 1; } }));
const pushed: string[] = [];
const alerts: string[] = [];
const NOTIFIERS = ['notifyLocalDnsBlockerMissing', 'notifyLocalDnsLeak', 'notifyLocalDnsDown', 'notifyContainerUpdateAvailable', 'notifyContainerUpdated', 'notifyContainerStopped', 'notifyContainerStarted', 'notifyCertificateExpiring', 'notifyCertificateDefaultServed', 'notifyCertificateRenewed', 'notifyCertificateRenewalFailed', 'notifyBackupCompleted', 'notifyBackupFailed', 'notifyServiceUnhealthy', 'notifyServiceRecovered', 'notifySystemError'];
jest.unstable_mockModule('../src/services/notification/eventNotifiers.js', () => ({
  ...Object.fromEntries(NOTIFIERS.map((n) => [n, async () => ({})])),
  notifyCertificateRenewalFailed: async (n: string) => { alerts.push(n); },
}));

const { registerCertAgentHooks } = await import('../src/eeRegistry.js');
registerCertAgentHooks({ certificateStored: async (id: string) => { pushed.push(id); } } as never); // the lot 6b hook, as the agent module registers it
const { initScheduler, stopScheduler } = await import('../src/services/schedulerService.js');
const { CERT_RENEWAL_CRON, CERT_MISSING_CRON } = await import('../src/services/scheduler/certRenewalTask.js');
const { followStored, watchCertManager, startCertFollower, stopCertFollower } = await import('../src/services/certManager/certFollower.js');

beforeEach(() => { scheduled.length = 0; refreshed.length = 0; pushed.length = 0; alerts.length = 0; process.env.EXP02_WILDCARD_ISSUER = '1'; jest.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => { stopScheduler(); stopCertFollower(); process.env.CERT_ENGINE = 'local'; delete process.env.EXP02_WILDCARD_ISSUER; jest.restoreAllMocks(); });

describe('lot CM — no certificate engine in the API', () => {
  it('issuer ON, engine = cert-manager → no renewal / missing job scheduled in the API', async () => {
    delete process.env.CERT_ENGINE;
    await initScheduler();
    expect(scheduled).toContain('* * * * *'); // the scheduler did run (DynHost)
    expect(scheduled).not.toContain(CERT_RENEWAL_CRON);
    expect(scheduled).not.toContain(CERT_MISSING_CRON);
  });
  it('CERT_ENGINE=local (the suites, no Docker) → the C1 in-process schedule, as before', async () => {
    await initScheduler();
    expect(scheduled).toEqual(expect.arrayContaining([CERT_RENEWAL_CRON, CERT_MISSING_CRON]));
  });
});

describe('lot CM — the API follows the cert-manager', () => {
  it('a stored CENTRAL certificate → Dispatchers regenerated, its consumer\'s agent pushed — once', async () => {
    startCertFollower(); stopCertFollower(); // sets the starting point
    db.certs = [{ consumerId: null, updatedAt: new Date(Date.now() + 1000) }, { consumerId: 'agent-1', updatedAt: new Date(Date.now() + 2000) }];
    expect(await followStored()).toBe(2);
    expect([refreshed.length, pushed]).toEqual([1, ['agent-1']]);
    expect(await followStored()).toBe(0); // already followed
  });
  it('needed (issuer on) and silent → one alert per outage; not needed → silent', async () => {
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    db.beatAt = new Date(Date.now() - 10 * 60_000);
    expect([await watchCertManager(), await watchCertManager()]).toEqual([true, true]);
    expect(alerts).toHaveLength(1);
    db.beatAt = new Date();
    expect(await watchCertManager()).toBe(false);
    delete process.env.EXP02_WILDCARD_ISSUER; db.beatAt = null;
    expect(await watchCertManager()).toBe(false); // issuer off, TRAEFIK_ACME: the cert-manager is not needed
    expect(alerts).toHaveLength(1);
    err.mockRestore();
  });
});
