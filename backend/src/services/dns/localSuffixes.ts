// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Split-DNS S6 — the local suffixes (.lan, .local…) come from the
 * `AppSettings.dnsLocalSuffixes` setting (previously a dead setting: dnsService
 * read a hard-coded constant). The list is cached so `isLocalSuffixName` stays
 * synchronous on hot paths; `initLocalSuffixes` loads it at boot and follows
 * settings changes. Default = the historical constant.
 */
import { onSettingsChange, getSettings } from '../appSettingsService.js';

export const DEFAULT_LOCAL_SUFFIXES: readonly string[] = ['.local', '.lan', '.home', '.internal', '.test', '.localhost'];

let current: string[] = [...DEFAULT_LOCAL_SUFFIXES];

function normalize(list: unknown): string[] {
  if (!Array.isArray(list)) return [...DEFAULT_LOCAL_SUFFIXES];
  const clean = list
    .filter((s): s is string => typeof s === 'string')
    .map(s => s.trim().toLowerCase())
    .filter(s => s.length > 1)
    .map(s => (s.startsWith('.') ? s : `.${s}`));
  return clean.length > 0 ? [...new Set(clean)] : [...DEFAULT_LOCAL_SUFFIXES];
}

/** Apply a settings row (exported for tests and for the boot sequence). */
export function applyLocalSuffixes(settings: { dnsLocalSuffixes?: unknown } | null | undefined): string[] {
  current = normalize(settings?.dnsLocalSuffixes);
  return [...current];
}

export function getLocalSuffixes(): string[] {
  return [...current];
}

/** A name ends with one of the configured local suffixes (case-insensitive). */
export function isLocalSuffixName(name: string): boolean {
  const n = name.trim().toLowerCase();
  return current.some(suffix => n.endsWith(suffix));
}

export async function initLocalSuffixes(): Promise<void> {
  try {
    applyLocalSuffixes(await getSettings());
  } catch (err) {
    console.error('[LocalSuffixes] Boot load failed, using defaults:', (err as Error).message);
  }
  onSettingsChange(s => { applyLocalSuffixes(s); });
}
