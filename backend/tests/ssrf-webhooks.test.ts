// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * S3 — SSRF guard on admin-set webhook URLs: loopback, link-local and cloud-metadata
 * targets are refused (even as an admin mistake), ordinary hosts pass, and the Discord
 * sender reports the refusal as the send failure instead of calling out. Private RFC1918
 * stays allowed: signal-cli and friends legitimately live on the compose network.
 */
import { describe, it, expect, jest } from '@jest/globals';

const posted: string[] = [];
jest.unstable_mockModule('axios', () => ({ default: { post: async (url: string) => { posted.push(url); return { status: 204 }; } } }));
jest.unstable_mockModule('../src/utils/encryption.js', () => ({ decrypt: (v: string | null) => v, encrypt: (v: string) => v }));

const { assertPublicWebhookUrl, buildSsrfBlocklist, resolveGuardedIp } = await import('../src/services/ssrfGuard.js');
const { sendDiscord } = await import('../src/services/notification/discordSender.js');

describe('assertPublicWebhookUrl', () => {
  it.each(['http://127.0.0.1/hook', 'http://169.254.169.254/latest/meta-data', 'http://[::1]:8080/x', 'http://0.0.0.0/x'])('%s → refused (blocked address)', async (url) => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(assertPublicWebhookUrl(url, 'Webhook')).rejects.toThrow(/blocked address/);
    warn.mockRestore();
  });
  it('a private RFC1918 target stays ALLOWED (signal-cli on the compose network) and a public IP passes', async () => {
    await expect(assertPublicWebhookUrl('http://10.0.10.5:8080/v2/send', 'Signal API URL')).resolves.toBeUndefined();
    await expect(assertPublicWebhookUrl('https://203.0.113.10/hook', 'Webhook')).resolves.toBeUndefined();
  });
  it('non-http schemes and garbage are refused', async () => {
    await expect(assertPublicWebhookUrl('file:///etc/passwd', 'Webhook')).rejects.toThrow(/only http\(s\)/);
    await expect(assertPublicWebhookUrl('not a url', 'Webhook')).rejects.toThrow(/invalid URL/);
  });
  it('the health check variant still blocks private ranges when asked to', async () => {
    const strict = buildSsrfBlocklist({ blockPrivate: true });
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await resolveGuardedIp('10.0.0.5', strict, 'HealthCheck')).toBeNull();
    expect(await resolveGuardedIp('203.0.113.10', strict, 'HealthCheck')).toBe('203.0.113.10');
    warn.mockRestore();
  });
});

describe('discord sender', () => {
  const channel = (url: string) => ({ discordWebhookUrl: url, discordUsername: null, discordAvatarUrl: null }) as never;
  it('loopback webhook → failure result naming the block, axios never called', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await sendDiscord(channel('http://127.0.0.1:9999/hook'), 'subj', 'msg');
    expect(r).toEqual([{ recipient: 'discord-webhook', success: false, error: expect.stringMatching(/blocked address/) }]);
    expect(posted).toEqual([]);
    warn.mockRestore();
  });
  it('an ordinary webhook is sent', async () => {
    const r = await sendDiscord(channel('https://203.0.113.10/api/webhooks/1/x'), 'subj', 'msg');
    expect(r).toEqual([{ recipient: 'discord-webhook', success: true }]);
    expect(posted).toHaveLength(1);
  });
});
