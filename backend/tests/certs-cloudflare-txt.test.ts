// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle (lot 1) — Cloudflare TXT writes for CD's own DNS-01, symmetric with OVH:
 * create in the right zone, delete BY EXACT VALUE only (quotes ignored), idempotent, the token
 * sent as Bearer only and never echoed in an error.
 */
import { describe, it, expect, jest } from '@jest/globals';

jest.unstable_mockModule('../src/utils/encryption.js', () => ({ decrypt: (v: string | null) => (v ? v.replace('enc:', '') : null), encrypt: (v: string) => `enc:${v}` }));
const { default: cf } = await import('../src/services/cloudflareService.js');

const cred = { apiToken: 'enc:cf_secret_token', zoneApiToken: null };
type Call = { method: string; url: string; body?: unknown; auth?: string };

function fakeCf(records: Array<{ id: string; content: string }>) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url); const method = init?.method ?? 'GET';
    calls.push({ method, url: u, body: init?.body ? JSON.parse(String(init.body)) : undefined, auth: (init?.headers as Record<string, string>)?.Authorization });
    const json = (result: unknown, success = true) => ({ ok: success, status: success ? 200 : 400, json: async () => ({ success, result, errors: success ? [] : [{ code: 1, message: 'nope' }] }) }) as Response;
    if (u.includes('/zones?name=')) return json(u.includes('example.test') ? [{ id: 'Z1' }] : []);
    if (method === 'POST') return json({ id: 'R-new' });
    if (method === 'DELETE') return json({ id: u.split('/').pop() });
    return json(records);
  }) as typeof fetch;
  return { calls, fetchImpl };
}

describe('Cloudflare TXT for DNS-01', () => {
  it('create: POST a 60 s TXT at the full name in the zone found by name; Bearer token, never logged', async () => {
    const f = fakeCf([]);
    expect(await cf.createTxtRecord(cred, 'example.test', '_acme-challenge.a.example.test', 'v4lue', f.fetchImpl)).toBe('R-new');
    const post = f.calls.find((c) => c.method === 'POST')!;
    expect([post.url.endsWith('/zones/Z1/dns_records'), post.body, post.auth]).toEqual([true, { type: 'TXT', name: '_acme-challenge.a.example.test', content: 'v4lue', ttl: 60 }, 'Bearer cf_secret_token']);
  });
  it('delete: only the record whose value matches EXACTLY (quotes ignored) — the placeholder and a concurrent value stay', async () => {
    const f = fakeCf([{ id: 'R1', content: '"acme"' }, { id: 'R2', content: '"v4lue"' }, { id: 'R3', content: 'other-run' }]);
    expect(await cf.deleteTxtRecord(cred, 'example.test', '_acme-challenge.a.example.test', 'v4lue', f.fetchImpl)).toBe(1);
    expect(f.calls.filter((c) => c.method === 'DELETE').map((c) => c.url.split('/').pop())).toEqual(['R2']);
    expect(f.calls.find((c) => c.url.includes('type=TXT'))?.url).toContain('name=_acme-challenge.a.example.test');
  });
  it('idempotent: nothing matching → no DELETE, no error', async () => {
    const f = fakeCf([{ id: 'R1', content: '"acme"' }]);
    expect(await cf.deleteTxtRecord(cred, 'example.test', '_acme-challenge.a.example.test', 'gone', f.fetchImpl)).toBe(0);
    expect(f.calls.some((c) => c.method === 'DELETE')).toBe(false);
  });
  it('an unknown zone is a clear error that does not echo the token', async () => {
    const f = fakeCf([]);
    const err = await cf.createTxtRecord(cred, 'other.org', '_acme-challenge.other.org', 'v', f.fetchImpl).catch((e: Error) => e);
    expect(String(err)).toMatch(/zone other\.org not found/);
    expect(String(err)).not.toContain('cf_secret_token');
  });
});
