// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS — the domain's Certificate tab CONSULTS: its configuration at a glance, the served certificate, the TLS
 * links « Manage in TLS / SSL » and its transit (now in the TLS home); an old `#transit-tls` link is sent there; no edit control.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import CertificateTab from './CertificateTab';
import type { Domain } from '../../types/models';

vi.mock('../../services/api', () => ({ certificateApi: { getLiveCertificate: async () => ({ data: { ok: true } }) } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('./LiveCertPanel', () => ({ default: () => <div data-testid="live-cert" /> }));

const domain = (over: Partial<Domain> = {}) => ({ id: 'd1', name: 'shop.example.fr', certificateType: 'LETSENCRYPT', certMode: 'HTTP_PER_HOST', acmeCredentialId: null, tlsTermination: 'DISPATCHER', tlsTerminationActive: 'DISPATCHER', ...over }) as unknown as Domain;
function Where() { const l = useLocation(); return <p data-testid="where">{l.pathname + l.search + l.hash}</p>; }
const renderIt = (d = domain(), url = '/domains/d1?tab=certificate') => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[url]}><Routes><Route path="/domains/:id" element={<CertificateTab domain={d} />} /><Route path="*" element={<Where />} /></Routes></MemoryRouter></QueryClientProvider>);

describe('CertificateTab (consult + link)', () => {
  it('shows the configuration and the served certificate; « Manage in TLS / SSL » and the transit link lead to the TLS home', () => {
    renderIt();
    expect(screen.getByTestId('manage-in-tls')).toHaveAttribute('href', '/certificates/domain/d1');
    const facts = screen.getByTestId('certificate-facts');
    for (const v of ['domains:certMode.HTTP_PER_HOST.name', 'domains:issuance.hub.name', 'certificates:house.termination.DISPATCHER']) expect(within(facts).getByText(v)).toBeInTheDocument();
    expect(screen.getByTestId('live-cert')).toBeInTheDocument();
    expect(screen.getByTestId('transit-in-tls')).toHaveAttribute('href', '/certificates/domain/d1?tab=diagnostic#transit-tls');
    expect(document.getElementById('transit-tls')).toBeNull(); // the transit view lives in the TLS home now
  });

  it('no edit control any more (it moved to the TLS home): no select, no radio, no save', () => {
    renderIt();
    for (const role of ['combobox', 'radio', 'checkbox']) expect(screen.queryAllByRole(role)).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /save|saveConfig/i })).toBeNull();
  });

  it('no TLS (type « none ») → said, no live certificate', () => {
    renderIt(domain({ certificateType: 'NONE' } as Partial<Domain>));
    expect(screen.getByText('domains:certificate.noTls')).toBeInTheDocument();
    expect(screen.queryByTestId('live-cert')).toBeNull();
  });

  it('an old `…?tab=certificate#transit-tls` link → the TLS home\'s Transit tab (the anchor re-pointed, not broken)', () => {
    renderIt(domain(), '/domains/d1?tab=certificate#transit-tls');
    expect(screen.getByTestId('where')).toHaveTextContent('/certificates/domain/d1?tab=diagnostic#transit-tls');
  });
});

