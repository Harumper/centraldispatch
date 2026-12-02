// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot D1 — DynHost robustness, one test per point:
 *  2  getPublicIp validates with net.isIP: HTML/empty answers are skipped, none valid → error, no push
 *  1  checkAllDynHosts resolves the public IP ONCE per cycle and honours checkInterval (in-memory clock)
 *  4a provider fetches time out (bounded, never hang the cycle)
 *  4b OVH_API apex → subDomain '' ; sub → 'home' ; outside zone → error
 *  3  OVH / No-IP / DynDNS share the DynDNS2 helper (same auth, same parsing, own endpoint)
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

// ---- prisma fake: two enabled configs, checkInterval 300 s
type Cfg = Record<string, unknown>;
let configs: Cfg[] = [];
const dbUpdate = jest.fn(async (_a: { where: { id: string }; data: Cfg }) => ({}));
jest.unstable_mockModule('../src/config/database.js', () => ({
  default: {
    dynHostConfig: {
      findMany: async () => configs,
      findUnique: async ({ where }: { where: { id: string } }) => configs.find(c => c.id === where.id) ?? null,
      update: dbUpdate,
    },
  },
}));
jest.unstable_mockModule('../src/utils/encryption.js', () => ({ encrypt: (s: string) => `enc:${s}`, decrypt: (s: string) => s.replace(/^enc:/, '') }));
const ovhCalls: Array<{ method: string; path: string; params?: Cfg }> = [];
jest.unstable_mockModule('../src/services/ovhService.js', () => ({
  default: { getClient: () => ({ requestPromised: async (method: string, path: string, params?: Cfg) => { ovhCalls.push({ method, path, params }); return method === 'GET' ? [] : {}; } }) },
}));

// ---- global fetch fake, scripted per URL
type Script = (url: string, init?: RequestInit) => Promise<{ ok: boolean; text: () => Promise<string>; json?: () => Promise<unknown> }>;
let script: Script = async () => ({ ok: true, text: async () => '203.0.113.7' });
const fetchCalls: Array<{ url: string; init?: RequestInit }> = [];
globalThis.fetch = (async (url: string, init?: RequestInit) => { fetchCalls.push({ url, init }); return script(url, init); }) as unknown as typeof fetch;
const okText = (body: string): ReturnType<Script> => Promise.resolve({ ok: true, text: async () => body });

const svc = await import('../src/services/dynhostService.js');
const providers = await import('../src/services/dynhost/providers.js');

beforeEach(() => {
  fetchCalls.length = 0; ovhCalls.length = 0; dbUpdate.mockClear(); svc.resetDynHostCheckClock();
  configs = [
    { id: 'c1', hostname: 'www.a.test', provider: 'OVH', username: 'enc:u', password: 'enc:p', enabled: true, lastIp: '203.0.113.7', lastError: null, checkInterval: 300, domain: null },
    { id: 'c2', hostname: 'www.b.test', provider: 'OVH', username: 'enc:u', password: 'enc:p', enabled: true, lastIp: '203.0.113.7', lastError: null, checkInterval: 300, domain: null },
  ];
});

describe('2. public IP validation', () => {
  it('skips an HTML / empty answer and keeps the next service\'s valid IPv4', async () => {
    const answers = ['<html><body>Login required</body></html>', '', '198.51.100.9'];
    script = async () => okText(answers.shift()!);
    await expect(svc.getPublicIp()).resolves.toBe('198.51.100.9');
    expect(fetchCalls).toHaveLength(3);
  });
  it('accepts an IPv6 and the ipify JSON form', async () => {
    script = async (url) => okText(url.includes('ipify') ? '{"ip":"2001:db8::1"}' : 'junk');
    await expect(svc.getPublicIp()).resolves.toBe('2001:db8::1');
  });
  it('no valid answer at all → explicit error, nothing pushed, lastError recorded, lastIp untouched', async () => {
    script = async () => okText('<html>captive portal</html>');
    await expect(svc.getPublicIp()).rejects.toThrow(/Failed to get public IP/);
    const res = await svc.checkAndUpdateConfig('c1');
    expect(res.success).toBe(false);
    expect(fetchCalls.some(c => c.url.includes('ovh.com'))).toBe(false);          // no provider push
    const data = dbUpdate.mock.calls.at(-1)![0].data;
    expect(data.lastError).toMatch(/Failed to get public IP/);
    expect(data).not.toHaveProperty('lastIp');
  });
});

describe('1. one lookup per cycle + checkInterval honoured', () => {
  it('two due configs → ONE public-IP lookup; before the interval → skipped; after → checked again', async () => {
    script = async () => okText('203.0.113.7');
    const first = await svc.checkAllDynHosts();
    expect(first.map(r => r.skipped ?? false)).toEqual([false, false]);
    expect(fetchCalls.filter(c => c.url.includes('ipify'))).toHaveLength(1);       // shared lookup

    fetchCalls.length = 0;
    const second = await svc.checkAllDynHosts();
    expect(second.every(r => r.skipped && /Next check in/.test(r.reason!))).toBe(true);
    expect(fetchCalls).toHaveLength(0);                                              // no lookup at all

    svc.resetDynHostCheckClock(); // simulates the interval having elapsed
    const third = await svc.checkAllDynHosts();
    expect(third.every(r => !r.skipped)).toBe(true);
    expect(fetchCalls.filter(c => c.url.includes('ipify'))).toHaveLength(1);
  });
  it('a failed lookup is recorded on every due config without extra lookups', async () => {
    script = async () => ({ ok: false, text: async () => '' });
    const res = await svc.checkAllDynHosts();
    expect(res.every(r => r.success === false)).toBe(true);
    expect(fetchCalls).toHaveLength(3); // the three IP services, once — not per config
    expect(dbUpdate).toHaveBeenCalledTimes(2);
  });
});

describe('4a. provider timeouts', () => {
  it('a provider that never answers is aborted within the bound', async () => {
    process.env.DYNHOST_PROVIDER_TIMEOUT_MS = '200';
    script = (_url, init) => new Promise((_resolve, reject) => { init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))); });
    const t0 = Date.now();
    await expect(providers.updateOvhDynHost({ hostname: 'www.a.test', username: 'enc:u', password: 'enc:p', provider: 'OVH' }, '203.0.113.7')).rejects.toThrow(/timed out after 200ms/);
    expect(Date.now() - t0).toBeLessThan(2000);
    delete process.env.DYNHOST_PROVIDER_TIMEOUT_MS;
  });
});

describe('4b. OVH_API apex', () => {
  const cred = { appKey: 'k', appSecret: 's', consumerKey: 'c' };
  const base = { username: 'enc:u', password: 'enc:p', provider: 'OVH_API', domain: { name: 'a.test' } };
  it('apex hostname → subDomain "" (was the whole zone)', async () => {
    await providers.updateOvhApi({ ...base, hostname: 'a.test' }, '203.0.113.7', cred);
    expect(ovhCalls[0]).toMatchObject({ method: 'GET', path: '/domain/zone/a.test/record', params: { fieldType: 'A', subDomain: '' } });
    expect(ovhCalls[1]).toMatchObject({ method: 'POST', path: '/domain/zone/a.test/record', params: { subDomain: '', target: '203.0.113.7' } });
  });
  it('home.a.test → subDomain "home"', async () => {
    await providers.updateOvhApi({ ...base, hostname: 'home.a.test' }, '203.0.113.7', cred);
    expect(ovhCalls[0].params).toMatchObject({ subDomain: 'home' });
  });
  it('hostname outside the zone → error, no API call', async () => {
    await expect(providers.updateOvhApi({ ...base, hostname: 'home.other.test' }, '203.0.113.7', cred)).rejects.toThrow(/not inside zone a.test/);
    expect(ovhCalls).toHaveLength(0);
  });
});

describe('3. DynDNS2 helper shared by OVH / No-IP / DynDNS', () => {
  const cfg = { hostname: 'www.a.test', username: 'enc:user', password: 'enc:pass', provider: 'OVH' };
  it.each([
    ['OVH', providers.updateOvhDynHost, 'https://www.ovh.com/nic/update?system=dyndns&hostname=www.a.test&myip=203.0.113.7'],
    ['No-IP', providers.updateNoIpDynHost, 'https://dynupdate.no-ip.com/nic/update?hostname=www.a.test&myip=203.0.113.7'],
    ['DynDNS', providers.updateDynDns, 'https://members.dyndns.org/v3/update?hostname=www.a.test&myip=203.0.113.7'],
  ])('%s: expected endpoint, same Basic auth, good/nochg parsed, error code surfaced', async (_label, fn, expectedUrl) => {
    script = async () => okText('good 203.0.113.7');
    const ok = await fn(cfg, '203.0.113.7');
    expect(ok).toEqual({ success: true, message: 'good 203.0.113.7' });
    expect(fetchCalls[0].url).toBe(expectedUrl);
    expect((fetchCalls[0].init!.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from('user:pass').toString('base64')}`);

    script = async () => okText('nochg 203.0.113.7');
    expect((await fn(cfg, '203.0.113.7')).success).toBe(true);
    script = async () => okText('badauth');
    await expect(fn(cfg, '203.0.113.7')).rejects.toThrow(/error: badauth/);
  });
});
