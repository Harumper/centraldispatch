// SPDX-License-Identifier: AGPL-3.0-or-later
/** Layout contract of the backend detail page on DetailLayout — its tabs become the shared pills and the container is width-bounded (the one intentional visible change). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ConfirmProvider } from '../../components/ConfirmModal';
import BackendDetail from './BackendDetail';

const state = vi.hoisted(() => ({
  backend: {} as Record<string, unknown>,
  check: vi.fn(async () => ({ data: { reachable: true } })),
}));
vi.mock('../../services/api', () => ({
  backendApi: { get: async () => ({ data: state.backend }), update: vi.fn(async () => ({ data: {} })), check: state.check, delete: vi.fn(async () => ({ data: {} })) },
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, d?: string | Record<string, unknown>) => (typeof d === 'string' ? d : k) }),
  initReactI18next: { type: '3rdParty', init: () => {} },
  Trans: ({ children }: { children?: React.ReactNode }) => children,
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const base = { id: 'b1', name: 'nas', host: '10.0.0.5', reachable: true, description: '', tags: [], services: [{ id: 's1' }], lastCheckedAt: '2026-09-26T08:00:00Z' };
const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ConfirmProvider><MemoryRouter initialEntries={['/backends/b1']}>
      <Routes><Route path="/backends/:id" element={<BackendDetail />} /><Route path="/backends" element={<div data-testid="list" />} /></Routes>
    </MemoryRouter></ConfirmProvider>
  </QueryClientProvider>
);

// VPN module off: no location badge, the historical layout is unchanged.
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false }) }));

describe('BackendDetail layout contract', () => {
  beforeEach(() => { state.backend = { ...base }; state.check.mockClear(); });

  it('bounded container, standard icon square (green), host subtitle, reachable + usage badges, Check now, three PILL tabs (lot A: Advanced gone), card, back "Back"', async () => {
    const { container } = renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'nas' })).toBeInTheDocument();
    expect(container.firstElementChild!.className).toBe('p-4 sm:p-8 max-w-7xl mx-auto');
    expect(container.querySelector('.p-3.rounded-xl.bg-success-bg')).not.toBeNull();
    expect(container.querySelector('.p-4.rounded-xl')).toBeNull(); // old oversized square gone
    expect(screen.getAllByText('10.0.0.5').some(e => e.className.includes('font-mono'))).toBe(true);
    expect(screen.getByText('backends:detail.reachable')).toHaveClass('text-success');
    expect(screen.getByText('backends:detail.servicesCount')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /backends:button.checkNow/ })).toBeInTheDocument();
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(4); // + the dedicated « Danger zone » tab, last
    expect(screen.getByRole('tablist').className).toBe('flex gap-2 mb-8 pb-4 border-b border-border/50 overflow-x-auto shrink-0');
    expect(tabs[0].className).toContain('bg-primary-600 text-white');
    expect(tabs[0].className).toContain('px-5 py-2.5 rounded-lg');
    expect(tabs[0].className).not.toContain('border-b-2'); // underlined style is gone
    expect(container.querySelector('.bg-surface-secondary.rounded-xl.border.border-border.p-8')).not.toBeNull();
    expect(screen.getByRole('button', { name: /common:back/ }).textContent!.trim()).toBe('common:back');
  });

  it('unreachable backend: red icon + badge; Check now calls the API; tab switch; back → list', async () => {
    state.backend = { ...base, reachable: false };
    const { container } = renderPage();
    await screen.findByRole('heading', { level: 1, name: 'nas' });
    expect(container.querySelector('.p-3.rounded-xl.bg-danger-bg')).not.toBeNull();
    expect(screen.getByText('backends:detail.unreachable')).toHaveClass('text-danger');
    await userEvent.click(screen.getByRole('button', { name: /backends:button.checkNow/ }));
    await waitFor(() => expect(state.check).toHaveBeenCalled());
    const tabs = screen.getAllByRole('tab');
    await userEvent.click(tabs[1]);
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('button', { name: /common:back/ }));
    expect(await screen.findByTestId('list')).toBeInTheDocument();
  });

  it('B3: never checked (lastCheckedAt null) → neutral "not checked yet" badge, never a green Reachable', async () => {
    state.backend = { ...base, reachable: true, lastCheckedAt: null };
    renderPage();
    const badge = await screen.findByText('backends:detail.unchecked');
    expect(badge).toHaveClass('badge-neutral');
    expect(screen.queryByText('backends:detail.reachable')).toBeNull();
  });
});

describe('BackendDetail — a scoped operator\'s access (P1 v2)', () => {
  beforeEach(() => { state.check.mockClear(); });
  it('LOCKED / PORT_SCOPED: a notice instead of the edit button, and no danger zone; FULL: both as usual', async () => {
    state.backend = { ...base, access: { mode: 'LOCKED', portStart: null, portEnd: null } };
    const { unmount } = renderPage();
    expect(await screen.findByTestId('backend-access-notice')).toHaveTextContent('backends:access.notice');
    expect(screen.queryByRole('button', { name: 'common:edit' })).toBeNull();
    expect(screen.getAllByRole('tab')).toHaveLength(3); // no « Danger zone » tab
    unmount();
    state.backend = { ...base, access: { mode: 'PORT_SCOPED', portStart: 9000, portEnd: 9009 } };
    const second = renderPage();
    expect(await screen.findByTestId('backend-access-notice')).toHaveTextContent('backends:access.noticePorts');
    second.unmount();
    state.backend = { ...base, access: { mode: 'FULL', portStart: null, portEnd: null } };
    renderPage();
    expect(await screen.findByRole('button', { name: 'common:edit' })).toBeInTheDocument();
    expect(screen.queryByTestId('backend-access-notice')).toBeNull();
    expect(screen.getAllByRole('tab')).toHaveLength(4);
  });
});
