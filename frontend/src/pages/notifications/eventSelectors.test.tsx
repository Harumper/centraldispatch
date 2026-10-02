// SPDX-License-Identifier: AGPL-3.0-or-later
/** V-fix — both event pickers render whatever the API lists, grouped by its category: the S4 Local DNS events are selectable. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EventSelector } from './ChannelNewFields';
import ChannelEventsTab from './ChannelEventsTab';
import { groupEventsByCategory } from '../../lib/notificationEvents';
import type { NotificationChannel } from '../../types/models';

vi.mock('../../services/api', () => ({ notificationsApi: { updateChannel: vi.fn(async () => ({ data: {} })) } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const EVENTS = [
  { value: 'BACKUP_FAILED', label: 'Backup Failed', category: 'Backup' },
  { value: 'LOCAL_DNS_BLOCKER_MISSING', label: 'Local DNS: TXT blocker missing', category: 'Local DNS' },
  { value: 'LOCAL_DNS_LEAK', label: 'Local DNS: sub-domains leaking publicly', category: 'Local DNS' },
  { value: 'LOCAL_DNS_DOWN', label: 'Local DNS: Technitium unreachable', category: 'Local DNS' },
  { value: 'FUTURE_EVENT', label: 'Future Event', category: 'Other' },
];

describe('event pickers follow the API list', () => {
  it('groupEventsByCategory keeps API order and groups', () => {
    expect(groupEventsByCategory(EVENTS).map(([c, l]) => [c, l.length])).toEqual([['Backup', 1], ['Local DNS', 3], ['Other', 1]]);
  });

  it('creation selector: "Local DNS" shows its 3 checkboxes; an unknown future event is still offered', () => {
    render(<EventSelector events={EVENTS} selected={[]} onToggle={() => {}} onToggleAll={() => {}} />);
    const heading = screen.getByText('Local DNS');
    const group = heading.parentElement!;
    expect(within(group).getAllByRole('checkbox')).toHaveLength(3);
    expect(screen.getByText('Local DNS: TXT blocker missing')).toBeInTheDocument();
    expect(screen.getByText('Future Event')).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(5);
  });

  it('detail events tab: same grouping, current subscriptions checked', () => {
    const channel = { id: 'c1', name: 'ops', type: 'DISCORD', events: ['LOCAL_DNS_LEAK'] } as unknown as NotificationChannel;
    render(<QueryClientProvider client={new QueryClient()}><ChannelEventsTab channel={channel} events={EVENTS} onRefresh={() => {}} /></QueryClientProvider>);
    const group = screen.getByText('Local DNS').parentElement!;
    const boxes = within(group).getAllByRole('checkbox') as HTMLInputElement[];
    expect(boxes).toHaveLength(3);
    expect(boxes.filter(b => b.checked)).toHaveLength(1);
    expect(screen.getByText('Local DNS: sub-domains leaking publicly')).toBeInTheDocument();
  });
});
