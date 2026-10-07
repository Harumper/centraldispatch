// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
import { describe, it, expect } from 'vitest';
import { countdown, sessionStatus } from './throwawayCountdown';

const T0 = Date.parse('2026-10-13T10:00:00Z');
const at = (s: number) => new Date(T0 + s * 1000).toISOString();

describe('throwaway countdown / state', () => {
  it('mm:ss, floored at 00:00', () => {
    expect(countdown(at(600), T0)).toBe('10:00');
    expect(countdown(at(61), T0)).toBe('01:01');
    expect(countdown(at(-5), T0)).toBe('00:00');
  });
  it('the server view wins for THIS session; a relaunch (other expiry) is judged locally', () => {
    expect(sessionStatus({ sessionId: 'a', expiresAt: at(600) }, { sessionId: 'a', status: 'USED', expiresAt: at(600), pendingIp: null }, T0)).toBe('USED');
    // same expiry, other session (relaunched within the same instant): still judged locally
    expect(sessionStatus({ sessionId: 'b', expiresAt: at(600) }, { sessionId: 'a', status: 'SUPERSEDED', expiresAt: at(600), pendingIp: null }, T0)).toBe('PENDING');
  });
  it('pending past its end is expired; nothing at all → null', () => {
    expect(sessionStatus({ sessionId: 'a', expiresAt: at(600) }, null, T0 + 601_000)).toBe('EXPIRED');
    expect(sessionStatus(null, { sessionId: 'a', status: 'PENDING', expiresAt: at(-1), pendingIp: 'x' }, T0)).toBe('EXPIRED');
    expect(sessionStatus(null, null, T0)).toBeNull();
  });
});
