// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings Lot 2: the DNS tab's local-zones overview — health, Technitium zone count (listZones), local domains with S4 status linking to their DNS tab; explicit empty state. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import LocalZonesSection from './LocalZonesSection';

const api = vi.hoisted(() => ({
  getDomains: vi.fn(async (): Promise<{ data: unknown[] }> => ({ data: [] })),
  status: vi.fn(async () => ({ data: { online: true } })),
  listZones: vi.fn(async (): Promise<{ data: unknown[] }> => ({ data: [] })),
}));
vi.mock('../../services/api', () => ({ domainApi: { getDomains: api.getDomains }, dnsApi: { status: api.status, listZones: api.listZones } }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && 'date' in o ? `${k}:${o.date}` : k) }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

const renderIt = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><LocalZonesSection /></MemoryRouter></QueryClientProvider>
);

describe('LocalZonesSection', () => {
  beforeEach(() => { api.getDomains.mockReset(); api.status.mockClear(); api.listZones.mockReset(); });

  it('no local domain → explicit empty state, Technitium not polled', async () => {
    api.getDomains.mockResolvedValue({ data: [{ id: 'd1', name: 'public.fr', localZone: false }] });
    renderIt();
    expect(await screen.findByText('settings:dnsTab.zones.empty')).toBeInTheDocument();
    expect(api.status).not.toHaveBeenCalled();
    expect(api.listZones).not.toHaveBeenCalled();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('local domains → health, non-internal zone count from listZones, sorted rows with S4 status / last check / link to the DNS tab', async () => {
    api.getDomains.mockResolvedValue({ data: [
      { id: 'd2', name: 'nas.lan', localZone: true, localCheckStatus: 'TXT_MISSING', localCheckedAt: '2026-09-28T04:00:00.000Z' },
      { id: 'd1', name: 'lab.example.fr', localZone: true, localCheckStatus: 'OK', localCheckedAt: '2026-09-28T04:00:00.000Z' },
      { id: 'd3', name: 'new.example.fr', localZone: true, localCheckStatus: null, localCheckedAt: null },
      { id: 'd4', name: 'public.fr', localZone: false },
    ] });
    api.listZones.mockResolvedValue({ data: [
      { name: 'lab.example.fr', type: 'Primary' }, { name: 'nas.lan', type: 'Primary' }, { name: 'new.example.fr', type: 'Primary' },
      { name: 'localhost', type: 'Primary', internal: true }, { name: '0.in-addr.arpa', type: 'Primary', internal: true },
    ] });
    renderIt();
    expect(await screen.findByText('dashboard:localDns.online')).toBeInTheDocument();
    await waitFor(() => expect(api.listZones).toHaveBeenCalledTimes(1));
    const section = screen.getByRole('region', { name: 'settings:dnsTab.zones.title' });
    await waitFor(() => expect(Array.from(section.querySelectorAll('.text-2xl')).map(c => c.textContent)).toEqual(['3', '3', '1']));
    const links = screen.getAllByRole('link');
    expect(links.map(l => l.textContent?.startsWith('nas.lan') || l.textContent?.startsWith('lab') || l.textContent?.startsWith('new'))).toEqual([true, true, true]);
    expect(links.map(l => l.getAttribute('href'))).toEqual(['/domains/d1?tab=dns', '/domains/d2?tab=dns', '/domains/d3?tab=dns']);
    expect(screen.getByText('domains:localCheck.OK')).toBeInTheDocument();
    expect(screen.getByText('domains:localCheck.TXT_MISSING')).toHaveClass('bg-yellow-500/20');
    expect(screen.getByText('settings:dnsTab.zones.unchecked')).toBeInTheDocument();
    expect(screen.getAllByText(/^domains:localCheck\.lastCheck:/)).toHaveLength(2);
    expect(screen.queryByText('public.fr')).toBeNull();
  });

  it('listZones failing → zone count shows a dash, the rest still renders', async () => {
    api.getDomains.mockResolvedValue({ data: [{ id: 'd1', name: 'lab.example.fr', localZone: true, localCheckStatus: 'OK' }] });
    api.listZones.mockRejectedValue(new Error('Technitium down'));
    api.status.mockResolvedValueOnce({ data: { online: false, error: 'ECONNREFUSED' } as { online: boolean } });
    renderIt();
    expect(await screen.findByText('dashboard:localDns.unreachable')).toHaveClass('bg-red-500/20');
    const section = screen.getByRole('region', { name: 'settings:dnsTab.zones.title' });
    await waitFor(() => expect(section.querySelectorAll('.text-2xl')[0].textContent).toBe('—'));
    expect(screen.getByRole('link', { name: /lab\.example\.fr/ })).toBeInTheDocument();
  });
});
