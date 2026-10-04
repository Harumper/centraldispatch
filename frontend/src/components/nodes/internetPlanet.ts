// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Internet node — latency tiers for the animated planet. Thresholds: a LAN-side /health round
 * trip is typically well under 50 ms; 50–150 ms means a slow link; above that something is wrong.
 */
export type LatencyTier = 'good' | 'fair' | 'poor' | 'offline';

export interface LocalLatency {
  online: boolean;
  /** Browser → server round trip in ms (NOT the server's internet latency), null when offline. */
  latencyMs: number | null;
}

export const LATENCY_GOOD_MS = 50;
export const LATENCY_FAIR_MS = 150;

export function latencyTier(latencyMs: number | null, online: boolean): LatencyTier {
  if (!online) return 'offline';
  if (latencyMs === null || latencyMs < LATENCY_GOOD_MS) return 'good';
  if (latencyMs < LATENCY_FAIR_MS) return 'fair';
  return 'poor';
}

/** Planet fill (ocean) and land colours, plus the text/badge classes of the latency pill. */
export const TIER_STYLE: Record<LatencyTier, { ocean: string; land: string; text: string; badge: string }> = {
  good: { ocean: '#34d399', land: '#065f46', text: 'text-emerald-400', badge: 'bg-emerald-500/20 text-emerald-300' },
  fair: { ocean: '#fbbf24', land: '#92400e', text: 'text-amber-400', badge: 'bg-amber-500/20 text-amber-300' },
  poor: { ocean: '#f87171', land: '#7f1d1d', text: 'text-red-400', badge: 'bg-red-500/20 text-red-300' },
  offline: { ocean: '#9ca3af', land: '#4b5563', text: 'text-gray-400', badge: 'bg-gray-500/20 text-gray-300' },
};

/**
 * One browser → server round-trip measurement through the shared Axios client (never a
 * raw fetch). Never throws: a failed probe is { online: false }. Shared by the Internet
 * node (30 s polling via React Query) and the Internet popover (G2).
 */
export async function measureApiLatency(): Promise<LocalLatency> {
  const { systemApi } = await import('../../services/api');
  const start = Date.now();
  try {
    await systemApi.getHealth();
    return { online: true, latencyMs: Date.now() - start };
  } catch {
    return { online: false, latencyMs: null };
  }
}
