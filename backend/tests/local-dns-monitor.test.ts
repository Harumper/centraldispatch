// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Split-DNS S4 — scheduled surveillance of localZone domains.
 *  TXT ok → OK ; TXT vanished → TXT_MISSING + ONE notification (not per run) ; public cascade → CASCADE_LEAK ;
 *  Technitium down → DNS_DOWN for every local domain, one aggregated notification ; a non-local domain is not
 *  monitored ; recovery then re-failure notifies again ; a domain whose zone disappeared is un-monitored.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import type { BlockerCheckResult } from '../src/services/dns/blockerCheck.js';

type Row = { id: string; name: string; localCheckStatus: string | null; localCheckedAt: Date | null };
let rows: Row[] = [];
const update = jest.fn(async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
  const r = rows.find(x => x.id === where.id)!; Object.assign(r, data); return r;
});
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { domain: { findMany: async () => rows.map(r => ({ ...r })), update } } }));
const blockerMissing = jest.fn(async () => ({}));
const leak = jest.fn(async () => ({}));
const down = jest.fn(async () => ({}));
jest.unstable_mockModule('../src/services/notificationService.js', () => ({
  notifyLocalDnsBlockerMissing: blockerMissing, notifyLocalDnsLeak: leak, notifyLocalDnsDown: down,
}));
jest.unstable_mockModule('node-cron', () => ({ default: { schedule: () => ({ stop: () => {} }), validate: () => true } }));

const { runLocalDnsMonitor, classifyBlocker } = await import('../src/services/scheduler/localDnsMonitor.js');

const ok = (name: string, over: Partial<BlockerCheckResult> = {}): BlockerCheckResult => ({
  name, label: name.split('.')[0], parentZone: name.split('.').slice(1).join('.'), expectedTxt: 'Reserved', txtPresent: true, txtValue: 'Reserved',
  probeName: `probe-x.${name}`, cascadeAuthoritative: 'nxdomain', cascadePublic: [{ resolver: '1.1.1.1', result: 'nxdomain' }, { resolver: '8.8.8.8', result: 'nxdomain' }],
  nameservers: ['dns.example'], ok: true, warning: null, ...over,
});
let checkResults: Record<string, () => Promise<BlockerCheckResult>> = {};
let online = true;
const check = jest.fn(async (name: string) => checkResults[name]());
const deps = () => ({
  zones: async () => new Set(['lab.example.fr', 'nas.lan']),
  dnsStatus: async () => ({ online, error: online ? undefined : 'ECONNREFUSED' }),
  check, isLocalSuffix: (n: string) => n.endsWith('.lan'), now: () => new Date('2026-09-26T04:00:00Z'),
});
const status = (name: string) => rows.find(r => r.name === name)!.localCheckStatus;

beforeEach(() => {
  rows = [
    { id: 'd1', name: 'lab.example.fr', localCheckStatus: null, localCheckedAt: null },
    { id: 'd2', name: 'public.example.fr', localCheckStatus: null, localCheckedAt: null },
    { id: 'd3', name: 'nas.lan', localCheckStatus: null, localCheckedAt: null },
  ];
  checkResults = { 'lab.example.fr': async () => ok('lab.example.fr') };
  online = true;
  [update, blockerMissing, leak, down, check].forEach(m => m.mockClear());
});

describe('runLocalDnsMonitor', () => {
  it('TXT ok → OK with a timestamp; local-suffix zone → OK without blocker check; public domain not monitored', async () => {
    const run = await runLocalDnsMonitor(deps());
    expect(run.statuses).toEqual({ 'lab.example.fr': 'OK', 'nas.lan': 'OK' });
    expect(status('lab.example.fr')).toBe('OK');
    expect(rows.find(r => r.id === 'd1')!.localCheckedAt).toEqual(new Date('2026-09-26T04:00:00Z'));
    expect(check).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledWith('lab.example.fr');
    expect(status('public.example.fr')).toBeNull();
    expect(update.mock.calls.some(c => c[0].where.id === 'd2')).toBe(false);
    expect(blockerMissing).not.toHaveBeenCalled(); expect(leak).not.toHaveBeenCalled(); expect(down).not.toHaveBeenCalled();
  });

  it('TXT vanished → TXT_MISSING and ONE notification across consecutive failing runs; ok → fail again notifies anew', async () => {
    checkResults['lab.example.fr'] = async () => ok('lab.example.fr', { txtPresent: false, txtValue: null, ok: false });
    expect((await runLocalDnsMonitor(deps())).notified).toEqual(['lab.example.fr']);
    expect(status('lab.example.fr')).toBe('TXT_MISSING');
    expect(blockerMissing).toHaveBeenCalledTimes(1);
    expect(blockerMissing).toHaveBeenCalledWith('lab.example.fr', 'lab', 'example.fr', 'Reserved');
    expect((await runLocalDnsMonitor(deps())).notified).toEqual([]);
    expect(blockerMissing).toHaveBeenCalledTimes(1);
    checkResults['lab.example.fr'] = async () => ok('lab.example.fr');
    await runLocalDnsMonitor(deps());
    expect(status('lab.example.fr')).toBe('OK');
    checkResults['lab.example.fr'] = async () => ok('lab.example.fr', { txtPresent: false, ok: false });
    await runLocalDnsMonitor(deps());
    expect(blockerMissing).toHaveBeenCalledTimes(2);
  });

  it('public cascade leaks → CASCADE_LEAK (even with the TXT present) + leak notification naming the resolvers', async () => {
    checkResults['lab.example.fr'] = async () => ok('lab.example.fr', { cascadePublic: [{ resolver: '1.1.1.1', result: 'leaks' }, { resolver: '8.8.8.8', result: 'nxdomain' }], ok: false });
    await runLocalDnsMonitor(deps());
    expect(status('lab.example.fr')).toBe('CASCADE_LEAK');
    expect(leak).toHaveBeenCalledTimes(1);
    expect(leak).toHaveBeenCalledWith('lab.example.fr', 'probe-x.lab.example.fr', ['1.1.1.1']);
    expect(blockerMissing).not.toHaveBeenCalled();
    // TXT_MISSING → CASCADE_LEAK is a different failure: notified once more
    await runLocalDnsMonitor(deps());
    expect(leak).toHaveBeenCalledTimes(1);
  });

  it('Technitium down → DNS_DOWN for every local domain, blocker not probed, one aggregated notification, not repeated', async () => {
    online = false;
    await runLocalDnsMonitor(deps());
    expect(status('lab.example.fr')).toBe('DNS_DOWN');
    expect(status('nas.lan')).toBe('DNS_DOWN');
    expect(check).not.toHaveBeenCalled();
    expect(down).toHaveBeenCalledTimes(1);
    expect(down).toHaveBeenCalledWith(['lab.example.fr', 'nas.lan'], 'ECONNREFUSED');
    await runLocalDnsMonitor(deps());
    expect(down).toHaveBeenCalledTimes(1);
  });

  it('check throws → ERROR, no notification; zone gone → status reset to null', async () => {
    checkResults['lab.example.fr'] = async () => { throw new Error('boom'); };
    await runLocalDnsMonitor(deps());
    expect(status('lab.example.fr')).toBe('ERROR');
    expect(blockerMissing).not.toHaveBeenCalled(); expect(leak).not.toHaveBeenCalled();
    rows.find(r => r.id === 'd3')!.localCheckStatus = 'OK';
    await runLocalDnsMonitor({ ...deps(), zones: async () => new Set(['lab.example.fr']) });
    expect(status('nas.lan')).toBeNull();
    expect(rows.find(r => r.id === 'd3')!.localCheckedAt).toBeNull();
  });
});

describe('classifyBlocker', () => {
  it('leak wins over missing TXT; authoritative failure without TXT → ERROR; TXT present → OK', () => {
    expect(classifyBlocker(ok('a.b.fr', { txtPresent: false, cascadeAuthoritative: 'leaks' }))).toBe('CASCADE_LEAK');
    expect(classifyBlocker(ok('a.b.fr', { txtPresent: false, warning: 'authoritative lookup failed: timeout', cascadeAuthoritative: 'error' }))).toBe('ERROR');
    expect(classifyBlocker(ok('a.b.fr', { txtPresent: false }))).toBe('TXT_MISSING');
    expect(classifyBlocker(ok('a.b.fr', { cascadeAuthoritative: 'error' }))).toBe('OK');
  });
});
