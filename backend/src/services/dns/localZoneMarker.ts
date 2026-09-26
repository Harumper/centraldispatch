/**
 * Split-DNS S2 — the single "resolved internally" criterion: a Technitium zone
 * of that exact name exists. Provider LOCAL (local suffix, mkcert) is a
 * different thing and is not used for this flag. Technitium being down must
 * never break the domain pages: the flag then reads false everywhere.
 */
import dnsService from '../dnsService.js';

export async function localZoneNames(): Promise<Set<string>> {
  try {
    const zones = await dnsService.listZones();
    return new Set(zones.map(z => String(z.name ?? '').toLowerCase()).filter(Boolean));
  } catch (error) {
    console.warn('[LocalZone] Technitium unreachable, localZone flags read false:', error instanceof Error ? error.message : String(error));
    return new Set();
  }
}

export function withLocalZone<T extends { name: string }>(domain: T, zones: Set<string>): T & { localZone: boolean } {
  return { ...domain, localZone: zones.has(domain.name.toLowerCase()) };
}
