// SPDX-License-Identifier: AGPL-3.0-or-later
/** B3 — the periodic host sweep persists reachable / lastCheckedAt / lastError for EVERY backend (not only the one someone clicked). */
import { describe, it, expect, jest } from '@jest/globals';

type Row = { id: string; host: string; reachable: boolean; lastCheckedAt: Date | null; lastError: string | null };
const rows: Row[] = [
  { id: 'b1', host: '10.0.0.5', reachable: true, lastCheckedAt: null, lastError: null },
  { id: 'b2', host: 'ghost.invalid', reachable: true, lastCheckedAt: null, lastError: null },
  { id: 'b3', host: 'boom.example', reachable: true, lastCheckedAt: null, lastError: null },
];
const update = jest.fn(async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => { Object.assign(rows.find(r => r.id === where.id)!, data); return {}; });
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { backend: { findMany: async () => rows.map(r => ({ id: r.id, host: r.host })), update } } }));
const { runBackendReachabilitySweep } = await import('../src/services/backendReachability.js');

describe('runBackendReachabilitySweep', () => {
  it('writes the outcome and the timestamp for every backend; a throwing probe → unreachable with its message, others unaffected', async () => {
    const now = new Date('2026-09-26T09:00:00Z');
    const check = jest.fn(async (host: string) => {
      if (host === 'ghost.invalid') return { reachable: false, error: 'DNS lookup failed: ENOTFOUND' };
      if (host === 'boom.example') throw new Error('socket exploded');
      return { reachable: true };
    });
    const r = await runBackendReachabilitySweep({ check, now: () => now });
    expect(r).toEqual({ checked: 3, reachable: 1, unreachable: 2 });
    expect(check).toHaveBeenCalledTimes(3);
    expect(rows.find(r => r.id === 'b1')).toMatchObject({ reachable: true, lastCheckedAt: now, lastError: null });
    expect(rows.find(r => r.id === 'b2')).toMatchObject({ reachable: false, lastCheckedAt: now, lastError: 'DNS lookup failed: ENOTFOUND' });
    expect(rows.find(r => r.id === 'b3')).toMatchObject({ reachable: false, lastCheckedAt: now, lastError: 'socket exploded' });
    expect(rows.every(x => x.lastCheckedAt !== null)).toBe(true); // no more "Never"
  });
});
