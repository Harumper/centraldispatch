// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings refonte lot 1 — the section registry (legacy redirect, search, gating) and the "back" target. */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { legacySettingsTarget, visibleSections, SETTINGS_SECTIONS } from './settingsSections';
import { isSettingsPath, rememberReturnPath, settingsReturnPath, RETURN_PATH_KEY } from './settingsReturn';

const LABELS: Record<string, string> = { general: 'Général', auth: 'Authentification', certificates: 'Certificats', dns: 'DNS', containers: 'Conteneurs', monitoring: 'Supervision', vpn: 'VPN', data: 'Données', advanced: 'Avancé', account: 'Compte' };
const keys = (q: string, vpn = false) => visibleSections({ vpn }, q, (k) => LABELS[k]).map((s) => s.key);

describe('settings sections', () => {
  it('legacy ?tab= → its sub-route; unknown or missing → General', () => {
    expect(legacySettingsTarget('?tab=account')).toBe('/account'); // lot 2: the personal page left the settings
    expect(legacySettingsTarget('?tab=advanced&x=1')).toBe('/settings/advanced');
    expect([legacySettingsTarget('?tab=../users'), legacySettingsTarget('')]).toEqual(['/settings/general', '/settings/general']);
  });
  it('the historical sections minus Account (lot 2: /account), in order; VPN only with its module', () => {
    expect(SETTINGS_SECTIONS.map((s) => s.key)).toEqual(['general', 'auth', 'certificates', 'dns', 'containers', 'monitoring', 'vpn', 'data', 'advanced']);
    expect(keys('')).not.toContain('vpn');
    expect(keys('', true)).toContain('vpn');
  });
  it('search: case- and accent-insensitive on the label; nothing matching → empty', () => {
    expect(keys('donnees')).toEqual(['data']);
    expect(keys('  CERT ')).toEqual(['certificates']);
    expect(keys('vpn')).toEqual([]); // gated even when it matches
    expect(keys('zzz')).toEqual([]);
  });
});

describe('settings return path', () => {
  beforeEach(() => sessionStorage.clear());
  it('remembers the last page outside the settings; the dashboard otherwise', () => {
    expect(settingsReturnPath()).toBe('/');
    rememberReturnPath('/domains/d1?tab=dns');
    expect(settingsReturnPath()).toBe('/domains/d1?tab=dns');
  });
  it('never returns into the settings, nor outside the app', () => {
    for (const bad of ['/settings', '/settings/dns', '/settings?tab=dns', '//evil.example', 'https://evil.example']) {
      sessionStorage.setItem(RETURN_PATH_KEY, bad);
      expect(settingsReturnPath()).toBe('/');
    }
    expect([isSettingsPath('/settings'), isSettingsPath('/settings/x'), isSettingsPath('/settingsx')]).toEqual([true, true, false]);
  });
  it('storage unavailable: no throw, the fallback applies', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(() => rememberReturnPath('/domains')).not.toThrow();
    expect(settingsReturnPath()).toBe('/');
    get.mockRestore(); set.mockRestore();
  });
});
