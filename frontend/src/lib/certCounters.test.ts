// SPDX-License-Identifier: AGPL-3.0-or-later
/** Certificates top refonte lot 3 — the status line's counters (client-side, no API call). */
import { describe, it, expect } from 'vitest';
import { certCounters } from './certCounters';

const c = (state: string) => ({ state }) as { state: never };

describe('certCounters', () => {
  it('no certificate: zeros; not loaded yet: zeros as well', () => {
    expect(certCounters([], 0, { sort: 'expiry' })).toEqual({ listed: 0, toRenew: 0, failing: 0, filtered: false });
    expect(certCounters(undefined, 0, {})).toEqual({ listed: 0, toRenew: 0, failing: 0, filtered: false });
  });
  it('N certificates, M EXPIRING to renew; failing = the banner\'s source, whatever the list', () => {
    expect(certCounters([c('VALID'), c('EXPIRING'), c('EXPIRING'), c('FAILING'), c('RENEWING')], 1, { sort: 'name' })).toEqual({ listed: 5, toRenew: 2, failing: 1, filtered: false });
  });
  it('a filter other than the sort → the counts are the filtered list\'s (said by `filtered`)', () => {
    for (const f of [{ state: ['EXPIRING' as const] }, { expiringWithinDays: 7 }, { cran: 'MASTER' as const }, { owner: 'CONSUMER' as const }]) expect(certCounters([c('EXPIRING')], 0, f).filtered).toBe(true);
    expect(certCounters([c('EXPIRING')], 0, { sort: 'state' }).filtered).toBe(false);
  });
});
