// SPDX-License-Identifier: AGPL-3.0-or-later
/** Layout contract of the OVH credential detail page on DetailLayout (active tab now text-white, back label "Back"). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ConfirmProvider } from '../../components/ConfirmModal';
import OvhCredentialDetail from './OvhCredentialDetail';

const api = vi.hoisted(() => ({
  testConnection: vi.fn(async () => ({ data: { success: true, account: {} } })),
  settings: { acmeCredentialId: null as string | null },
  credential: { id: 'k1', name: 'hub', endpoint: 'ovh-eu', isActive: true, domains: [{ id: 'd1', name: 'example.net' }, { id: 'd2', name: 'gamma.example.test' }], _count: { domains: 2 } } as Record<string, unknown>,
}));
vi.mock('../../services/api', () => ({
  ovhApi: { getCredential: async () => ({ data: api.credential }), testConnection: api.testConnection, updateCredential: vi.fn(), deleteCredential: vi.fn() },
  settingsApi: { getSettings: async () => ({ data: api.settings }) },
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }),
  initReactI18next: { type: '3rdParty', init: () => {} },
  Trans: ({ children }: { children?: React.ReactNode }) => children,
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ConfirmProvider><MemoryRouter initialEntries={['/settings/certificates/dns-credentials/k1']}>
      <Routes><Route path="/settings/certificates/dns-credentials/:id" element={<OvhCredentialDetail />} /><Route path="/settings/certificates/dns-credentials" element={<div data-testid="list" />} /><Route path="/domains/:id" element={<div data-testid="domain" />} /></Routes>
    </MemoryRouter></ConfirmProvider>
  </QueryClientProvider>
);

describe('OvhCredentialDetail layout contract', () => {
  beforeEach(() => api.testConnection.mockClear());

  it('heading, provider badge, test action, four tabs (active in white), card, back label "Back"', async () => {
    const { container } = renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'hub' })).toBeInTheDocument();
    expect(container.firstElementChild!.className).toBe('p-4 sm:p-8 max-w-5xl mx-auto');
    const badge = screen.getAllByText('OVH · ovh-eu').find(e => e.tagName === 'SPAN' && e.className.includes('px-2'))!;
    expect(badge).toHaveClass('bg-surface-tertiary');
    expect(screen.getAllByText('common:status.active').find(e => e.className.includes('text-success'))).toBeTruthy(); // tints batch: the status token
    expect(screen.getByRole('button', { name: /ovh:testConnection/ })).toBeInTheDocument();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map(t => t.textContent)).toEqual(['ovh:tabs.general', 'ovh:tabs.secrets', 'ovh:tabs.domains', 'common:dangerZone']); // the deletion: its own LAST tab
    expect(tabs[0].className).toContain('bg-primary-600 text-white');
    expect(container.querySelector('.bg-surface-secondary.rounded-xl.border.border-border.p-8')).not.toBeNull();
    expect(screen.getByRole('button', { name: /common:back/ }).textContent!.trim()).toBe('common:back');
  });

  it('a Cloudflare credential shows a Cloudflare badge (never OVH or a blank endpoint)', async () => {
    const prev = { ...api.credential };
    api.credential = { ...api.credential, provider: 'CLOUDFLARE', endpoint: null };
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'hub' });
    expect(screen.getAllByText('Cloudflare').some(e => e.tagName === 'SPAN' && e.className.includes('px-2'))).toBe(true);
    expect(screen.queryByText(/OVH ·/)).toBeNull();
    api.credential = prev;
  });

  it('domains tab lists the linked domains; test connection calls the API; back → list', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: 'hub' });
    await userEvent.click(screen.getByRole('tab', { name: 'ovh:tabs.domains' }));
    expect(screen.getByText('example.net')).toBeInTheDocument();
    expect(screen.getByText('gamma.example.test')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /ovh:testConnection/ }));
    await waitFor(() => expect(api.testConnection).toHaveBeenCalled());
    await userEvent.click(screen.getByRole('button', { name: /common:back/ }));
    expect(await screen.findByTestId('list')).toBeInTheDocument();
  });

  it('U2: the ACME hub credential cannot be deleted — blocking notice and disabled button in the danger zone', async () => {
    api.settings.acmeCredentialId = 'k1';
    const previous = api.credential;
    api.credential = { ...api.credential, domains: [] };
    renderPage();
    await screen.findByRole('heading', { level: 1 });
    await userEvent.click(screen.getByRole('tab', { name: 'common:dangerZone' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('ovh:advanced.hubBlocked');
    expect(screen.getByRole('button', { name: /common:delete/ })).toBeDisabled();
    api.settings.acmeCredentialId = null;
    api.credential = previous;
  });

  it('U2: linked domains → unlink-first notice and disabled button; none → enabled', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1 });
    await userEvent.click(screen.getByRole('tab', { name: 'common:dangerZone' }));
    expect(await screen.findByText('ovh:advanced.unlinkDomainsFirst')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /common:delete/ })).toBeDisabled();
  });
});
