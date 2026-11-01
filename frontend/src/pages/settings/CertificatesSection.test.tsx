// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte — Certificates, one short view per sub-section (the in-page anchors of lot 3 are gone):
 * Emission (+ DNS credentials), Engine, Master TLS source (marked sensitive, the panel itself untouched),
 * Monitoring, Consumers (Pro).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import CertificatesSection from './CertificatesSection';

const { stub } = vi.hoisted(() => ({ stub: (id: string) => ({ default: () => <div data-testid={id} /> }) }));
vi.mock('./AcmeSection', () => stub('acme'));
vi.mock('./certManager/CertManagerSection', () => stub('cert-manager'));
vi.mock('./certManager/MasterTlsPanel', () => stub('master-tls'));
vi.mock('./MaintenanceSection', () => ({ default: ({ groups }: { groups?: string[] }) => <div data-testid={`maintenance-${(groups ?? []).join('+')}`} /> }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
const features = vi.hoisted(() => ({ ready: true, delegation: false }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => features }));
vi.mock('../../eeModules', () => ({ eeLazy: (_m: string, name: string) => () => <div data-testid={`ee-${name}`} /> }));

describe('Settings → Certificates sub-sections', () => {
  beforeEach(() => { features.delegation = false; });

  it('no in-page anchor bar any more', () => {
    render(<CertificatesSection subsection="emission" />);
    expect(screen.queryByTestId('cert-subnav')).toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('Emission = ACME only (the DNS credentials are their own sub-view now), nothing else', () => {
    render(<CertificatesSection subsection="emission" />);
    const v = screen.getByTestId('cert-emission');
    expect(within(v).getByTestId('acme')).toBeInTheDocument();
    expect(within(v).queryByTestId('dns-credentials-entry')).toBeNull();
    expect(screen.queryByTestId('cert-manager')).toBeNull();
  });

  it.each([['engine', ['cert-manager']], ['monitoring', ['maintenance-certs', 'maintenance-backendProbe']]])('%s shows only its panel(s)', (sub, ids) => {
    render(<CertificatesSection subsection={sub} />);
    for (const id of ids) expect(screen.getByTestId(id)).toBeInTheDocument();
    expect(screen.queryByTestId('acme')).toBeNull();
  });

  it('lot IA-4b (C5) — monitoring is TWO blocks, each its own instance (its own save): served certificates, then the backend probe — never one shared form', () => {
    render(<CertificatesSection subsection="monitoring" />);
    expect(screen.queryByTestId('maintenance-certs+backendProbe')).toBeNull();
    const blocks = screen.getByTestId('cert-monitoring').querySelectorAll('[data-testid^="maintenance-"]');
    expect([...blocks].map((b) => b.getAttribute('data-testid'))).toEqual(['maintenance-certs', 'maintenance-backendProbe']);
  });

  it('the Master TLS source is a settings section marked as a sensitive operation, around the unchanged panel', () => {
    render(<CertificatesSection subsection="master-tls" />);
    const zone = screen.getByTestId('cert-sensitive');
    expect(within(zone).getByRole('heading', { level: 2 })).toHaveTextContent('certificates:master.title');
    expect(zone).toHaveTextContent('settings:certSections.sensitive.badge');
    expect(zone).toHaveTextContent('settings:certSections.sensitive.text');
    expect(within(zone).getByTestId('master-tls')).toBeInTheDocument();
  });

  it('NAV-2: no Consumers sub-view any more — even with delegation, the settings render no machine identity (the TLS tab does)', () => {
    features.delegation = true;
    const { container } = render(<CertificatesSection subsection="consumers" />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByTestId('ee-CertConsumersSection')).toBeNull();
  });
});
