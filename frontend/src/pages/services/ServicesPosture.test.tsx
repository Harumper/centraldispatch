// SPDX-License-Identifier: AGPL-3.0-or-later
/** Track 2 brique 1 — the Services page: a TLS posture badge per row (weakest path), a posture filter, a drill-down to Transit. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import Services from '../Services';

const be = (host: string, protocol: string) => ({ id: `j-${host}`, backendId: `b-${host}`, port: 8443, protocol, weight: 1, backend: { id: `b-${host}`, name: host, host } });
const route = { id: 'r', domainId: 'dom', type: 'HTTP', enabled: true, tlsEnabled: true };
const services = [
  { id: 's-clear', name: 'plain-app', status: 'ONLINE', tags: [], routes: [route], backends: [be('10.0.0.5', 'http')] },
  { id: 's-mixed', name: 'mixed-app', status: 'ONLINE', tags: [], routes: [route], backends: [be('a.example.net', 'https'), be('b.example.net', 'https'), be('10.0.0.6', 'https')] },
  { id: 's-ok', name: 'safe-app', status: 'ONLINE', tags: [], routes: [route], backends: [be('c.example.net', 'https')] },
  { id: 's-probed', name: 'probed-app', status: 'ONLINE', tags: [], routes: [route], backends: [{ ...be('d.example.net', 'https'), tlsProbedAt: new Date().toISOString(), tlsSpeaks: true, tlsChainValid: true }] },
  { id: 's-none', name: 'lonely-app', status: 'UNKNOWN', tags: [], routes: [], backends: [be('10.0.0.8', 'http')] },
];
const api = vi.hoisted(() => ({
  getServices: vi.fn(), getDomains: vi.fn(), getInstances: vi.fn(),
}));
vi.mock('../../services/api', () => ({
  serviceApi: { getServices: api.getServices, checkHealth: vi.fn(), checkAllHealth: vi.fn(), getArchived: vi.fn(async () => ({ data: [] })) },
  domainApi: { getDomains: api.getDomains },
  traefikApi: { getInstances: api.getInstances },
  settingsApi: { getSettings: vi.fn(async () => ({ data: { backendProbeFreshDays: 7 } })) },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: unknown) => (typeof o === 'string' ? o : k) }), initReactI18next: { type: '3rdParty', init: () => {} } }));
vi.mock('./ArchivedSection', () => ({ default: () => null })); // archived list: not the subject here (needs the confirm provider)

function Where() { const l = useLocation(); return <p data-testid="where">{l.pathname + l.search + l.hash}</p>; }
const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={['/services']}>
      <Routes><Route path="/services" element={<Services />} /><Route path="*" element={<Where />} /></Routes>
    </MemoryRouter>
  </QueryClientProvider>,
);
// Groups start collapsed: open them through their header (the domain filter <option> shares the label).
const groupButton = async (label: string) => (await screen.findAllByText(label)).find((el) => el.tagName === 'SPAN') as HTMLElement;
const openGroups = async () => { for (const label of ['example.net', 'No domain']) fireEvent.click(await groupButton(label)); };
const postureOf = (name: string) => within(screen.getByText(name).closest('div[class*="rounded-xl"]') as HTMLElement).getByTestId('posture-badge');

beforeEach(() => {
  localStorage.clear();
  api.getServices.mockResolvedValue({ data: services });
  api.getDomains.mockResolvedValue({ data: [{ id: 'dom', name: 'example.net', traefikId: 'm', tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER' }] });
  api.getInstances.mockResolvedValue({ data: [{ id: 'm', name: 'master', role: 'MASTER', parentId: null }] });
});

describe('Services — TLS posture', () => {
  it('each row carries its posture; multi-backend → the weakest; no route → neutral, never « verified »', async () => {
    renderPage();
    await openGroups();
    expect(postureOf('plain-app').dataset.posture).toBe('clear');
    expect(postureOf('mixed-app').dataset.posture).toBe('unverifiable'); // 2 verified + 1 IP → the weakest
    expect(postureOf('mixed-app')).toHaveTextContent('· 3');
    expect(postureOf('safe-app').dataset.posture).toBe('verified');
    expect(postureOf('lonely-app').dataset.posture).toBe('noRoute');
    expect(postureOf('lonely-app')).toBeDisabled();
    expect(postureOf('mixed-app').title).toContain('services:posture.deduced'); // says it is deduced, not probed
  });
  it('brique 2: a probed backend says « probed on <date> », a deduced one « deduced »', async () => {
    renderPage();
    await openGroups();
    expect(postureOf('probed-app').dataset.measured).toBe('true');
    expect(postureOf('probed-app')).toHaveTextContent('services:posture.measuredTag');
    expect(postureOf('probed-app').title).toContain('services:posture.probedOn');
    expect(postureOf('safe-app').dataset.measured).toBeUndefined();
    expect(postureOf('safe-app').title).toContain('services:posture.deducedShort');
  });
  it('the posture filter keeps only the services whose badge matches', async () => {
    renderPage();
    await openGroups();
    fireEvent.change(screen.getByTestId('posture-filter'), { target: { value: 'clear' } });
    expect(screen.getByText('plain-app')).toBeInTheDocument();
    for (const n of ['mixed-app', 'safe-app', 'probed-app', 'lonely-app']) expect(screen.queryByText(n)).toBeNull();
    fireEvent.change(screen.getByTestId('posture-filter'), { target: { value: 'noRoute' } });
    fireEvent.click(await groupButton('No domain'));
    expect(screen.getByText('lonely-app')).toBeInTheDocument();
    expect(screen.queryByText('plain-app')).toBeNull();
  });
  it('brique 5: a recommendation chip next to the badge (honesty alert / verified reachable) and the « Recommendations » filter', async () => {
    const probed = { tlsProbedAt: new Date().toISOString(), tlsSpeaks: true, tlsSans: ['e.example.net'] };
    api.getServices.mockResolvedValue({ data: [
      { id: 's-alert', name: 'alert-app', status: 'ONLINE', tags: [], routes: [route], backends: [{ ...be('10.0.0.9', 'https'), ...probed, tlsChainValid: false, tlsVerifyError: 'ERR_TLS_CERT_ALTNAME_INVALID' }] },
      { id: 's-up', name: 'up-app', status: 'ONLINE', tags: [], insecureSkipVerify: true, routes: [route], backends: [{ ...be('f.example.net', 'https'), ...probed, tlsChainValid: true }] },
      { id: 's-fine', name: 'fine-app', status: 'ONLINE', tags: [], routes: [route], backends: [{ ...be('g.example.net', 'https'), ...probed, tlsChainValid: true }] },
    ] });
    renderPage();
    fireEvent.click(await groupButton('example.net'));
    const chip = (name: string) => within(screen.getByText(name).closest('div[class*="rounded-xl"]') as HTMLElement).queryByTestId('posture-reco-chip');
    expect(chip('alert-app')).toHaveAttribute('data-reco', 'alert');
    expect(chip('up-app')).toHaveAttribute('data-reco', 'upgrade');
    expect(chip('fine-app')).toBeNull();
    fireEvent.change(screen.getByTestId('posture-filter'), { target: { value: 'reco:upgrade' } });
    expect(screen.getByText('up-app')).toBeInTheDocument();
    for (const n of ['alert-app', 'fine-app']) expect(screen.queryByText(n)).toBeNull();
    fireEvent.click(chip('up-app')!);
    expect(await screen.findByTestId('where')).toHaveTextContent('/services/s-up?tab=backends');
  });
  it('the badge drills down to the Transit view of the weakest path\'s domain (not the service page)', async () => {
    renderPage();
    await openGroups();
    fireEvent.click(postureOf('plain-app'));
    expect(await screen.findByTestId('where')).toHaveTextContent('/certificates/domain/dom?tab=diagnostic#transit-tls');
  });
});
