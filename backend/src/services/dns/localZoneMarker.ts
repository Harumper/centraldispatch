// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Split-DNS S2 — the single "resolved internally" criterion: a Technitium zone
 * of that exact name exists. Provider LOCAL (local suffix) is a
 * different thing and is not used for this flag. Technitium being down must
 * never break the domain pages: the flag then reads false everywhere.
 *
 * Config generation (S3 lan-only) must NOT fail open on a Technitium hiccup:
 * with `staleOnError` the last successfully fetched zone list is reused.
 */
import dnsService from '../dnsService.js';

let lastKnown: Set<string> | null = null;

export async function localZoneNames({ staleOnError = false }: { staleOnError?: boolean } = {}): Promise<Set<string>> {
  try {
    const zones = await dnsService.listZones();
    lastKnown = new Set(zones.map(z => String(z.name ?? '').toLowerCase()).filter(Boolean));
    return new Set(lastKnown);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (staleOnError && lastKnown) {
      console.warn(`[LocalZone] Technitium unreachable, reusing the last known zone list (${lastKnown.size} zones):`, message);
      return new Set(lastKnown);
    }
    console.warn('[LocalZone] Technitium unreachable, localZone flags read false:', message);
    return new Set();
  }
}

export function withLocalZone<T extends { name: string }>(domain: T, zones: Set<string>): T & { localZone: boolean } {
  return { ...domain, localZone: zones.has(domain.name.toLowerCase()) };
}
