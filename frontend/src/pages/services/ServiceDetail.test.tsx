// SPDX-License-Identifier: AGPL-3.0-or-later
/** Layout contract of the service detail page on DetailLayout: status icon, url subtitle, badges, health action, four tabs, archive flow. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ConfirmProvider } from '../../components/ConfirmModal';
import ServiceDetail from './ServiceDetail';

const state = vi.hoisted(() => ({
  service: {} as Record<string, unknown>,
  deleteService: vi.fn(async () => ({ data: {} })),
  checkHealth: vi.fn(async () => ({ data: { status: 'ONLINE' } })),
}));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, delegation: false, agent: false }) }));
vi.mock('../../services/api', () => ({
  serviceApi: { getService: async () => ({ data: state.service }), deleteService: state.deleteService, checkHealth: state.checkHealth, updateService: vi.fn() },
  backendApi: { list: async () => ({ data: [] }), get: async () => ({ data: {} }) },
  domainApi: { getDomains: async () => ({ data: [] }) },
  routeApi: { getRoutes: async () => ({ data: [] }) },
  trustAnchorApi: { list: async () => [] }, // brique 3: the strict verification form in the Backends tab
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }),
  initReactI18next: { type: '3rdParty', init: () => {} },
  Trans: ({ children }: { children?: React.ReactNode }) => children,
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const base = {
  id: 's1', name: 'nas', status: 'ONLINE', environment: 'production', type: 'HTTP', lbStrategy: 'ROUND_ROBIN',
  backends: [{ id: 'b1', port: 8080, protocol: 'http', backend: { id: 'be', host: '10.0.0.5', name: 'nas' } }], routes: [],
};
const renderPage = (entry = '/services/s1') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ConfirmProvider><MemoryRouter initialEntries={[entry]}>
      <Routes><Route path="/services/:id" element={<ServiceDetail />} /><Route path="/services" element={<div data-testid="list" />} /></Routes>
    </MemoryRouter></ConfirmProvider>
  </QueryClientProvider>
);

describe('ServiceDetail layout contract', () => {
  beforeEach(() => { state.service = { ...base }; state.deleteService.mockClear(); state.checkHealth.mockClear(); });

  it('online service: green icon, url subtitle, status + environment badges, health action, four tabs, card, back label "Back"', async () => {
    const { container } = renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'nas' })).toBeInTheDocument();
    expect(container.firstElementChild!.className).toBe('p-4 sm:p-8 max-w-7xl mx-auto');
    expect(container.querySelector('.p-3.rounded-xl.bg-success-bg')).not.toBeNull();
    expect(screen.getByText(/10\.0\.0\.5/)).toHaveClass('font-mono');
    const badge = (text: string) => screen.getAllByText(text).find(e => e.tagName === 'SPAN' && e.className.includes('px-2'))!;
    expect(badge('ONLINE')).toHaveClass('badge-success');
    expect(badge('production')).toHaveClass('badge-danger');
    expect(screen.getByRole('button', { name: /services:healthCheck/ })).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['services:tabs.general', 'services:tabs.backends', 'services:tabs.routes', 'common:dangerZone']); // the archive: its own LAST tab
    expect(container.querySelector('.bg-surface-secondary.rounded-xl.border.border-border.p-8')).not.toBeNull();
    const backBtn = screen.getByRole('button', { name: /common:back/ });
    expect(backBtn.textContent!.trim()).toBe('common:back'); // "Back" alone, no "Services" suffix
  });

  it('Lot 3: `?tab=backends` opens the backends tab; an unknown tab falls back to General', async () => {
    renderPage('/services/s1?tab=backends');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByRole('tab', { name: 'services:tabs.backends' })).toHaveAttribute('aria-selected', 'true');
    cleanup();
    renderPage('/services/s1?tab=nope');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByRole('tab', { name: 'services:tabs.general' })).toHaveAttribute('aria-selected', 'true');
  });

  it('archive from its dedicated « Danger zone » tab: confirm → DELETE → back to the list; health check calls the API', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'nas' });
    await userEvent.click(screen.getByRole('button', { name: /services:healthCheck/ }));
    await waitFor(() => expect(state.checkHealth).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: /services:archive$/ })).toBeNull(); // not on another tab
    await userEvent.click(screen.getByRole('tab', { name: 'common:dangerZone' }));
    await userEvent.click(screen.getByRole('button', { name: /services:archive$/ }));
    const dialog = await screen.findByRole('dialog');
    const dialogButtons = dialog.querySelectorAll('button');
    await userEvent.click(dialogButtons[dialogButtons.length - 1]);
    await waitFor(() => expect(state.deleteService).toHaveBeenCalled());
    expect(await screen.findByTestId('list')).toBeInTheDocument();
  });
});
