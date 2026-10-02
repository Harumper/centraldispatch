// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Hub zone check for `acmeDelegationZone` (lot 2 ACME).
 *
 * The delegation zone is where every public domain's `_acme-challenge` CNAME
 * points; lego writes the challenge TXT there with the emission credential
 * (settings.acmeCredentialId). The only thing this verifies is that the zone
 * EXISTS in that credential's OVH account — whether it is the right zone is the
 * operator's call. OVH being slow or unreachable must not block saving the
 * settings: it degrades to `unverified` with the reason.
 */
export interface DelegationZoneCredential { appKey: string; appSecret: string; consumerKey: string; endpoint?: string; name?: string }
export type ZoneVerification =
  | { status: 'ok' }
  | { status: 'not-in-account'; zones: string[] }
  | { status: 'unverified'; reason: string };

export const ZONE_PATTERN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
export const DEFAULT_ZONE_CHECK_TIMEOUT_MS = 8_000;

export function normalizeZone(zone: string): string {
  return zone.trim().toLowerCase().replace(/\.$/, '');
}

/** `listZones` is injected (ovhService.listDomains in prod) so the timeout/degradation path is testable without OVH. */
export async function verifyDelegationZone(
  zone: string,
  listZones: () => Promise<string[]>,
  timeoutMs = DEFAULT_ZONE_CHECK_TIMEOUT_MS,
): Promise<ZoneVerification> {
  const wanted = normalizeZone(zone);
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`OVH did not answer within ${timeoutMs}ms`)), timeoutMs);
  });
  try {
    const zones = (await Promise.race([listZones(), timeout])).map(normalizeZone);
    return zones.includes(wanted) ? { status: 'ok' } : { status: 'not-in-account', zones };
  } catch (error) {
    return { status: 'unverified', reason: error instanceof Error ? error.message : String(error) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
