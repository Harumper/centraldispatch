// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation D4 — client UX (cosmetic: the server enforces scope): reduced navigation, any
 * other page sends the client back to the canvas, « My perimeter » offers the D3 operations
 * (logs, restart, recreate, health-check, live certificate) and no create/delete button.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n from '../../i18n';
import { ConfirmProvider } from '../../components/ConfirmModal';
import { useAuthStore } from '../../stores/authStore';

const api = vi.hoisted(() => ({
  traefik: { getInstances: vi.fn(), restart: vi.fn(), recreate: vi.fn() },
  domain: { getDomains: vi.fn() }, service: { getServices: vi.fn(), checkHealth: vi.fn() }, cert: { getLiveCertificate: vi.fn() },
}));
vi.mock('../../services/api', () => ({ traefikApi: api.traefik, domainApi: api.domain, serviceApi: api.service, certificateApi: api.cert }));
vi.mock('../../hooks/useTopologyEvents', () => ({ useTopologyEvents: vi.fn() }));
vi.mock('../../hooks/useFeatures', () => ({ useFeatures: () => ({ ready: true, vpn: false, delegation: true, agent: false, masterHa: false }) })); // the layout reads the modules (lot agent-2)
vi.mock('../../onboarding/TourController', () => ({ default: () => null }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
const { default: Layout } = await import('../../components/Layout');
const { default: ClientPerimeter } = await import('./ClientPerimeter');
const { useTopologyEvents } = await import('../../hooks/useTopologyEvents');

const asRole = (role: string, scoped = false) => useAuthStore.setState({ user: { id: 'u', email: 'c@x.test', name: 'C', role, scoped, permissions: [] } as never, isAuthenticated: true });
const qc = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const renderAt = (path: string) => render(
  <QueryClientProvider client={qc()}><ConfirmProvider><MemoryRouter initialEntries={[path]}>
    <Routes><Route path="/" element={<Layout />}>
      <Route path="canvas" element={<p>CANVAS</p>} /><Route path="settings" element={<p>SETTINGS</p>} /><Route path="perimeter" element={<ClientPerimeter />} />
      <Route path="containers" element={<p>CONTAINERS</p>} /><Route path="domains/*" element={<p>DOMAINS</p>} />
    </Route></Routes>
  </MemoryRouter></ConfirmProvider></QueryClientProvider>);

beforeEach(async () => {
  vi.clearAllMocks();
  await i18n.changeLanguage('en');
  api.traefik.getInstances.mockResolvedValue({ data: [{ id: 'd1', name: 'disp-a', containerName: 'traefik-disp-a', status: 'RUNNING', role: 'DISPATCHER' }] });
  api.domain.getDomains.mockResolvedValue({ data: [{ id: 'dom1', name: 'a.test', certCheckStatus: 'VALID' }] });
  api.service.getServices.mockResolvedValue({ data: [{ id: 's1', name: 'web', status: 'ONLINE', backends: [] }] });
});

describe('client UX', () => {
  it('reduced navigation (canvas, my perimeter, docs); no topology stream for a client', () => {
    asRole('CLIENT');
    renderAt('/canvas');
    const nav = screen.getByRole('navigation');
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/canvas', '/docs', '/perimeter']);
    expect(useTopologyEvents).toHaveBeenCalledWith(false);
  });
  it('any other page sends a client back to the canvas', () => {
    asRole('CLIENT');
    renderAt('/settings');
    expect(screen.getByText('CANVAS')).toBeInTheDocument();
    expect(screen.queryByText('SETTINGS')).toBeNull();
  });
  it('an admin keeps the full navigation, without « My perimeter », and reaches every page', () => {
    asRole('ADMIN');
    renderAt('/containers'); // not /settings: since the settings refonte (lot 1) the sidebar shows the settings sections there
    expect(screen.getByText('CONTAINERS')).toBeInTheDocument();
    const hrefs = within(screen.getByRole('navigation')).getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('/users');
    expect(hrefs).not.toContain('/perimeter');
    expect(useTopologyEvents).toHaveBeenCalledWith(true);
  });
  it('« My perimeter »: logs / restart / recreate / health-check / live cert — and no create or delete button', async () => {
    asRole('CLIENT');
    api.traefik.restart.mockResolvedValue({ data: { success: true } });
    api.service.checkHealth.mockResolvedValue({ data: { status: 'ONLINE' } });
    renderAt('/perimeter');
    const containers = await screen.findByTestId('client-containers');
    for (const name of ['Logs', 'Restart', 'Recreate']) expect(within(containers).getByRole('button', { name })).toBeInTheDocument();
    await userEvent.click(within(containers).getByRole('button', { name: 'Restart' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Restart' }));
    expect(api.traefik.restart).toHaveBeenCalledWith('d1');
    await userEvent.click(within(await screen.findByTestId('client-services')).getByRole('button', { name: 'Health check' }));
    expect(api.service.checkHealth).toHaveBeenCalledWith('s1');
    expect(within(await screen.findByTestId('client-domains')).getByRole('button', { name: 'Check the certificate' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\b(add|create|new|delete|remove)\b/i })).toBeNull();
  });
});

describe('scoped viewer / operator UX (cosmetic: the server enforces the perimeter)', () => {
  it('perimeter content pages only, no topology stream; admin, canvas and dashboard send it back to its containers', () => {
    asRole('OPERATOR', true);
    renderAt('/domains/new');
    expect(screen.getByText('DOMAINS')).toBeInTheDocument();
    expect(within(screen.getByRole('navigation')).getAllByRole('link').map((a) => a.getAttribute('href')))
      .toEqual(['/containers', '/domains', '/waf', '/services', '/backends', '/docs']);
    expect(useTopologyEvents).toHaveBeenCalledWith(false);
  });
  it.each(['/settings', '/canvas'])('%s → its containers', (path) => {
    asRole('VIEWER', true);
    renderAt(path);
    expect(screen.getByText('CONTAINERS')).toBeInTheDocument();
  });
  it('an unscoped operator (empty perimeter = full access) keeps the full navigation', () => {
    asRole('OPERATOR', false);
    renderAt('/canvas');
    expect(screen.getByText('CANVAS')).toBeInTheDocument();
    expect(within(screen.getByRole('navigation')).getAllByRole('link').map((a) => a.getAttribute('href'))).toContain('/settings');
    expect(useTopologyEvents).toHaveBeenCalledWith(true);
  });
});
