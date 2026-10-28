// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte — the settings sections as data, shared by the contextual sidebar and the page.
 * Each section is a sub-route `/settings/<key>`; a long section is split in sub-sections, each a SHORT view
 * at `/settings/<key>/<sub>` (the sidebar unfolds the active section's sub-sections; entering a section
 * opens its first one). The historical `?tab=<key>` and `#cert-<key>` links redirect (MOVED, LEGACY_ANCHORS).
 */
import { Cog6ToothIcon, ShieldCheckIcon, GlobeAltIcon, CircleStackIcon, KeyIcon, SignalIcon, LockClosedIcon } from '@heroicons/react/24/outline';

export type SettingsSectionKey = 'system' | 'certificates' | 'dns' | 'vpn' | 'auth' | 'monitoring' | 'data';
export type SettingsGroup = 'app';
/** The modules a section or sub-section may need (hidden while the server does not report them). */
export type SettingsFeature = 'vpn' | 'masterHa' | 'delegation';
export type SettingsFeatures = Partial<Record<SettingsFeature, boolean>>;

export interface SettingsSubsection {
  /** URL segment (kebab-case). */
  key: string;
  /** i18n key under `settings:subsections.<section>.`. */
  i18n: string;
  feature?: SettingsFeature;
  /**
   * Routable but NOT in the sidebar nor the search — a view deferred out of the settings (its link and its old anchor
   * keep working; reached by URL). Never the first sub-section.
   */
  navHidden?: boolean;
}

export interface SettingsSection {
  key: SettingsSectionKey;
  icon: React.ComponentType<{ className?: string }>;
  group: SettingsGroup;
  feature?: SettingsFeature;
  /** A long section's short views, in order — the first one is never gated (it is the default). */
  subsections?: readonly SettingsSubsection[];
}

/** The target sections: System, Certificates, DNS & network (+ VPN, opt-in), Access, Monitoring, Data. */
export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { key: 'system', icon: Cog6ToothIcon, group: 'app', subsections: [
    { key: 'overview', i18n: 'overview' }, { key: 'updates', i18n: 'updates' },
    { key: 'traefik-image', i18n: 'traefikImage' }, { key: 'ha', i18n: 'ha', feature: 'masterHa' },
  ] },
  // Global TLS settings live HERE (the TLS page keeps the per-domain / operational side, and links back). The machine
  // identities (the former Consumers, Pro) are not a setting: the TLS page's tab (lot NAV-2: the old address redirects).
  { key: 'certificates', icon: ShieldCheckIcon, group: 'app', subsections: [
    { key: 'emission', i18n: 'emission' }, { key: 'dns-credentials', i18n: 'dnsCredentials' }, { key: 'engine', i18n: 'engine' },
    { key: 'master-tls', i18n: 'masterTls' }, { key: 'monitoring', i18n: 'monitoring' },
  ] },
  { key: 'dns', icon: GlobeAltIcon, group: 'app', subsections: [{ key: 'server', i18n: 'server' }, { key: 'local-zones', i18n: 'localZones' }] },
  { key: 'vpn', icon: LockClosedIcon, group: 'app', feature: 'vpn' },
  // Settings socle (lot 3): Access and Monitoring split in short views — the core setting first
  { key: 'auth', icon: KeyIcon, group: 'app', subsections: [
    { key: 'methods', i18n: 'methods' }, { key: 'sso', i18n: 'sso' }, { key: 'emergency', i18n: 'emergency' }, { key: 'roles', i18n: 'roles' },
  ] },
  { key: 'monitoring', icon: SignalIcon, group: 'app', subsections: [
    { key: 'health', i18n: 'health' }, { key: 'metrics', i18n: 'metrics' }, { key: 'external', i18n: 'external' },
  ] },
  { key: 'data', icon: CircleStackIcon, group: 'app', subsections: [
    { key: 'import-export', i18n: 'importExport' }, { key: 'snapshots', i18n: 'snapshots' }, { key: 'backups', i18n: 'backups' },
  ] },
];

export const SETTINGS_GROUPS: readonly SettingsGroup[] = ['app'];
export const DEFAULT_SETTINGS_SECTION: SettingsSectionKey = 'system';
/** Lot 2 — the personal page (account, password, language, theme), out of the settings. */
export const ACCOUNT_PATH = '/account';

export const settingsPath = (key: SettingsSectionKey) => `/settings/${key}`;
/** Settings › Certificates (global TLS settings), a sub-view or its first one. */
export const certSettingsPath = (sub?: string | null) => `/settings/certificates${sub ? `/${sub}` : ''}`;
export const subsectionPath = (key: SettingsSectionKey, sub: string) => `/settings/${key}/${sub}`;
export const isSettingsSection = (key: string | null | undefined): key is SettingsSectionKey =>
  SETTINGS_SECTIONS.some((s) => s.key === key);
export const sectionOf = (key: SettingsSectionKey): SettingsSection => SETTINGS_SECTIONS.find((s) => s.key === key) as SettingsSection;
export const sectionLabelKey = (key: SettingsSectionKey) => `settings:tabs.${key}`;
export const subsectionLabelKey = (key: SettingsSectionKey, sub: SettingsSubsection) => `settings:subsections.${key}.${sub.i18n}`;
/** Settings socle — the page's subtitle (under its H1): per sub-section, `index` for a single-view section. */
export const subtitleKey = (key: SettingsSectionKey, sub?: SettingsSubsection) => `settings:subtitles.${key}.${sub ? sub.i18n : 'index'}`;

const enabled = (features: SettingsFeatures, feature?: SettingsFeature) => !feature || !!features[feature];
/** A section's sub-sections the edition carries (empty for a single-view section). */
export const visibleSubsections = (key: SettingsSectionKey, features: SettingsFeatures): SettingsSubsection[] =>
  (sectionOf(key).subsections ?? []).filter((s) => enabled(features, s.feature));

/**
 * Where the former tabs went (their old links keep working): lot 2 the account → `/account`; lot 4 General
 * → System, Containers → System's updates, « Advanced » dissolved — its Master TLS source is in Certificates.
 */
const MOVED: Record<string, string> = {
  account: ACCOUNT_PATH,
  general: settingsPath('system'),
  containers: subsectionPath('system', 'updates'),
  advanced: subsectionPath('certificates', 'master-tls'),
};

/** Lot 3's in-page anchors (`/settings/certificates#cert-<key>`) → the sub-section that replaced them. */
const LEGACY_ANCHORS: Record<string, string> = {
  '#cert-emission': 'emission', '#cert-engine': 'engine', '#cert-masterTls': 'master-tls', '#cert-monitoring': 'monitoring',
  '#cert-consumers': 'consumers', // lot NAV-2: no sub-view any more — /settings/certificates/consumers redirects to the identities tab
};
export const legacyAnchorSubsection = (key: SettingsSectionKey, hash: string): string | null =>
  key === 'certificates' && Object.prototype.hasOwnProperty.call(LEGACY_ANCHORS, hash) ? LEGACY_ANCHORS[hash] : null;

/** Where a historical section key goes: `account` to the personal page, a section to its sub-route, anything else to the default. */
export function settingsTarget(key: string | null | undefined): string {
  if (key && Object.prototype.hasOwnProperty.call(MOVED, key)) return MOVED[key];
  return settingsPath(isSettingsSection(key) ? key : DEFAULT_SETTINGS_SECTION);
}

/** Where a bare `/settings[?tab=<key>]` goes. */
export const legacySettingsTarget = (search: string): string => settingsTarget(new URLSearchParams(search).get('tab'));

/** Case- and accent-insensitive ("securite" finds "Sécurité"). */
const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

export interface VisibleSection extends SettingsSection {
  /** The sub-sections to list under it: all of them, or — while searching — the matching ones. */
  shownSubsections: SettingsSubsection[];
  /** The search matched a sub-section (not the section's own label): unfold it to show where. */
  matchedBySubsection: boolean;
}

/** The sections shown in the sidebar: gated by their module, filtered by the search on section and sub-section labels. */
export function visibleSections(features: SettingsFeatures, query: string, label: (key: string) => string): VisibleSection[] {
  const q = fold(query);
  const out: VisibleSection[] = [];
  for (const s of SETTINGS_SECTIONS) {
    if (!enabled(features, s.feature)) continue;
    const subs = visibleSubsections(s.key, features).filter((sub) => !sub.navHidden); // navHidden: routable, never listed
    const own = !q || fold(label(sectionLabelKey(s.key))).includes(q);
    const matching = q ? subs.filter((sub) => fold(label(subsectionLabelKey(s.key, sub))).includes(q)) : subs;
    if (!own && matching.length === 0) continue;
    out.push({ ...s, shownSubsections: own ? subs : matching, matchedBySubsection: !own });
  }
  return out;
}
