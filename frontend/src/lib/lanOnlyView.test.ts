// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot IA-1b (B4) — lan-only as the generated config applies it: on for a localZone domain not opted out, the settings' ranges or the defaults, applied by the TLS terminator. */
import { describe, it, expect } from 'vitest';
import { lanOnlyView, DEFAULT_LAN_RANGES } from './lanOnlyView';

describe('lanOnlyView', () => {
  it('a public domain: not applicable', () => {
    expect(lanOnlyView({ localZone: false }, ['10.0.0.0/8'], 'MASTER').state).toBe('public');
  });
  it('localZone, not opted out: on, with the settings\' ranges, applied by the Master', () => {
    expect(lanOnlyView({ localZone: true }, ['10.0.60.0/24', ' '], 'MASTER')).toEqual({ state: 'on', ranges: ['10.0.60.0/24'], defaults: false, appliedBy: 'MASTER' });
  });
  it('no ranges set → the defaults (the backend\'s four), said as defaults; a Dispatcher termination applies it', () => {
    expect(lanOnlyView({ localZone: true }, [], 'DISPATCHER')).toEqual({ state: 'on', ranges: [...DEFAULT_LAN_RANGES], defaults: true, appliedBy: 'DISPATCHER' });
  });
  it('localZone opted out (disableLanOnly) → off by exception', () => {
    expect(lanOnlyView({ localZone: true, disableLanOnly: true }, null, 'MASTER').state).toBe('optedOut');
  });
});
