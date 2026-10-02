// SPDX-License-Identifier: AGPL-3.0-or-later
/** Internet planet tiers: green under 50 ms, amber under 150 ms, red above, grey when offline (and stopped). */
import { describe, it, expect } from 'vitest';
import { latencyTier, TIER_STYLE, LATENCY_GOOD_MS, LATENCY_FAIR_MS } from './internetPlanet';

describe('latencyTier', () => {
  it('maps latency to a tier with the documented thresholds; offline wins over any latency', () => {
    expect([LATENCY_GOOD_MS, LATENCY_FAIR_MS]).toEqual([50, 150]);
    expect(latencyTier(12, true)).toBe('good');
    expect(latencyTier(49, true)).toBe('good');
    expect(latencyTier(50, true)).toBe('fair');
    expect(latencyTier(149, true)).toBe('fair');
    expect(latencyTier(150, true)).toBe('poor');
    expect(latencyTier(900, true)).toBe('poor');
    expect(latencyTier(null, true)).toBe('good'); // first probe not back yet
    expect(latencyTier(12, false)).toBe('offline');
  });
  it('every tier has a palette', () => {
    for (const t of ['good', 'fair', 'poor', 'offline'] as const) expect(TIER_STYLE[t].ocean).toMatch(/^#/);
  });
});
