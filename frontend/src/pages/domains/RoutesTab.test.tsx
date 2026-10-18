// SPDX-License-Identifier: AGPL-3.0-or-later
/** Maison TLS C3 — a route's certificate badge (the served certificate's state) is kept, and leads to the domain's TLS view. */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import RoutesTab from './RoutesTab';
import type { Domain, Route } from '../../types/models';

vi.mock('../../services/api', () => ({ certificateApi: { getLiveCertificate: async () => ({ data: { ok: true, issuer: "Let's Encrypt", daysRemaining: 60 } }) } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

describe('RoutesTab — certificate badge', () => {
  it('« certificate OK » on a TLS route, linking to /certificates/domain/:id', async () => {
    const domain = { id: 'd1', name: 'shop.example.fr', certificateType: 'LETSENCRYPT' } as unknown as Domain;
    const routes = [{ id: 'r1', name: 'web', subdomain: 'www', enabled: true, tlsEnabled: true, type: 'HTTP', service: null }] as unknown as Route[];
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><RoutesTab domain={domain} domainRoutes={routes} /></MemoryRouter></QueryClientProvider>);
    const b = await screen.findByTestId('route-cert-badge');
    expect(b).toHaveTextContent('domains:routes.certOk');
    expect(b).toHaveAttribute('href', '/certificates/domain/d1');
    expect(b.className).toContain('badge-success');
  });
});
