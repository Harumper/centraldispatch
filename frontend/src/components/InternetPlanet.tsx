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
 * The Internet planet: ocean disc tinted by the latency tier, land masses slowly rotating while
 * connected. Pure SVG (no React Flow, no API): shared by the canvas Internet node and the setup
 * diagrams so both speak the same visual language.
 */
export default function InternetPlanet({ tier = 'good', spinning = false, className = 'h-8 w-8 mr-3', testId = 'internet-planet' }: Props) {
  const c = TIER_STYLE[tier];
  const clip = `planet-clip-${useId().replace(/:/g, '')}`; // unique per instance: several planets may share a page
  return (
    <svg viewBox="0 0 32 32" className={className} data-testid={testId} data-tier={tier} data-spinning={spinning} aria-hidden="true">
      <defs><clipPath id={clip}><circle cx="16" cy="16" r="13" /></clipPath></defs>
      <circle cx="16" cy="16" r="13" fill={c.ocean} />
      <g clipPath={`url(#${clip})`} className={clsx(spinning && 'animate-spin')} style={{ transformOrigin: '16px 16px', animationDuration: '14s' }}>
        <ellipse cx="10" cy="11" rx="5" ry="3.2" fill={c.land} />
        <ellipse cx="22" cy="18" rx="4.5" ry="3" fill={c.land} />
        <ellipse cx="12" cy="23" rx="3.5" ry="2" fill={c.land} />
        <ellipse cx="26" cy="8" rx="2.2" ry="1.6" fill={c.land} />
      </g>
      <circle cx="16" cy="16" r="13" fill="none" stroke={c.land} strokeOpacity="0.5" strokeWidth="1" />
    </svg>
  );
}
