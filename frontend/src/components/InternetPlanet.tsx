// SPDX-License-Identifier: AGPL-3.0-or-later
import { useId } from 'react';
import { TIER_STYLE, type LatencyTier } from './nodes/internetPlanet';

interface Props {
  tier?: LatencyTier;
  className?: string;
  testId?: string;
}

/**
 * The Internet globe: a STATIC disc tinted by the latency tier, crossed by a meridian/
 * parallel grid (the universal internet symbol — the emoji globe, which does not spin).
 * A flat 2D rotation read as a clock hand, so connectivity is conveyed by the Connected
 * badge, the live latency and the animated edge — never by rotation. Pure SVG (no React
 * Flow, no API): shared by the canvas Internet node and the setup diagrams.
 * TIER_STYLE.ocean fills the disc, TIER_STYLE.land draws the grid.
 */
export default function InternetPlanet({ tier = 'good', className = 'h-8 w-8 mr-3', testId = 'internet-planet' }: Props) {
  const c = TIER_STYLE[tier];
  const clip = `planet-clip-${useId().replace(/:/g, '')}`; // unique per instance: several globes may share a page
  return (
    <svg viewBox="0 0 32 32" className={className} data-testid={testId} data-tier={tier} aria-hidden="true">
      <defs><clipPath id={clip}><circle cx="16" cy="16" r="13" /></clipPath></defs>
      <circle cx="16" cy="16" r="13" fill={c.ocean} />
      <g clipPath={`url(#${clip})`} stroke={c.land} strokeWidth="1.1" fill="none">
        {/* Meridians (longitudes) — static, like the emoji globe. */}
        <g data-testid={`${testId}-meridians`}>
          <line x1="16" y1="3" x2="16" y2="29" />
          <ellipse cx="16" cy="16" rx="5" ry="13" />
          <ellipse cx="16" cy="16" rx="9.5" ry="13" />
        </g>
        {/* Parallels (latitudes) stay horizontal; the outer ones bow away from the equator. */}
        <line x1="3" y1="16" x2="29" y2="16" />
        <path d="M 4.5 10 Q 16 7.8 27.5 10" />
        <path d="M 4.5 22 Q 16 24.2 27.5 22" />
      </g>
      <circle cx="16" cy="16" r="13" fill="none" stroke={c.land} strokeOpacity="0.6" strokeWidth="1.2" />
    </svg>
  );
}
