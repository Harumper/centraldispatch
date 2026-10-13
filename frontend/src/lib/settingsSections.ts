// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte, lot 1 — the settings sections as data, shared by the contextual sidebar and the page.
 * Each section is a sub-route `/settings/<key>`; the historical `?tab=<key>` deep links redirect to it.
 * Lot 1 is chrome only: the sections are the historical tabs, their content unchanged.
 * Lot 2: the personal tab left for `/account` (ACCOUNT_PATH); its old links redirect there.
 */
import {
  Cog6ToothIcon, ShieldCheckIcon, GlobeAltIcon, CircleStackIcon, ServerStackIcon,
  KeyIcon, SignalIcon, LockClosedIcon, WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';

export type SettingsSectionKey = 'general' | 'auth' | 'certificates' | 'dns' | 'containers' | 'monitoring' | 'vpn' | 'data' | 'advanced';
export type SettingsGroup = 'system';

export interface SettingsSection {
  key: SettingsSectionKey;
  icon: React.ComponentType<{ className?: string }>;
  group: SettingsGroup;
  /** Pro / opt-in module the section needs (hidden while the server does not report it). */
  feature?: 'vpn';
}

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { key: 'general', icon: Cog6ToothIcon, group: 'system' },
  { key: 'auth', icon: KeyIcon, group: 'system' },
  { key: 'certificates', icon: ShieldCheckIcon, group: 'system' },
  { key: 'dns', icon: GlobeAltIcon, group: 'system' },
  { key: 'containers', icon: ServerStackIcon, group: 'system' },
  { key: 'monitoring', icon: SignalIcon, group: 'system' },
  { key: 'vpn', icon: LockClosedIcon, group: 'system', feature: 'vpn' },
  { key: 'data', icon: CircleStackIcon, group: 'system' },
  { key: 'advanced', icon: WrenchScrewdriverIcon, group: 'system' },
];

export const SETTINGS_GROUPS: readonly SettingsGroup[] = ['system'];
export const DEFAULT_SETTINGS_SECTION: SettingsSectionKey = 'general';
/** Lot 2 — the personal page (account, password, language, theme), out of the settings. */
export const ACCOUNT_PATH = '/account';

export const settingsPath = (key: SettingsSectionKey) => `/settings/${key}`;
export const isSettingsSection = (key: string | null | undefined): key is SettingsSectionKey =>
  SETTINGS_SECTIONS.some((s) => s.key === key);
export const sectionLabelKey = (key: SettingsSectionKey) => `settings:tabs.${key}`;

/** Where a historical section key goes: `account` to the personal page, a section to its sub-route, anything else to the default. */
export function settingsTarget(key: string | null | undefined): string {
  if (key === 'account') return ACCOUNT_PATH;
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
