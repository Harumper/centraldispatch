// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte, lot 1 — the settings sections as data, shared by the contextual sidebar and the page.
 * Each section is a sub-route `/settings/<key>`; the historical `?tab=<key>` deep links redirect to it.
 * Lot 1 is chrome only: the sections are the historical tabs, their content unchanged.
 * Lot 2: the personal tab left for `/account` (ACCOUNT_PATH); lot 4: the target sections (MOVED: where the others went).
 */
import { Cog6ToothIcon, ShieldCheckIcon, GlobeAltIcon, CircleStackIcon, KeyIcon, SignalIcon, LockClosedIcon } from '@heroicons/react/24/outline';

export type SettingsSectionKey = 'system' | 'certificates' | 'dns' | 'vpn' | 'auth' | 'monitoring' | 'data';
export type SettingsGroup = 'app';

export interface SettingsSection {
  key: SettingsSectionKey;
  icon: React.ComponentType<{ className?: string }>;
  group: SettingsGroup;
  /** Pro / opt-in module the section needs (hidden while the server does not report it). */
  feature?: 'vpn';
}

/** Lot 4 — the target sections: System, Certificates, DNS & network (+ VPN, opt-in), Access, Monitoring, Data. */
export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { key: 'system', icon: Cog6ToothIcon, group: 'app' },
  { key: 'certificates', icon: ShieldCheckIcon, group: 'app' },
  { key: 'dns', icon: GlobeAltIcon, group: 'app' },
  { key: 'vpn', icon: LockClosedIcon, group: 'app', feature: 'vpn' },
  { key: 'auth', icon: KeyIcon, group: 'app' },
  { key: 'monitoring', icon: SignalIcon, group: 'app' },
  { key: 'data', icon: CircleStackIcon, group: 'app' },
];

export const SETTINGS_GROUPS: readonly SettingsGroup[] = ['app'];
export const DEFAULT_SETTINGS_SECTION: SettingsSectionKey = 'system';
/** Lot 2 — the personal page (account, password, language, theme), out of the settings. */
export const ACCOUNT_PATH = '/account';

export const settingsPath = (key: SettingsSectionKey) => `/settings/${key}`;
export const isSettingsSection = (key: string | null | undefined): key is SettingsSectionKey =>
  SETTINGS_SECTIONS.some((s) => s.key === key);
export const sectionLabelKey = (key: SettingsSectionKey) => `settings:tabs.${key}`;

/**
 * Where the former tabs went (their old links keep working): lot 2 the account → `/account`; lot 4 General
 * and Containers → System, « Advanced » dissolved — its Master TLS source is in Certificates (lot 3, anchor
 * `cert-masterTls`), its HA state (Pro) in System.
 */
const MOVED: Record<string, string> = {
  account: ACCOUNT_PATH,
  general: settingsPath('system'),
  containers: settingsPath('system'),
  advanced: `${settingsPath('certificates')}#cert-masterTls`,
};

/** Where a historical section key goes: `account` to the personal page, a section to its sub-route, anything else to the default. */
export function settingsTarget(key: string | null | undefined): string {
  if (key && Object.prototype.hasOwnProperty.call(MOVED, key)) return MOVED[key];
  return settingsPath(isSettingsSection(key) ? key : DEFAULT_SETTINGS_SECTION);
}

/** Where a bare `/settings[?tab=<key>]` goes. */
export const legacySettingsTarget = (search: string): string => settingsTarget(new URLSearchParams(search).get('tab'));

/** Case- and accent-insensitive ("securite" finds "Sécurité"). */
const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

/** The sections shown in the sidebar: gated by their module, filtered by the search on their label. */
export function visibleSections(features: { vpn?: boolean }, query: string, label: (key: SettingsSectionKey) => string): SettingsSection[] {
  const q = fold(query);
  return SETTINGS_SECTIONS.filter((s) => (!s.feature || features[s.feature]) && (!q || fold(label(s.key)).includes(q)));
}
