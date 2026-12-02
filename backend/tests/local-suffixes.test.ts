// SPDX-License-Identifier: AGPL-3.0-or-later
/** Split-DNS S6 — dnsLocalSuffixes is wired: dnsService.isLocalDomain reads the setting (default = historical constant), live-updated. */
import { describe, it, expect, jest } from '@jest/globals';

let settings: Record<string, unknown> = {};
const listeners: Array<(s: Record<string, unknown>) => void> = [];
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({
  getSettings: async () => settings,
  refreshSettings: async () => settings,
  onSettingsChange: (l: (s: Record<string, unknown>) => void) => { listeners.push(l); return () => {}; },
  resolveTraefikImage: async () => 'traefik:v3',
}));
const { initLocalSuffixes, applyLocalSuffixes, getLocalSuffixes, isLocalSuffixName, DEFAULT_LOCAL_SUFFIXES } = await import('../src/services/dns/localSuffixes.js');
const dnsService = (await import('../src/services/dnsService.js')).default;

describe('local suffixes setting', () => {
  it('defaults to the historical constant when the setting is empty or absent', async () => {
    settings = {};
    await initLocalSuffixes();
    expect(getLocalSuffixes()).toEqual([...DEFAULT_LOCAL_SUFFIXES]);
    expect(dnsService.isLocalDomain('nas.lan')).toBe(true);
    expect(dnsService.isLocalDomain('lab.example.fr')).toBe(false);
    expect(applyLocalSuffixes({ dnsLocalSuffixes: [] })).toEqual([...DEFAULT_LOCAL_SUFFIXES]);
  });

  it('reads the setting (normalized: leading dot, lower-case, dedup) and follows live changes', () => {
    applyLocalSuffixes({ dnsLocalSuffixes: ['.lan', 'Home', '.lan', ' .corp '] });
    expect(getLocalSuffixes()).toEqual(['.lan', '.home', '.corp']);
    expect(dnsService.isLocalDomain('srv.CORP')).toBe(true);
    expect(dnsService.isLocalDomain('box.local')).toBe(false); // no longer configured
    listeners.forEach(l => l({ dnsLocalSuffixes: ['.internal'] }));
    expect(isLocalSuffixName('x.internal')).toBe(true);
    expect(isLocalSuffixName('nas.lan')).toBe(false);
    expect((dnsService as unknown as { getStatus: unknown }).getStatus).toBeDefined();
  });
});
