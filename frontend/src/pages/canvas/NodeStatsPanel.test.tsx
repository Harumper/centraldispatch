// SPDX-License-Identifier: AGPL-3.0-or-later
/** Canvas interactive Lot 2: the stats panel maps container nodes only, polls every 5 s while open, renders identity + live stats, handles unavailable containers, closes on Escape. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import NodeStatsPanel from './NodeStatsPanel';
import { statsSelectionFor, statsQueryOptions, STATS_REFETCH_MS, formatBytes, formatUptime } from './nodeStats';

const api = vi.hoisted(() => ({ getStats: vi.fn(async (): Promise<{ data: Record<string, unknown> }> => ({ data: {} })) }));
vi.mock('../../services/api', () => ({ traefikApi: { getStats: api.getStats } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }) }));

const OK = { target: 'traefik', instance: { id: 'i1', name: 'master', role: 'MASTER' }, found: true, available: true,
  container: { name: 'traefik-master', image: 'traefik:v3.7.5', state: 'running', startedAt: '2026-09-30T10:00:00Z', uptimeSec: 90_000, ports: ['443/tcp → 0.0.0.0:443', '80/tcp → 0.0.0.0:80'] },
  stats: { cpuPercent: 12.5, memoryUsedBytes: 100 * 1024 * 1024, memoryLimitBytes: 512 * 1024 * 1024, memoryPercent: 19.5, netRxBytes: 2048, netTxBytes: 1536, blockReadBytes: 0, blockWriteBytes: 4096, pids: 12, sampledAt: 'x' } };
const renderIt = (selection: Parameters<typeof NodeStatsPanel>[0]['selection'], onClose = vi.fn()) => ({ onClose, ...render(
  <MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><NodeStatsPanel selection={selection} windowId="w1" onClose={onClose} /></QueryClientProvider></MemoryRouter>
) });

describe('nodeStats helpers', () => {
  it('maps Traefik and WAF nodes to a container selection, nothing for domains/services/internet', () => {
    expect(statsSelectionFor({ type: 'traefikNode', data: { id: 'i1', name: 'master', role: 'MASTER' } })).toEqual({ instanceId: 'i1', target: 'traefik', title: 'master', subtitle: 'MASTER' });
    expect(statsSelectionFor({ type: 'wafNode', data: { dispatcherId: 'i2', containerName: 'waf-lab', dispatcherName: 'lab' } })).toEqual({ instanceId: 'i2', target: 'waf', title: 'waf-lab', subtitle: 'WAF · lab' });
    for (const type of ['domainNode', 'domainBlockNode', 'serviceNode', 'internetNode']) expect(statsSelectionFor({ type, data: { id: 'x' } })).toBeNull();
  });
  it('query: polls every 5 s and is disabled without a selection (closed panel = zero cost)', () => {
    expect(STATS_REFETCH_MS).toBe(5000);
    expect(statsQueryOptions(null)).toMatchObject({ enabled: false, refetchInterval: 5000 });
    expect(statsQueryOptions({ instanceId: 'i1', target: 'waf', title: 'x' })).toMatchObject({ enabled: true, queryKey: ['container-stats', 'i1', 'waf'] });
  });
  it('formatters', () => {
    expect(formatBytes(0)).toBe('0 B'); expect(formatBytes(1536)).toBe('1.5 KiB'); expect(formatBytes(2048)).toBe('2 KiB'); expect(formatBytes(100 * 1024 * 1024)).toBe('100 MiB'); expect(formatBytes(null)).toBe('—');
    expect(formatUptime(90_000)).toBe('1d 1h'); expect(formatUptime(3700)).toBe('1h 1m'); expect(formatUptime(120)).toBe('2m'); expect(formatUptime(null)).toBe('—');
  });
});

describe('NodeStatsPanel', () => {
  beforeEach(() => { api.getStats.mockReset(); });

  it('no selection → nothing; selection → identity + live stats, request carries the target', async () => {
    api.getStats.mockResolvedValue({ data: OK });
    const first = renderIt(null);
    expect(screen.queryByTestId('node-stats-panel')).toBeNull();
    first.unmount();
    renderIt({ instanceId: 'i1', target: 'traefik', title: 'master', subtitle: 'MASTER' });
    const panel = await screen.findByTestId('node-stats-panel');
    await screen.findByTestId('live-stats');
    expect(api.getStats).toHaveBeenCalledWith('i1', 'traefik');
    expect(panel).toHaveTextContent('traefik:v3.7.5');
    expect(panel).toHaveTextContent('1d 1h');
    expect(panel).toHaveTextContent('12.5 %');
    expect(panel).toHaveTextContent('100 MiB / 512 MiB');
    expect(panel).toHaveTextContent('2 KiB'); // net in
    expect(panel).toHaveTextContent('canvas:stats.pids:{"count":12}');
    expect(screen.queryByTestId('stats-unavailable')).toBeNull();
    // Info grid contrast: secondary labels, primary values (readable in both themes).
    const grid = screen.getByTestId('container-info');
    grid.querySelectorAll('dt').forEach(dt => expect(dt.className).toMatch(/text-content-secondary/));
    expect(grid.querySelector('dd[title="traefik:v3.7.5"]')?.className).toMatch(/text-content-primary/);
  });

  it('stopped container → identity shown, "unavailable" notice with the reason, no live stats block', async () => {
    api.getStats.mockResolvedValue({ data: { ...OK, available: false, reason: 'Container is exited: no live stats', stats: undefined, container: { ...OK.container, state: 'exited', uptimeSec: null } } });
    renderIt({ instanceId: 'i1', target: 'traefik', title: 'master' });
    expect(await screen.findByTestId('stats-unavailable')).toHaveTextContent('Container is exited');
    expect(screen.queryByTestId('live-stats')).toBeNull();
    expect(screen.getByTestId('node-stats-panel')).toHaveTextContent('exited');
  });

  it('the close button calls onClose (Escape is the windows hook\'s job, see useCanvasWindows.test)', async () => {
    api.getStats.mockResolvedValue({ data: OK });
    const { onClose } = renderIt({ instanceId: 'i1', target: 'traefik', title: 'master' });
    await screen.findByTestId('node-stats-panel');
    await userEvent.click(screen.getByRole('button', { name: 'canvas:stats.close' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});
