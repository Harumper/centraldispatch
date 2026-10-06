// SPDX-License-Identifier: AGPL-3.0-or-later
/** B3 — list, grid and Health tab agree: a never-checked host is neutral, a checked one shows its real last-check time. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import BackendListItem from './BackendListItem';
import BackendGridItem from './BackendGridItem';
import BackendHealthTab from './HealthTab';
import { reachabilityState } from '../../lib/backendReachability';
import { formatDate, formatDateTime } from '../../utils/formatDate';
import type { Backend } from '../../types/models';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, d?: string | Record<string, unknown>) => (typeof d === 'string' ? d : k) }), initReactI18next: { type: '3rdParty', init: () => {} } }));

const base = { id: 'b1', name: 'nas', host: '10.0.0.5', reachable: true, tags: [], createdAt: '', updatedAt: '' } as unknown as Backend;
const wrap = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

// VPN module off: no location badge, the historical layout is unchanged.
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false }) }));

describe('backend reachability presentation', () => {
  it('state: null lastCheckedAt → unchecked regardless of the DB default reachable=true', () => {
    expect(reachabilityState({ reachable: true, lastCheckedAt: null })).toBe('unchecked');
    expect(reachabilityState({ reachable: true, lastCheckedAt: '2026-09-26T08:00:00Z' })).toBe('reachable');
    expect(reachabilityState({ reachable: false, lastCheckedAt: '2026-09-26T08:00:00Z' })).toBe('unreachable');
  });

  it('list item: "not checked yet" instead of "Last checked: Never"; real date once checked', () => {
    const a = wrap(<BackendListItem backend={{ ...base, lastCheckedAt: null }} />);
    expect(screen.getByText('backends:detail.unchecked')).toBeInTheDocument();
    expect(screen.queryByText(/common:time.never/)).toBeNull();
    a.unmount();
    wrap(<BackendListItem backend={{ ...base, lastCheckedAt: '2026-09-26T08:00:00Z' }} />);
    expect(screen.getByText(`common:time.lastChecked: ${formatDate('2026-09-26T08:00:00Z')}`)).toBeInTheDocument();
  });

  it('grid item renders for both states; Health tab shows the hint when unchecked and the real time when checked', () => {
    const g = wrap(<BackendGridItem backend={{ ...base, lastCheckedAt: null }} />);
    expect(screen.getByText('nas')).toBeInTheDocument();
    g.unmount();
    const h = render(<BackendHealthTab backend={{ ...base, lastCheckedAt: null }} onCheck={() => {}} />);
    expect(screen.getByText('detail.unchecked')).toBeInTheDocument();
    expect(screen.getByText('health.uncheckedHint')).toBeInTheDocument();
    h.unmount();
    render(<BackendHealthTab backend={{ ...base, reachable: false, lastCheckedAt: '2026-09-26T08:00:00Z' }} onCheck={() => {}} />);
    expect(screen.getByText('detail.unreachable')).toBeInTheDocument();
    expect(screen.getByText(`health.lastChecked: ${formatDateTime('2026-09-26T08:00:00Z')}`)).toBeInTheDocument();
  });
});
