// SPDX-License-Identifier: AGPL-3.0-or-later
/** Layout contract of the notification channel detail page on DetailLayout (active tab now text-white, back label "Back"). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ConfirmProvider } from '../../components/ConfirmModal';
import ChannelDetail from './ChannelDetail';

const api = vi.hoisted(() => ({
  testChannel: vi.fn(async () => ({ data: { success: true } })),
  deleteChannel: vi.fn(async () => ({ data: {} })),
  channel: { id: 'c1', name: 'Ops Slack', type: 'DISCORD', enabled: true, config: {}, events: [] } as Record<string, unknown>,
}));
vi.mock('../../services/api', () => ({
  notificationsApi: {
    getChannel: async () => ({ data: api.channel }),
    getEvents: async () => ({ data: [] }),
    testChannel: api.testChannel,
    deleteChannel: api.deleteChannel,
    updateChannel: vi.fn(),
    getLogs: async () => ({ data: [] }),
  },
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }),
  initReactI18next: { type: '3rdParty', init: () => {} },
  Trans: ({ children }: { children?: React.ReactNode }) => children,
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ConfirmProvider><MemoryRouter initialEntries={['/notifications/c1']}>
      <Routes><Route path="/notifications/:id" element={<ChannelDetail />} /><Route path="/notifications" element={<div data-testid="list" />} /></Routes>
    </MemoryRouter></ConfirmProvider>
  </QueryClientProvider>
);

describe('ChannelDetail layout contract', () => {
  beforeEach(() => { api.testChannel.mockClear(); api.deleteChannel.mockClear(); api.channel = { ...api.channel, enabled: true }; });

  it('heading, type + Active badges, test action, five tabs (active in white), card, back label "Back"', async () => {
    const { container } = renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Ops Slack' })).toBeInTheDocument();
    expect(container.firstElementChild!.className).toBe('p-4 sm:p-8 max-w-5xl mx-auto');
    const badge = (text: string) => screen.getAllByText(text).find(e => e.tagName === 'SPAN' && e.className.includes('px-2'))!;
    expect(badge('DISCORD')).toBeInTheDocument();
    expect(badge('common:status.active')).toHaveClass('badge-success');
    expect(screen.getByRole('button', { name: /notifications:testNotification/ })).toBeInTheDocument();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map(t => t.textContent)).toEqual(['notifications:tabs.general', 'notifications:tabs.configuration', 'notifications:tabs.events', 'notifications:tabs.logs', 'common:dangerZone']); // the deletion: its own LAST tab
    expect(screen.queryByTestId('danger-zone')).toBeNull(); // never on another tab
    expect(tabs[0].className).toContain('bg-primary-600 text-white');
    expect(container.querySelector('.bg-surface-secondary.rounded-xl.border.border-border.p-8')).not.toBeNull();
    expect(screen.getByRole('button', { name: /common:back/ }).textContent!.trim()).toBe('common:back');
  });

  it('disabled channel shows the Disabled badge; test action calls the API; delete from its « Danger zone » tab → list', async () => {
    api.channel = { ...api.channel, enabled: false };
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'Ops Slack' });
    expect(screen.getAllByText('common:disabled').length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: /notifications:testNotification/ }));
    await waitFor(() => expect(api.testChannel).toHaveBeenCalled());
    await userEvent.click(screen.getByRole('tab', { name: 'common:dangerZone' }));
    await userEvent.click(screen.getByRole('button', { name: /common:delete/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(dialog.querySelectorAll('button')[dialog.querySelectorAll('button').length - 1]);
    await waitFor(() => expect(api.deleteChannel).toHaveBeenCalled());
  });
});
