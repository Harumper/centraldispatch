// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * G2 — Internet popover: ALWAYS the local latency + state; per-region world results when
 * Globalping is enabled with a target (a failed probe shown as failed); hint + Settings
 * link when disabled/untargeted; graceful "unavailable" keeps the local latency. The
 * local value shares the node's React Query cache (no extra polling logic here).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import InternetPopover from './InternetPopover';

const api = vi.hoisted(() => ({
  settingsApi: { getSettings: vi.fn() },
  systemApi: { globalLatency: vi.fn() },
}));
vi.mock('../../services/api', () => api);
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}|${Object.values(o).join('|')}` : k) }) }));
vi.mock('./CanvasWindow', () => ({ default: ({ children, header, testId }: { children: React.ReactNode; header: React.ReactNode; testId: string }) => <div data-testid={testId}>{header}{children}</div> }));
vi.mock('../../components/nodes/internetPlanet', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../components/nodes/internetPlanet')>();
  return { ...actual, measureApiLatency: vi.fn(async () => ({ online: true, latencyMs: 12 })) };
});

const wrap = () => render(
  <MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <InternetPopover windowId="internet" onClose={() => {}} />
  </QueryClientProvider></MemoryRouter>,
);

beforeEach(() => {
  vi.clearAllMocks();
  api.settingsApi.getSettings.mockResolvedValue({ data: { globalpingEnabled: true, globalpingTarget: 'cd.example' } });
  api.systemApi.globalLatency.mockResolvedValue({ status: 'ok', target: 'cd.example', measuredAt: 'now', regions: [
    { continent: 'EU', country: 'FI', city: 'Helsinki', status: 'ok', latencyMs: 21.4, lossPct: 0 },
    { continent: 'AS', country: 'JP', city: 'Tokyo', status: 'failed', latencyMs: null, lossPct: 100 },
  ] });
});

describe('InternetPopover', () => {
  it('always shows the local latency with the honest label, and nothing calls Globalping on open', async () => {
    wrap();
    expect(await screen.findByText('12ms')).toBeInTheDocument();
    expect(screen.getByText('canvas:internetPopover.localLabel')).toBeInTheDocument();
    expect(screen.getByText('canvas:internetNode.latencyHint')).toBeInTheDocument();
    expect(api.systemApi.globalLatency).not.toHaveBeenCalled();
  });
  it('enabled + target: the button measures → per-region rows, the failed probe shown as failed', async () => {
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: /internetPopover.run\|cd.example/ }));
    const rows = await screen.findByTestId('global-regions');
    expect(rows).toHaveTextContent('EU · Helsinki (FI)');
    expect(rows).toHaveTextContent('21.4ms');
    expect(rows.querySelector('[data-status="failed"]')).toHaveTextContent('canvas:internetPopover.probeFailed');
  });
  it('disabled or no target → local latency only + hint with the Settings link', async () => {
    api.settingsApi.getSettings.mockResolvedValue({ data: { globalpingEnabled: false } });
    wrap();
    expect(await screen.findByTestId('global-hint')).toHaveTextContent('canvas:internetPopover.notConfigured');
    expect(screen.getByRole('link', { name: /openSettings/ })).toHaveAttribute('href', '/settings?tab=monitoring');
    expect(screen.queryByRole('button', { name: /internetPopover.run/ })).toBeNull();
    expect(await screen.findByText('12ms')).toBeInTheDocument();
  });
  it('backend answers unavailable → clear message, local latency kept, no crash', async () => {
    api.systemApi.globalLatency.mockResolvedValue({ status: 'unavailable', reason: 'quota reached' });
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: /internetPopover.run/ }));
    expect(await screen.findByTestId('global-unavailable')).toHaveTextContent(/unavailable.*quota reached/);
    expect(screen.getByText('12ms')).toBeInTheDocument();
  });
  it('HTTP mode: a reachable region without a TCP timing shows « — », never « nullms »; no ICMP hint', async () => {
    api.systemApi.globalLatency.mockResolvedValue({ status: 'ok', mode: 'HTTP', target: 'cd.example', measuredAt: 'now', regions: [
      { continent: 'EU', country: 'FI', city: 'Helsinki', status: 'ok', latencyMs: 41.3, lossPct: null },
      { continent: 'SA', country: 'BR', city: 'Sao Paulo', status: 'ok', latencyMs: null, lossPct: null },
    ] });
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: /internetPopover.run/ }));
    const rows = await screen.findByTestId('global-regions');
    expect(rows).toHaveTextContent('41.3ms');
    expect(rows).toHaveTextContent('SA · Sao Paulo (BR)—');
    expect(rows).not.toHaveTextContent('null');
    expect(screen.queryByTestId('global-icmp-hint')).toBeNull();
  });
  it('PING mode with 100 % loss on EVERY region → the « ICMP filtered, try HTTP » hint; one region answering → no hint', async () => {
    const lost = (c: string) => ({ continent: c, country: 'XX', city: c, status: 'failed', latencyMs: null, lossPct: 100 });
    api.systemApi.globalLatency.mockResolvedValue({ status: 'ok', mode: 'PING', target: 'cd.example', measuredAt: 'now', regions: ['EU', 'NA', 'SA', 'AS', 'OC'].map(lost) });
    const first = wrap();
    await userEvent.click(await screen.findByRole('button', { name: /internetPopover.run/ }));
    expect(await screen.findByTestId('global-icmp-hint')).toHaveTextContent('canvas:internetPopover.icmpFiltered');
    first.unmount();
    api.systemApi.globalLatency.mockResolvedValue({ status: 'ok', mode: 'PING', target: 'cd.example', measuredAt: 'now', regions: [
      lost('EU'), { continent: 'NA', country: 'US', city: 'Dallas', status: 'ok', latencyMs: 95.2, lossPct: 0 },
    ] });
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: /internetPopover.run/ }));
    await screen.findByTestId('global-regions');
    expect(screen.queryByTestId('global-icmp-hint')).toBeNull();
  });
});
