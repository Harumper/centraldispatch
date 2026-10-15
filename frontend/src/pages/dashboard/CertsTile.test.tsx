// SPDX-License-Identifier: AGPL-3.0-or-later
/** Canvas Lot 4: the certificates tile appears once the sweep has probed a domain; counts and alert list link to the Certificate tab. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import CertsTile from './CertsTile';

const api = vi.hoisted(() => ({ getDomains: vi.fn(async (): Promise<{ data: unknown[] }> => ({ data: [] })), getStatus: vi.fn(async (): Promise<unknown> => ({ alive: true, state: { summary: { failing: [] } } })) }));
vi.mock('../../services/api', () => ({ domainApi: { getDomains: api.getDomains }, certManagerApi: { getStatus: api.getStatus } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }) }));

const renderIt = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><CertsTile /></MemoryRouter></QueryClientProvider>);
const soon = new Date(Date.now() + 5 * 86_400_000).toISOString();

describe('CertsTile', () => {
  beforeEach(() => { api.getDomains.mockReset(); });

  it('nothing probed yet → nothing rendered', async () => {
    api.getDomains.mockResolvedValue({ data: [{ id: 'd1', name: 'a.fr', certificateType: 'LETSENCRYPT', certCheckStatus: null }, { id: 'd2', name: 'b.fr', certificateType: 'NONE' }] });
    const { container } = renderIt();
    await waitFor(() => expect(api.getDomains).toHaveBeenCalled());
    await new Promise(r => setTimeout(r, 20));
    expect(container).toBeEmptyDOMElement();
  });

  it('counts valid / expiring / issues, notes the unprobed ones, lists alerts linking to the Certificate tab', async () => {
    api.getDomains.mockResolvedValue({ data: [
      { id: 'd1', name: 'ok.fr', certificateType: 'LETSENCRYPT', certCheckStatus: 'OK' },
      { id: 'd2', name: 'soon.fr', certificateType: 'LETSENCRYPT', certCheckStatus: 'EXPIRING', certNotAfter: soon },
      { id: 'd3', name: 'nocert.fr', certificateType: 'LETSENCRYPT', certCheckStatus: 'DEFAULT_CERT' },
      { id: 'd4', name: 'stage.fr', certificateType: 'LETSENCRYPT', certCheckStatus: 'STAGING' },
      { id: 'd5', name: 'new.fr', certificateType: 'LETSENCRYPT', certCheckStatus: null },
      { id: 'd6', name: 'plain.fr', certificateType: 'NONE' },
    ] });
    renderIt();
    const tile = await screen.findByRole('region', { name: 'dashboard:certs.title' });
    expect(Array.from(tile.querySelectorAll('.text-2xl')).map(c => c.textContent)).toEqual(['1', '1', '2', '0']);
    expect(screen.getByText('dashboard:certs.unchecked:{"count":1}')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'nocert.fr' })).toHaveAttribute('href', '/domains/d3?tab=certificate');
    expect(screen.getByText('dashboard:certs.DEFAULT_CERT')).toBeInTheDocument();
    expect(screen.getByText('dashboard:certs.STAGING')).toBeInTheDocument();
    expect(screen.getByText(/dashboard:certs\.EXPIRING:\{"days":[45]\}/)).toBeInTheDocument();
    expect(screen.queryByText('ok.fr')).toBeNull();
    expect(screen.getByRole('link', { name: 'dashboard:certs.viewCertificates' })).toHaveAttribute('href', '/certificates'); // lot UI-1: the Certificates view
  });
  it('Track 1 lot 3: an unreachable host is counted apart, NOT as a cert issue; each line tells its cause', async () => {
    api.getDomains.mockResolvedValue({ data: [
      { id: 'd1', name: 'demo.example.fr', certificateType: 'LETSENCRYPT', certCheckStatus: 'UNREACHABLE', certError: 'connect ECONNREFUSED 1.2.3.4:443' },
      { id: 'd2', name: 'broken.fr', certificateType: 'LETSENCRYPT', certCheckStatus: 'ERROR', certError: 'No certificate presented' },
      { id: 'd3', name: 'ok.fr', certificateType: 'LETSENCRYPT', certCheckStatus: 'OK' },
    ] });
    renderIt();
    const tile = await screen.findByRole('region', { name: 'dashboard:certs.title' });
    // valid / expiring / cert issues / unreachable
    expect(Array.from(tile.querySelectorAll('.text-2xl')).map(c => c.textContent)).toEqual(['1', '0', '1', '1']);
    expect(screen.getByTestId('certs-unreachable')).toHaveTextContent('1dashboard:certs.unreachable');
    expect(screen.getByText('dashboard:certs.UNREACHABLE')).toBeInTheDocument();
    expect(screen.getByText('connect ECONNREFUSED 1.2.3.4:443')).toBeInTheDocument();
    expect(screen.getByText('dashboard:certs.ERROR')).toBeInTheDocument();
    expect(screen.getByText('No certificate presented')).toBeInTheDocument();
  });
  it('lot UI-2a: renewals failing at the cert-manager are flagged, linking to the failing certificates — even before any probe', async () => {
    api.getDomains.mockResolvedValue({ data: [] });
    api.getStatus.mockResolvedValue({ alive: true, state: { summary: { failing: [{ names: 'a.fr' }, { names: 'b.fr' }] } } });
    renderIt();
    const link = await screen.findByTestId('certs-failing');
    expect(link).toHaveTextContent('dashboard:certs.renewalFailing:{"count":2}');
    expect(link).toHaveAttribute('href', '/certificates?state=FAILING');
  });
});
