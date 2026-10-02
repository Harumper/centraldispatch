// SPDX-License-Identifier: AGPL-3.0-or-later
/** Split-DNS S5: the Technitium tile exists only when at least one domain is resolved locally; it shows health, zone count and the S4 summary. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import LocalDnsTile from './LocalDnsTile';

const api = vi.hoisted(() => ({
  getDomains: vi.fn(async (): Promise<{ data: unknown[] }> => ({ data: [] })),
  status: vi.fn(async () => ({ data: { online: true } })),
}));
vi.mock('../../services/api', () => ({ domainApi: { getDomains: api.getDomains }, dnsApi: { status: api.status } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o && 'count' in o ? `${k}:${o.count}` : k) }) }));

const renderIt = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><LocalDnsTile /></MemoryRouter></QueryClientProvider>
);

describe('LocalDnsTile', () => {
  beforeEach(() => { api.getDomains.mockReset(); api.status.mockClear(); });

  it('no localZone domain → nothing rendered and Technitium not polled', async () => {
    api.getDomains.mockResolvedValue({ data: [{ id: 'd1', name: 'public.fr', localZone: false }, { id: 'd2', name: 'other.fr' }] });
    const { container } = renderIt();
    await waitFor(() => expect(api.getDomains).toHaveBeenCalledTimes(1));
    await new Promise(r => setTimeout(r, 20));
    expect(container).toBeEmptyDOMElement();
    expect(api.status).not.toHaveBeenCalled();
  });

  it('≥1 local domain → tile with health, zone count, OK / alerts / unchecked summary and the alerting domain', async () => {
    api.getDomains.mockResolvedValue({ data: [
      { id: 'd1', name: 'lab.example.fr', localZone: true, localCheckStatus: 'OK' },
      { id: 'd2', name: 'nas.lan', localZone: true, localCheckStatus: 'TXT_MISSING' },
      { id: 'd3', name: 'new.example.fr', localZone: true, localCheckStatus: null },
      { id: 'd4', name: 'public.fr', localZone: false, localCheckStatus: null },
    ] });
    renderIt();
    const tile = await screen.findByRole('region', { name: 'dashboard:localDns.title' });
    expect(await screen.findByText('dashboard:localDns.online')).toBeInTheDocument();
    const counts = tile.querySelectorAll('.text-2xl');
    expect(Array.from(counts).map(c => c.textContent)).toEqual(['3', '1', '1']);
    expect(screen.getByText('dashboard:localDns.unchecked:1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'nas.lan' })).toHaveAttribute('href', '/domains/d2');
    expect(screen.getByText('domains:localCheck.TXT_MISSING')).toBeInTheDocument();
    expect(screen.queryByText('lab.example.fr')).toBeNull();
  });

  it('Technitium unreachable → red badge', async () => {
    api.getDomains.mockResolvedValue({ data: [{ id: 'd1', name: 'lab.example.fr', localZone: true }] });
    api.status.mockResolvedValueOnce({ data: { online: false, error: 'ECONNREFUSED' } as { online: boolean } });
    renderIt();
    expect(await screen.findByText('dashboard:localDns.unreachable')).toHaveClass('bg-red-500/20');
  });
});
