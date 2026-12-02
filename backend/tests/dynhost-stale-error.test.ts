// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * DynHost — a recorded lastError must not outlive the next successful check.
 *
 * Before: checkAndUpdateConfig cleared lastError only on the "IP changed" path.
 * The "IP unchanged" early return never touched the row, so a single transient
 * failure (typically getPublicIp failing for EVERY config in one cron cycle)
 * stayed as lastError until the public IP happened to move — and the domain
 * cards stayed yellow for months.
 *
 * Now the unchanged-IP path clears a stale lastError (and only then, so the
 * every-minute cron does not write a row per domain per minute). Real failures
 * are still recorded, and the "IP changed" path is untouched.
 *
 * prisma, the DynHost providers and global fetch are mocked.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

interface FakeConfig {
  id: string; hostname: string; enabled: boolean; provider: string;
  lastIp: string | null; lastError: string | null; domain: { ovhCredential: null };
}
let config: FakeConfig;

const update = jest.fn(async (_args: { where: { id: string }; data: Record<string, unknown> }) => ({}));
jest.unstable_mockModule('../src/config/database.js', () => ({
  default: {
    dynHostConfig: {
      findUnique: async () => config,
      update,
    },
  },
}));

const updateDynHost = jest.fn(async () => ({ success: true, message: 'updated' }));
jest.unstable_mockModule('../src/services/dynhost/providers.js', () => ({ updateDynHost }));
jest.unstable_mockModule('../src/utils/encryption.js', () => ({ encrypt: (s: string) => `enc:${s}` }));

// getPublicIp: first service is ipify (JSON). `ipLookupFails` makes every service throw.
let ipLookupFails = false;
const PUBLIC_IP = '203.0.113.128';
globalThis.fetch = jest.fn(async () => {
  if (ipLookupFails) throw new Error('ENETUNREACH');
  return { ok: true, text: async () => JSON.stringify({ ip: PUBLIC_IP }) };
}) as unknown as typeof fetch;

const { checkAndUpdateConfig } = await import('../src/services/dynhostService.js');

beforeEach(() => {
  update.mockClear();
  updateDynHost.mockClear();
  ipLookupFails = false;
  config = {
    id: 'dh1', hostname: 'beta.example.test', enabled: true, provider: 'OVH',
    lastIp: PUBLIC_IP, lastError: null, domain: { ovhCredential: null },
  };
});

describe('DynHost stale lastError', () => {
  it('IP unchanged + stale lastError → the error is cleared', async () => {
    config.lastError = 'Failed to get public IP from all services';

    const res = await checkAndUpdateConfig('dh1');

    expect(res).toMatchObject({ success: true, changed: false, ip: PUBLIC_IP });
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0]).toEqual({ where: { id: 'dh1' }, data: { lastError: null } });
    expect(updateDynHost).not.toHaveBeenCalled();
  });

  it('IP unchanged + no error → no write at all (runs every minute)', async () => {
    const res = await checkAndUpdateConfig('dh1');

    expect(res).toMatchObject({ success: true, changed: false });
    expect(update).not.toHaveBeenCalled();
  });

  it('public-IP lookup failure → a real error is still recorded', async () => {
    ipLookupFails = true;

    const res = await checkAndUpdateConfig('dh1');

    expect(res.success).toBe(false);
    expect(update).toHaveBeenCalledTimes(1);
    const data = update.mock.calls[0][0].data as { lastError: string; lastUpdate: Date };
    expect(data.lastError).toBe('Failed to get public IP from all services');
    expect(data.lastUpdate).toBeInstanceOf(Date);
  });

  it('IP changed → provider called, IP recorded and lastError cleared (unchanged behaviour)', async () => {
    config.lastIp = '1.2.3.4';
    config.lastError = 'old failure';

    const res = await checkAndUpdateConfig('dh1');

    expect(res).toMatchObject({ success: true, changed: true, previousIp: '1.2.3.4', newIp: PUBLIC_IP });
    expect(updateDynHost).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0].data).toMatchObject({ lastIp: PUBLIC_IP, lastError: null });
  });

  it('disabled config → skipped, nothing written', async () => {
    config.enabled = false;
    const res = await checkAndUpdateConfig('dh1');
    expect(res.skipped).toBe(true);
    expect(update).not.toHaveBeenCalled();
  });
});
