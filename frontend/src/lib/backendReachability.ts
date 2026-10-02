// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * B3 — presentation of a backend's host reachability. A backend that was never
 * checked (`lastCheckedAt` null) is NEUTRAL: `reachable` defaults to true in the
 * DB, so trusting it painted unverified hosts green. Shared by list, grid,
 * detail header and the Health tab so they can never disagree.
 */
import type { StatusDotColor } from '../components/DataView/DataViewIcon';

export type ReachabilityState = 'reachable' | 'unreachable' | 'unchecked';

export interface ReachabilityClasses {
  state: ReachabilityState;
  /** i18n key under the `backends` namespace. */
  labelKey: `detail.${ReachabilityState}`;
  iconColor: string;
  iconBg: string;
  statusDot: StatusDotColor;
  borderColor: string;
  /** Badge / dot classes. */
  badge: string;
  dot: string;
}

export function reachabilityState(b: { reachable: boolean; lastCheckedAt?: string | null }): ReachabilityState {
  if (!b.lastCheckedAt) return 'unchecked';
  return b.reachable ? 'reachable' : 'unreachable';
}

const CLASSES: Record<ReachabilityState, Omit<ReachabilityClasses, 'state' | 'labelKey'>> = {
  reachable: { iconColor: 'text-green-400', iconBg: 'bg-green-500/20', statusDot: 'green', borderColor: 'border-green-500/30', badge: 'bg-green-500/20 text-green-400', dot: 'bg-green-400' },
  unreachable: { iconColor: 'text-red-400', iconBg: 'bg-red-500/20', statusDot: 'red', borderColor: 'border-red-500/30', badge: 'bg-red-500/20 text-red-400', dot: 'bg-red-400' },
  unchecked: { iconColor: 'text-content-secondary', iconBg: 'bg-surface-tertiary', statusDot: 'gray', borderColor: 'border-border', badge: 'bg-gray-500/20 text-gray-300', dot: 'bg-gray-400' },
};

export function reachabilityClasses(b: { reachable: boolean; lastCheckedAt?: string | null }): ReachabilityClasses {
  const state = reachabilityState(b);
  return { state, labelKey: `detail.${state}`, ...CLASSES[state] };
}
