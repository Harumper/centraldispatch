// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings pre-checks — the server's rules said ahead (the cron a little stricter: in-range fields). */
import { describe, it, expect } from 'vitest';
import { isCron, isIp, isIpRange, isSuffix } from './settingsValidation';

describe('settingsValidation', () => {
  it('IP and IP ranges (CIDR within the family)', () => {
    expect(isIp('192.168.1.10')).toBe(true);
    expect(isIp('fd00::1')).toBe(true);
    expect(isIp('300.1.1.1')).toBe(false);
    expect(isIpRange('10.0.0.0/8')).toBe(true);
    expect(isIpRange('10.0.0.0/33')).toBe(false);
    expect(isIpRange('fd00::/64')).toBe(true);
    expect(isIpRange('lan')).toBe(false);
  });
  it('local suffix: a dot first, then letters / digits / dot / dash', () => {
    expect(isSuffix('.lan')).toBe(true);
    expect(isSuffix('lan')).toBe(false);
    expect(isSuffix('.l an')).toBe(false);
  });
  it('cron: 5 or 6 fields, each in range — « 99 * * * * » is refused (the server would accept it and silently disable the job)', () => {
    expect(isCron('0 4 * * *')).toBe(true);
    expect(isCron('*/15 2-5 * * MON-FRI')).toBe(true);
    expect(isCron('0 0 4 * * *')).toBe(true);
    expect(isCron('99 * * * *')).toBe(false);
    expect(isCron('0 4 * *')).toBe(false);
    expect(isCron('0 25 * * *')).toBe(false);
  });
});
