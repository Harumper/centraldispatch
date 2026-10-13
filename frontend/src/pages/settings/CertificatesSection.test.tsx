// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte lot 3 — Certificates in sub-sections (in-page navigation, deep-linkable by hash): Emission,
 * Engine, Master TLS source (marked sensitive, the panel itself untouched), Monitoring, Consumers (Pro).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import CertificatesSection from './CertificatesSection';

const { stub } = vi.hoisted(() => ({ stub: (id: string) => ({ default: () => <div data-testid={id} /> }) }));
vi.mock('./AcmeSection', () => stub('acme'));
vi.mock('./certManager/CertManagerSection', () => stub('cert-manager'));
vi.mock('./certManager/MasterTlsPanel', () => stub('master-tls'));
vi.mock('./DnsCredentialsEntry', () => stub('dns-credentials-entry'));
vi.mock('./MaintenanceSection', () => ({ default: ({ groups }: { groups?: string[] }) => <div data-testid={`maintenance-${(groups ?? []).join('+')}`} /> }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }), initReactI18next: { type: '3rdParty', init: () => {} } }));
const features = vi.hoisted(() => ({ ready: true, delegation: false }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => features }));
vi.mock('../../eeModules', () => ({ eeLazy: (_m: string, name: string) => () => <div data-testid={`ee-${name}`} /> }));

function Where() { const l = useLocation(); return <div data-testid="where">{l.pathname + l.hash}</div>; }
const renderAt = (url = '/settings/certificates') => render(
  <MemoryRouter initialEntries={[url]}><Routes><Route path="/settings/certificates" element={<><CertificatesSection /><Where /></>} /></Routes></MemoryRouter>,
);
const scroll = vi.fn();

describe('Settings → Certificates sub-sections', () => {
  beforeEach(() => { features.delegation = false; scroll.mockReset(); Element.prototype.scrollIntoView = scroll; });

  it('in-page navigation in order; each sub-section holds its historical content; Consumers only with delegation (Pro)', async () => {
    const a = renderAt();
    const nav = screen.getByTestId('cert-subnav');
    expect(within(nav).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['#cert-emission', '#cert-engine', '#cert-masterTls', '#cert-monitoring']);
    expect(within(screen.getByTestId('cert-emission')).getByTestId('acme')).toBeInTheDocument();
    expect(within(screen.getByTestId('cert-engine')).getByTestId('cert-manager')).toBeInTheDocument();
    expect(within(screen.getByTestId('cert-masterTls')).getByTestId('master-tls')).toBeInTheDocument();
    expect(within(screen.getByTestId('cert-monitoring')).getByTestId('maintenance-certs')).toBeInTheDocument();
    expect(screen.queryByTestId('cert-consumers')).toBeNull();
    a.unmount();
    features.delegation = true;
    renderAt();
    expect(await within(screen.getByTestId('cert-consumers')).findByTestId('ee-CertConsumersSection')).toBeInTheDocument();
    expect(screen.getByTestId('cert-subnav-consumers')).toHaveAttribute('href', '#cert-consumers');
  });

  it('the Master TLS source is marked as a sensitive operation (danger zone around the unchanged panel)', () => {
    renderAt();
    const zone = screen.getByTestId('cert-sensitive');
    expect(zone).toHaveTextContent('settings:certSections.sensitive.badge');
    expect(zone).toHaveTextContent('settings:certSections.sensitive.text');
    expect(within(zone).getByTestId('master-tls')).toBeInTheDocument();
  });

  it('lot 5: Emission holds the entry point to the DNS credentials', () => {
    renderAt();
    expect(within(screen.getByTestId('cert-emission')).getByTestId('dns-credentials-entry')).toBeInTheDocument();
  });

  it('a hash deep link opens on its sub-section; a click on the in-page nav sets the hash and scrolls', async () => {
    renderAt('/settings/certificates#cert-masterTls');
    expect(scroll).toHaveBeenCalled();
    expect(scroll.mock.contexts[0]).toBe(screen.getByTestId('cert-masterTls'));
    await userEvent.setup().click(screen.getByTestId('cert-subnav-monitoring'));
    expect(screen.getByTestId('where')).toHaveTextContent('/settings/certificates#cert-monitoring');
    expect(scroll.mock.contexts[scroll.mock.contexts.length - 1]).toBe(screen.getByTestId('cert-monitoring'));
  });
});
