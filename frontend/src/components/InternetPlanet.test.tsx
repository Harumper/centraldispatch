// SPDX-License-Identifier: AGPL-3.0-or-later
/** The Internet node is a meridian globe: a grid of longitudes/latitudes, no more land blobs. */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import InternetPlanet from './InternetPlanet';
import { TIER_STYLE } from './nodes/internetPlanet';

describe('InternetPlanet', () => {
  it('draws a meridian grid (stroked, never filled) instead of land blobs', () => {
    render(<InternetPlanet />);
    const svg = screen.getByTestId('internet-planet');
    const grid = svg.querySelector('g[clip-path]')!;
    expect(grid.querySelectorAll('ellipse')).toHaveLength(2); // longitudes
    expect(grid.querySelectorAll('path, line')).toHaveLength(4); // central meridian + equator + 2 parallels
    expect(grid.getAttribute('fill')).toBe('none'); // a grid, not spots
    expect(grid.getAttribute('stroke')).toBe(TIER_STYLE.good.land);
  });
  it('tints disc and grid by the latency tier', () => {
    render(<InternetPlanet tier="poor" testId="poor-globe" />);
    const svg = screen.getByTestId('poor-globe');
    expect(svg).toHaveAttribute('data-tier', 'poor');
    expect(svg.querySelector('circle')?.nextElementSibling); // defs then disc
    expect(svg.querySelector(`circle[fill="${TIER_STYLE.poor.ocean}"]`)).not.toBeNull();
    expect(svg.querySelector('g[clip-path]')?.getAttribute('stroke')).toBe(TIER_STYLE.poor.land);
  });
  it('spins only the meridians when connected, nothing when offline', () => {
    render(<InternetPlanet spinning testId="on" />);
    render(<InternetPlanet tier="offline" testId="off" />);
    expect(screen.getByTestId('on-meridians').getAttribute('class')).toContain('animate-spin');
    expect(screen.getByTestId('off-meridians').getAttribute('class') ?? '').not.toContain('animate-spin');
    expect(screen.getByTestId('off')).toHaveAttribute('data-spinning', 'false');
  });
  it('keeps a unique clip id per instance (several globes on one page)', () => {
    render(<><InternetPlanet testId="a" /><InternetPlanet testId="b" /></>);
    const id = (t: string) => screen.getByTestId(t).querySelector('clipPath')!.id;
    expect(id('a')).not.toBe(id('b'));
    expect(screen.getByTestId('a').querySelector('g[clip-path]')!.getAttribute('clip-path')).toBe(`url(#${id('a')})`);
  });
});
