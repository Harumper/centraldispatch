// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** VPN JIT — the enrollment link is fetched by the REMOTE machine: warn when it cannot work from outside or is plain HTTP. */
import { describe, it, expect } from 'vitest';
import { linkWarnings, minutesLeft } from './enrollLink';

const cmd = (url: string) => `curl -fsSL "${url}/api/vpn/enroll?token=x" | sh`;

describe('linkWarnings', () => {
  it('public HTTPS → no warning', () => {
    expect(linkWarnings(cmd('https://cd.example.com'))).toEqual([]);
  });
  it('plain HTTP → key in clear', () => {
    expect(linkWarnings(cmd('http://cd.example.com'))).toEqual(['http']);
  });
  it('LAN addresses and local names cannot be reached from outside', () => {
    for (const u of ['https://192.168.1.10:23001', 'https://192.168.1.5', 'https://172.20.0.2', 'https://localhost:23001', 'https://cd.lan', 'https://nas.local', 'https://cd']) {
      expect([u, linkWarnings(cmd(u))]).toEqual([u, ['privateHost']]);
    }
    expect(linkWarnings(cmd('http://192.168.1.10:23001'))).toEqual(['http', 'privateHost']);
    expect(linkWarnings(cmd('https://172.32.0.1'))).toEqual([]); // outside 172.16/12
  });
});

describe('minutesLeft', () => {
  it('rounds up, never negative', () => {
    const now = Date.parse('2026-10-06T12:00:00Z');
    expect(minutesLeft('2026-10-06T12:10:00Z', now)).toBe(10);
    expect(minutesLeft('2026-10-06T12:00:30Z', now)).toBe(1);
    expect(minutesLeft('2026-10-06T11:59:00Z', now)).toBe(0);
  });
});
