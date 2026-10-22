// SPDX-License-Identifier: AGPL-3.0-or-later
/** Split-DNS S4: the scheduled local-check status surfaces on the list, the grid and the detail header (with the last-check date). */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import DomainListItem from './DomainListItem';
import DomainGridItem from './DomainGridItem';
import LocalCheckBadge from './LocalCheckBadge';
import { localCheckBadgeSpec } from '../../lib/localCheck';
import type { DomainWithCounts } from './types';
import type { TFunction } from 'i18next';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, d?: string | Record<string, unknown>) => (typeof d === 'string' ? d : k) }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const base = { id: 'd1', name: 'lab.example.fr', certificateType: 'LETSENCRYPT', syncStatus: 'OK', routes: [], forceHttps: true, wwwRedirect: 'NONE', localZone: true } as unknown as DomainWithCounts;
const wrap = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);
const t = ((k: string) => k) as unknown as TFunction;

describe('local check status', () => {
  it('list item: status badge when monitored, none before the first check or off a local zone', () => {
    const a = wrap(<DomainListItem domain={{ ...base, localCheckStatus: 'TXT_MISSING', localCheckedAt: '2026-09-26T04:00:00Z' }} />);
    expect(screen.getByText('domains:localCheck.TXT_MISSING')).toBeInTheDocument();
    a.unmount();
    const b = wrap(<DomainListItem domain={{ ...base, localCheckStatus: null }} />);
    expect(screen.queryByText(/domains:localCheck/)).toBeNull();
    b.unmount();
    wrap(<DomainListItem domain={{ ...base, localZone: false, localCheckStatus: 'OK' }} />);
    expect(screen.queryByText(/domains:localCheck/)).toBeNull();
  });

  it('grid item: CASCADE_LEAK badge in red', () => {
    wrap(<DomainGridItem domain={{ ...base, localCheckStatus: 'CASCADE_LEAK' }} />);
    expect(screen.getByText('domains:localCheck.CASCADE_LEAK')).toBeInTheDocument();
    expect(localCheckBadgeSpec({ localZone: true, localCheckStatus: 'CASCADE_LEAK' }, t)!.className).toContain('danger');
    expect(localCheckBadgeSpec({ localZone: true, localCheckStatus: 'OK' }, t)!.className).toContain('success');
    expect(localCheckBadgeSpec({ localZone: true, localCheckStatus: 'DNS_DOWN' }, t)!.className).toContain('danger');
    expect(localCheckBadgeSpec({ localZone: true, localCheckStatus: 'TXT_MISSING' }, t)!.className).toContain('badge-warning');
  });

  it('detail badge: button with the last-check tooltip, click opens the DNS tab; hidden when not monitored', async () => {
    const onClick = vi.fn();
    render(<LocalCheckBadge localZone localCheckStatus="DNS_DOWN" localCheckedAt="2026-09-26T04:00:00Z" onClick={onClick} />);
    const btn = screen.getByRole('button', { name: 'domains:localCheck.label: domains:localCheck.DNS_DOWN' });
    expect(btn).toHaveAttribute('title', expect.stringContaining('domains:localCheck.lastCheck'));
    await userEvent.setup().click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
    const { container } = render(<LocalCheckBadge localZone={false} localCheckStatus="OK" />);
    expect(container).toBeEmptyDOMElement();
  });
});
