/**
 * Canvas Lot 4 — scheduled TLS certificate sweep:
 *  valid LE cert → OK ; ≤ warnDays → EXPIRING (+ ONE notification, dedup on the persisted status) ;
 *  Traefik default cert → DEFAULT_CERT (+ ONE notification) ; staging issuer → STAGING ;
 *  unreachable → ERROR recorded, the other domains are still probed ; NONE-cert / unassigned domains skipped ;
 *  host choice: apex when a root route exists or no route, else the first concrete route.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import type { CertProbe } from '../src/services/certificates/tlsProbe.js';

type Row = { id: string; name: string; certificateType: string; traefikId: string | null; certCheckStatus: string | null; routes: Array<{ subdomain: string; enabled: boolean }>; [k: string]: unknown };
let rows: Row[] = [];
const settingsUpdate = jest.fn(async (_a: { where: { id: string }; data: Record<string, unknown> }) => ({}));
const update = jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => { const r = rows.find(x => x.id === where.id)!; Object.assign(r, data); return r; });
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  domain: {
    findMany: async ({ where }: { where: { certificateType: string; traefikId: { not: null } } }) =>
      rows.filter(r => r.certificateType === where.certificateType && r.traefikId !== null).map(r => ({ id: r.id, name: r.name, certCheckStatus: r.certCheckStatus, routes: r.routes.filter(x => x.enabled).map(x => ({ subdomain: x.subdomain })) })),
    update,
  },
  appSettings: { findUnique: async () => ({ certExpiryWarnDays: 14 }), update: settingsUpdate },
} }));
const expiring = jest.fn(async () => ({}));
const defaultServed = jest.fn(async () => ({}));
jest.unstable_mockModule('../src/services/notificationService.js', () => ({ notifyCertificateExpiring: expiring, notifyCertificateDefaultServed: defaultServed }));
jest.unstable_mockModule('node-cron', () => ({ default: { schedule: () => ({ stop: () => {} }), validate: () => true } }));

const { runCertSweep, runRecordedCertSweep, classifyCert, hostForDomain } = await import('../src/services/scheduler/certSweep.js');

const NOW = new Date('2026-09-30T05:00:00Z');
const le = (hostname: string, days: number): CertProbe => ({ ok: true, hostname, subject: hostname, issuer: "Let's Encrypt", validFrom: '2026-08-01T00:00:00Z', validTo: new Date(NOW.getTime() + days * 86_400_000).toISOString(), daysRemaining: days, sans: [hostname] });
const traefikDefault = (hostname: string): CertProbe => ({ ok: true, hostname, subject: 'TRAEFIK DEFAULT CERT', issuer: 'TRAEFIK DEFAULT CERT', validFrom: '2026-09-29T00:00:00Z', validTo: '2027-09-29T00:00:00Z', daysRemaining: 364 });
let probes: Record<string, () => Promise<CertProbe>> = {};
const probe = jest.fn(async (host: string) => (probes[host] ?? (async () => ({ ok: false, hostname: host, error: 'connect ECONNREFUSED' })))());
const deps = () => ({ probe, warnDays: async () => 14, now: () => NOW });
const row = (id: string, name: string, over: Partial<Row> = {}): Row => ({ id, name, certificateType: 'LETSENCRYPT', traefikId: 'i1', certCheckStatus: null, routes: [{ subdomain: '@', enabled: true }], ...over });

beforeEach(() => {
  rows = [row('d1', 'ok.example.test'), row('d2', 'soon.example.test'), row('d3', 'nocert.example.test', { routes: [] }), row('d4', 'down.example.test'),
    row('d5', 'none.example.test', { certificateType: 'NONE' }), row('d6', 'unassigned.example.test', { traefikId: null })];
  probes = { 'ok.example.test': async () => le('ok.example.test', 60), 'soon.example.test': async () => le('soon.example.test', 10), 'nocert.example.test': async () => traefikDefault('nocert.example.test') };
  [update, expiring, defaultServed, probe].forEach(m => m.mockClear());
});

describe('classifyCert / hostForDomain', () => {
  it('classification: OK, EXPIRING at the threshold, DEFAULT_CERT, STAGING, ERROR', () => {
    expect(classifyCert(le('a', 60), 14)).toBe('OK');
    expect(classifyCert(le('a', 14), 14)).toBe('EXPIRING');
    expect(classifyCert(traefikDefault('a'), 14)).toBe('DEFAULT_CERT');
    expect(classifyCert({ ...le('a', 60), issuer: "(STAGING) Let's Encrypt" }, 14)).toBe('STAGING');
    expect(classifyCert({ ok: false, hostname: 'a', error: 'timeout' }, 14)).toBe('ERROR');
  });
  it('host: apex with a root route or no route; first concrete route otherwise (wildcards skipped)', () => {
    expect(hostForDomain({ name: 'x.test', routes: [{ subdomain: '@' }, { subdomain: 'app' }] })).toBe('x.test');
    expect(hostForDomain({ name: 'x.test', routes: [] })).toBe('x.test');
    expect(hostForDomain({ name: 'x.test', routes: [{ subdomain: '*' }, { subdomain: 'app' }] })).toBe('app.x.test');
  });
});

describe('runCertSweep', () => {
  it('persists status/issuer/expiry per domain, records the unreachable one and keeps going, skips NONE and unassigned', async () => {
    const run = await runCertSweep(deps());
    expect(run.statuses).toEqual({ 'ok.example.test': 'OK', 'soon.example.test': 'EXPIRING', 'nocert.example.test': 'DEFAULT_CERT', 'down.example.test': 'ERROR' });
    const d1 = rows.find(r => r.id === 'd1')!;
    expect(d1.certIssuer).toBe("Let's Encrypt"); expect(d1.certCheckedAt).toEqual(NOW); expect(d1.certHost).toBe('ok.example.test'); expect(d1.certError).toBeNull();
    const d4 = rows.find(r => r.id === 'd4')!;
    expect(d4.certCheckStatus).toBe('ERROR'); expect(d4.certError).toMatch(/ECONNREFUSED/); expect(d4.certNotAfter).toBeNull();
    expect(probe).not.toHaveBeenCalledWith('none.example.test');
    expect(probe).not.toHaveBeenCalledWith('unassigned.example.test');
    expect(run.checked).toBe(4);
  });
  it('notifies ONCE per transition: expiring + default cert on the first run, nothing on the second identical run, again after recovery', async () => {
    await runCertSweep(deps());
    expect(expiring).toHaveBeenCalledTimes(1);
    expect(defaultServed).toHaveBeenCalledWith('nocert.example.test', 'nocert.example.test');
    await runCertSweep(deps());
    expect(expiring).toHaveBeenCalledTimes(1); expect(defaultServed).toHaveBeenCalledTimes(1); // dedup on the persisted status
    probes['nocert.example.test'] = async () => le('nocert.example.test', 80); // cert finally obtained
    await runCertSweep(deps());
    expect(rows.find(r => r.id === 'd3')!.certCheckStatus).toBe('OK');
    probes['nocert.example.test'] = async () => traefikDefault('nocert.example.test'); // lost again
    await runCertSweep(deps());
    expect(defaultServed).toHaveBeenCalledTimes(2);
  });
  it('a probe that throws is treated as ERROR, not a crash', async () => {
    probes['ok.example.test'] = async () => { throw new Error('boom'); };
    const run = await runCertSweep(deps());
    expect(run.statuses['ok.example.test']).toBe('ERROR');
    expect(rows.find(r => r.id === 'd1')!.certError).toBe('boom');
  });
});

describe('runRecordedCertSweep (certificates top refonte lot 2)', () => {
  beforeEach(() => { settingsUpdate.mockReset().mockResolvedValue({}); });
  it('runs the sweep as is, then records WHEN it finished on the settings row', async () => {
    rows.splice(0, rows.length, row('d1', 'a.example.net'));
    probes['a.example.net'] = async () => le('a.example.net', 60);
    const run = await runRecordedCertSweep(deps());
    expect(run.statuses).toEqual({ 'a.example.net': 'OK' });
    expect(settingsUpdate).toHaveBeenCalledWith({ where: { id: 'default' }, data: { certCheckLastRunAt: NOW } });
  });
  it('a failure to record is logged, never a failed sweep; a sweep that throws records nothing', async () => {
    rows.splice(0, rows.length, row('d1', 'a.example.net'));
    settingsUpdate.mockRejectedValueOnce(new Error('db down'));
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(runRecordedCertSweep(deps())).resolves.toMatchObject({ checked: 1 });
    settingsUpdate.mockClear();
    await expect(runRecordedCertSweep({ ...deps(), warnDays: async () => { throw new Error('settings unreadable'); } })).rejects.toThrow('settings unreadable');
    expect(settingsUpdate).not.toHaveBeenCalled();
    err.mockRestore();
  });
});
