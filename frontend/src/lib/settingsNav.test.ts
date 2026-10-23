// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings refonte — the section registry (redirects, sub-sections and their gating, search) and the "back" target. */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { legacyAnchorSubsection, legacySettingsTarget, visibleSections, visibleSubsections, SETTINGS_SECTIONS } from './settingsSections';
import { isSettingsPath, rememberReturnPath, settingsReturnPath, RETURN_PATH_KEY } from './settingsReturn';

const LABELS: Record<string, string> = {
  'settings:subsections.certificates.consumers': 'Consumers',
  'settings:tabs.system': 'Système', 'settings:tabs.auth': 'Accès', 'settings:tabs.certificates': 'Certificats', 'settings:tabs.dns': 'DNS & réseau',
  'settings:tabs.monitoring': 'Supervision', 'settings:tabs.vpn': 'VPN', 'settings:tabs.data': 'Données',
  'settings:subsections.certificates.masterTls': 'Source TLS du Master', 'settings:subsections.system.traefikImage': 'Image Traefik',
};
const label = (k: string) => LABELS[k] ?? k;
const search = (q: string, f = {}) => visibleSections(f, q, label).map((s) => [s.key, s.shownSubsections.map((x) => x.key)]);

describe('settings sections', () => {
  it('legacy ?tab= → its sub-route; moved tabs to their new place; unknown or missing → System', () => {
    expect(legacySettingsTarget('?tab=account')).toBe('/account');
    expect(legacySettingsTarget('?tab=dns&x=1')).toBe('/settings/dns');
    expect(['general', 'containers', 'advanced'].map((k) => legacySettingsTarget(`?tab=${k}`))).toEqual(['/settings/system', '/settings/system/updates', '/settings/certificates/master-tls']);
    expect([legacySettingsTarget('?tab=../users'), legacySettingsTarget('?tab=constructor'), legacySettingsTarget('')]).toEqual(['/settings/system', '/settings/system', '/settings/system']);
  });
  it('the target sections in order; VPN only with its module', () => {
    expect(SETTINGS_SECTIONS.map((s) => s.key)).toEqual(['system', 'certificates', 'dns', 'vpn', 'auth', 'monitoring', 'data']);
    expect(search('').map(([k]) => k)).not.toContain('vpn');
    expect(search('', { vpn: true }).map(([k]) => k)).toContain('vpn');
  });
  it('sub-sections per section, gated per sub-section (HA: masterHa, Consumers: delegation); the first is never gated', () => {
    expect(visibleSubsections('system', {}).map((s) => s.key)).toEqual(['overview', 'updates', 'traefik-image']);
    expect(visibleSubsections('system', { masterHa: true }).map((s) => s.key)).toContain('ha');
    // global TLS settings are back home: Settings › Certificates, the DNS credentials their own view
    expect(visibleSubsections('certificates', {}).map((s) => s.key)).toEqual(['emission', 'dns-credentials', 'engine', 'master-tls', 'monitoring']);
    expect(visibleSubsections('certificates', { delegation: true }).map((s) => s.key)).toContain('consumers');
    // Consumers is not a setting: still routable with its module (above), but never in the sidebar nor the search
    expect(search('', { delegation: true }).find(([k]) => k === 'certificates')![1]).toEqual(['emission', 'dns-credentials', 'engine', 'master-tls', 'monitoring']);
    expect(search('consum', { delegation: true })).toEqual([]);
    expect(visibleSubsections('monitoring', {}).map((s) => s.key)).toEqual(['health', 'metrics', 'external']); // settings socle lot 3: the core setting first
    expect(visibleSubsections('auth', {}).map((s) => s.key)).toEqual(['methods', 'sso', 'emergency', 'roles']);
    for (const s of SETTINGS_SECTIONS) expect(s.subsections?.[0]?.feature).toBeUndefined();
  });
  it('lot 3 anchors map to their sub-section (Certificates only)', () => {
    expect([legacyAnchorSubsection('certificates', '#cert-masterTls'), legacyAnchorSubsection('certificates', '#nope'), legacyAnchorSubsection('system', '#cert-engine')]).toEqual(['master-tls', null, null]);
  });
  it('search: case- and accent-insensitive on section AND sub-section labels; a sub-section match keeps only the matching ones', () => {
    expect(search('donnees')).toEqual([['data', ['import-export', 'snapshots', 'backups']]]);
    expect(search('systeme')[0][0]).toBe('system');
    expect(search('source tls')).toEqual([['certificates', ['master-tls']]]);
    expect(search('IMAGE')).toEqual([['system', ['traefik-image']]]);
    expect(search('vpn')).toEqual([]); // gated even when it matches
    expect(search('zzz')).toEqual([]);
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
