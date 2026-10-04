// SPDX-License-Identifier: AGPL-3.0-or-later
import { useId } from 'react';
import clsx from 'clsx';
import { TIER_STYLE, type LatencyTier } from './nodes/internetPlanet';

interface Props {
  tier?: LatencyTier;
  spinning?: boolean;
  className?: string;
  testId?: string;
}

/**
 * The Internet globe: a disc tinted by the latency tier, crossed by a meridian/parallel grid
 * (the universal internet symbol — the emoji globe). The meridians spin slowly while connected;
 * the parallels stay horizontal so the sphere keeps reading as a globe. Pure SVG (no React Flow,
 * no API): shared by the canvas Internet node and the setup diagrams so both speak the same
 * visual language. TIER_STYLE.ocean fills the disc, TIER_STYLE.land draws the grid.
 */
export default function InternetPlanet({ tier = 'good', spinning = false, className = 'h-8 w-8 mr-3', testId = 'internet-planet' }: Props) {
  const c = TIER_STYLE[tier];
  const clip = `planet-clip-${useId().replace(/:/g, '')}`; // unique per instance: several globes may share a page
  return (
    <svg viewBox="0 0 32 32" className={className} data-testid={testId} data-tier={tier} data-spinning={spinning} aria-hidden="true">
      <defs><clipPath id={clip}><circle cx="16" cy="16" r="13" /></clipPath></defs>
      <circle cx="16" cy="16" r="13" fill={c.ocean} />
      <g clipPath={`url(#${clip})`} stroke={c.land} strokeWidth="1.1" fill="none">
        {/* Meridians (longitudes): a slow spin reads as the globe turning. */}
        <g data-testid={`${testId}-meridians`} className={clsx(spinning && 'animate-spin')} style={{ transformOrigin: '16px 16px', animationDuration: '14s' }}>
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
