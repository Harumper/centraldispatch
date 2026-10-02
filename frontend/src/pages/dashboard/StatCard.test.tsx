// SPDX-License-Identifier: AGPL-3.0-or-later
/** C2-fix — linked and bare stat tiles both fill their grid cell (equal heights), hint or not. */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { GlobeAltIcon } from '@heroicons/react/24/outline';
import StatCard from './StatCard';

describe('StatCard heights', () => {
  it('bare tile: the card itself fills the cell and centers its content', () => {
    render(<StatCard title="Routes" value={3} icon={GlobeAltIcon} color="orange" />);
    const card = screen.getByTestId('stat-card');
    expect(card.className).toContain('h-full');
    expect(card.firstElementChild!.className).toContain('items-center');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('linked tile: the link is a block filling the cell, the card fills the link; hint rendered under the value', () => {
    render(<MemoryRouter><StatCard title="WAF" value={1} icon={GlobeAltIcon} color="amber" link="/waf" hint="1 of 4 protected" /></MemoryRouter>);
    const link = screen.getByRole('link');
    expect(link.className).toBe('block h-full');
    expect(screen.getByTestId('stat-card').className).toContain('h-full');
    expect(screen.getByText('1 of 4 protected')).toBeInTheDocument();
  });
});
