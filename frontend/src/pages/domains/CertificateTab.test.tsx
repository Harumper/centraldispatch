// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Maison TLS — the domain's Certificate tab CONSULTS: its configuration at a glance, the served certificate, the TLS
 * transit (#transit-tls kept for the canvas lock / posture badge links) and « Manage in TLS / SSL »; no edit control.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import CertificateTab from './CertificateTab';
import type { Domain } from '../../types/models';

vi.mock('../../services/api', () => ({ certificateApi: { getLiveCertificate: async () => ({ data: { ok: true } }) } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('./LiveCertPanel', () => ({ default: () => <div data-testid="live-cert" /> }));
vi.mock('./transit/TransitTlsSection', () => ({ default: () => <section id="transit-tls" data-testid="transit-tls" /> })); // its own test (T2)

const domain = (over: Partial<Domain> = {}) => ({ id: 'd1', name: 'shop.example.fr', certificateType: 'LETSENCRYPT', certMode: 'HTTP_PER_HOST', acmeCredentialId: null, tlsTermination: 'DISPATCHER', tlsTerminationActive: 'DISPATCHER', ...over }) as unknown as Domain;
const renderIt = (d = domain()) => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><CertificateTab domain={d} /></MemoryRouter></QueryClientProvider>);

describe('CertificateTab (consult + link)', () => {
  it('shows the configuration, the served certificate and the transit; « Manage in TLS / SSL » opens the domain in the TLS home', () => {
    renderIt();
    expect(screen.getByTestId('manage-in-tls')).toHaveAttribute('href', '/certificates/domain/d1');
    const facts = screen.getByTestId('certificate-facts');
    for (const v of ['domains:certMode.HTTP_PER_HOST.name', 'domains:issuance.hub.name', 'certificates:house.termination.DISPATCHER']) expect(within(facts).getByText(v)).toBeInTheDocument();
    expect(screen.getByTestId('live-cert')).toBeInTheDocument();
    expect(document.getElementById('transit-tls')).not.toBeNull();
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
});
