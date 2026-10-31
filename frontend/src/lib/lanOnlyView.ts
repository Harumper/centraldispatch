// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot IA-1b (B4) — a domain's lan-only, as the generated config applies it (backend services/traefik/lanOnly.ts), PURE and
 * read-only: on when the domain is resolved internally (a Technitium zone, `localZone`) and not opted out
 * (`disableLanOnly`); the ranges are the settings' `lanRanges`, else the defaults (the same four as the backend's
 * DEFAULT_LAN_RANGES); applied by whoever ends the public TLS (the Master, or the Dispatcher through PROXY v2).
 */
export const DEFAULT_LAN_RANGES: readonly string[] = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '100.64.0.0/10'];

export type LanOnlyState = 'on' | 'optedOut' | 'public';
export interface LanOnlyView { state: LanOnlyState; ranges: string[]; defaults: boolean; appliedBy: 'MASTER' | 'DISPATCHER' }

export function lanOnlyView(
  domain: { localZone?: boolean | null; disableLanOnly?: boolean | null },
  lanRanges: string[] | null | undefined,
  activeTermination: string | null | undefined,
): LanOnlyView {
  const set = (lanRanges ?? []).filter((r) => typeof r === 'string' && r.trim());
  const state: LanOnlyState = !domain.localZone ? 'public' : domain.disableLanOnly ? 'optedOut' : 'on';
  return { state, ranges: set.length ? set : [...DEFAULT_LAN_RANGES], defaults: !set.length, appliedBy: activeTermination === 'DISPATCHER' ? 'DISPATCHER' : 'MASTER' };
}
