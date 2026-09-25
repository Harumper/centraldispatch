/**
 * W1: the dedicated /waf/:instanceId page wraps the shared WAF components
 * (WafSection + exclusions, events log, enable CTA) instead of the drawer, and
 * the "unsaved exclusions" protection is now a NAVIGATION guard.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ConfirmProvider } from '../../components/ConfirmModal';
import WafDetail from './WafDetail';
import type { TraefikInstance } from '../../types/models';

const instance = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('../../services/api', () => ({
  traefikApi: {
    getInstance: async () => ({ data: instance.current }),
    getWafStatus: async () => ({ data: { enabled: true, status: 'RUNNING', network: 'cd-ctrl-corp-demo', routesTotal: 3 } }),
    getWafExclusions: async () => ({ data: { exclusions: [{ path: '/oauth/', ruleIds: ['930120'], description: 'OAuth' }] } }),
    getWafExclusionPresets: async () => ({ data: [] }),
  },
}));
vi.mock('./WafEventsLog', () => ({ default: () => <div data-testid="events-log" /> }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, d?: string) => (typeof d === 'string' ? d : k) }) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

const base = {
  id: 'i1', name: 'corp-demo', role: 'DISPATCHER', status: 'RUNNING', parentId: 'm1', containerName: 'traefik-corp-demo',
  wafEnabled: true, wafContainerName: 'waf-corp-demo', wafMode: 'BLOCK', wafLevel: 'MEDIUM',
  entryPoints: [{ name: 'web', port: 80, routingMode: 'HTTP' }],
} as unknown as TraefikInstance;

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ConfirmProvider>
        <MemoryRouter initialEntries={['/waf/i1']}>
          <Routes>
            <Route path="/waf/:instanceId" element={<WafDetail />} />
            <Route path="/waf" element={<div data-testid="waf-list" />} />
            <Route path="/containers/:id" element={<div data-testid="instance-page" />} />
          </Routes>
        </MemoryRouter>
      </ConfirmProvider>
    </QueryClientProvider>
  );
}

describe('WafDetail', () => {
  beforeEach(() => { instance.current = { ...base }; });

  it('WAF enabled → header with real status, section + exclusions + events log, instance link', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'corp-demo' })).toBeInTheDocument();
    // Badge in the page header AND in WafSection's own header (W1 keeps the section as-is).
    expect((await screen.findAllByText('waf.statusRunning')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Web Application Firewall')).toBeInTheDocument();
    expect(await screen.findByText(/Rule Exclusions \(1\)/)).toBeInTheDocument();
    expect(screen.getByTestId('events-log')).toBeInTheDocument();
    expect(screen.getByText('waf:detail.openInstance')).toBeInTheDocument();
  });

  it('WAF not enabled → enable CTA only', async () => {
    instance.current = { ...base, wafEnabled: false, wafContainerName: null };
    renderPage();
    expect(await screen.findByText('waf.notEnabledTitle')).toBeInTheDocument();
    expect(screen.queryByText('Web Application Firewall')).toBeNull();
    expect(screen.queryByTestId('events-log')).toBeNull();
  });

  it('back and instance links navigate immediately when nothing is dirty', async () => {
    renderPage();
    await screen.findByText(/Rule Exclusions/);
    await userEvent.click(screen.getByText('waf:detail.openInstance'));
    expect(await screen.findByTestId('instance-page')).toBeInTheDocument();
  });

  it('unsaved exclusion edit → leaving asks first; cancel stays, confirm leaves', async () => {
    renderPage();
    await screen.findByText(/Rule Exclusions/);
    await userEvent.type(screen.getByPlaceholderText(/URL Path/), '/api/');
    await userEvent.click(screen.getByText('common:back'));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('waf:detail.unsavedTitle');
    await userEvent.click(screen.getByText('Cancel'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByTestId('waf-list')).toBeNull();
    expect(screen.getByDisplayValue('/api/')).toBeInTheDocument();
    await userEvent.click(screen.getByText('common:back'));
    await userEvent.click(await screen.findByText('waf:detail.unsavedConfirm'));
    expect(await screen.findByTestId('waf-list')).toBeInTheDocument();
  });
});
