// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * WAF list — the cards' look, in Domains' language (lib/cardHealth: the lateral stripe and the status dot), from the
 * REAL container state: green = running and blocking; yellow = running in detection only, or wanted but not deployed;
 * red = degraded (stopped / gone / unreadable); gray = no WAF domain. And the identity of a one-domain card: the
 * domain first, the Dispatcher's name only when it says something more.
 */
import type { HealthLevel } from './cardHealth';
import type { WafStatusData } from '../hooks/useWafStatus';

export function wafCardLevel(on: boolean, status: WafStatusData['status'] | undefined, domains: ReadonlyArray<{ wafEnabled?: boolean | null; wafMode?: string | null }>, isError = false): HealthLevel {
  if (!on) return 'gray';
  if (isError || status === 'STOPPED' || status === 'NOT_FOUND') return 'red';
  if (status !== 'RUNNING') return 'yellow'; // NOT_DEPLOYED, or still loading: wanted, not up
  const wafOn = domains.filter((d) => d.wafEnabled);
  return wafOn.length > 0 && wafOn.every((d) => d.wafMode === 'DETECT') ? 'yellow' : 'green';
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** The Dispatcher's name repeats the domain (`gamma-shop.com` / `gamma-shop.com`, `betacorp` / `betacorp.com`): show it once. */
export function sameIdentity(dispatcher: string, domain: string): boolean {
  const n = squash(dispatcher);
  return n === squash(domain) || n === squash(domain.split('.')[0] ?? '');
}
