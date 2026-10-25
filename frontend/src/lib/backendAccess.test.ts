// SPDX-License-Identifier: AGPL-3.0-or-later
/** P1 v2 — the access rule of a scoped operator's screens (the server enforces the same). */
import { describe, it, expect } from 'vitest';
import { canEditBackend, isLocked, portAllowed, portRange, accessBadgeOf } from './backendAccess';

const t = (k: string, o?: Record<string, unknown>) => `${k}${o ? ` ${o.start}-${o.end}` : ''}`;
describe('backendAccess', () => {
  it('unrestricted (no access field: admin, unscoped): everything', () => {
    expect([canEditBackend(undefined), isLocked(undefined), portAllowed(undefined, 1), accessBadgeOf(undefined, t)]).toEqual([true, false, true, null]);
  });
  it('FULL edits; its optional range bounds the ports', () => {
    expect(canEditBackend({ mode: 'FULL', portStart: null, portEnd: null })).toBe(true);
    expect(portAllowed({ mode: 'FULL', portStart: null, portEnd: null }, 12345)).toBe(true);
    expect([portAllowed({ mode: 'FULL', portStart: 8000, portEnd: 8099 }, 8050), portAllowed({ mode: 'FULL', portStart: 8000, portEnd: 8099 }, 7000)]).toEqual([true, false]);
  });
  it('PORT_SCOPED: never edited, ports within its range only (none without a range)', () => {
    const a = { mode: 'PORT_SCOPED' as const, portStart: 9000, portEnd: 9009 };
    expect([canEditBackend(a), portAllowed(a, 9005), portAllowed(a, 9010), portRange(a)]).toEqual([false, true, false, [9000, 9009]]);
    expect(portAllowed({ mode: 'PORT_SCOPED', portStart: null, portEnd: null }, 9000)).toBe(false);
    expect(accessBadgeOf(a, t)).toEqual({ label: 'backends:access.ports 9000-9009', className: 'badge-info' });
  });
  it('LOCKED: read-only, no port at all', () => {
    const a = { mode: 'LOCKED' as const, portStart: null, portEnd: null };
    expect([canEditBackend(a), isLocked(a), portAllowed(a, 80)]).toEqual([false, true, false]);
    expect(accessBadgeOf(a, t)).toEqual({ label: 'backends:access.locked', className: 'badge-warning' });
  });
});
