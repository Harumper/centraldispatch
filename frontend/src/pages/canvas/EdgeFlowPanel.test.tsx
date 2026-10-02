// SPDX-License-Identifier: AGPL-3.0-or-later
/** Canvas interactive Lot 3: the flow panel polls one edge's metrics, shows "measuring…" on the first reading, req/s after the second, class split, latency, and the unavailable / no-data states. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import EdgeFlowPanel from './EdgeFlowPanel';
import { computeRates, flowQueryOptions, FLOW_REFETCH_MS, formatRate, formatMs, percentOf, type FlowMetricsResponse } from './edgeFlow';

const api = vi.hoisted(() => ({ getMetrics: vi.fn(async (): Promise<{ data: unknown }> => ({ data: {} })) }));
vi.mock('../../services/api', () => ({ traefikApi: { getMetrics: api.getMetrics } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k) }) }));

const SEL = { instanceId: 'm1', instanceName: 'master', filter: { service: 'service-dispatcher-traefik-lab' }, title: '→ lab', subtitle: 'service-dispatcher-traefik-lab', links: { instanceId: 'd1' } };
const reading = (sampledAt: string, total: number, c2: number, c5: number): FlowMetricsResponse => ({
  instance: { id: 'm1', name: 'master' }, sampledAt, available: true,
  flow: { scope: 'service', names: ['service-dispatcher-traefik-lab'], found: true, requestsTotal: total, byClass: { '2xx': c2, '3xx': 0, '4xx': 0, '5xx': c5, other: 0 }, byCode: {}, durationCount: total, durationSumSec: total * 0.15, avgMs: 150, p95Ms: 800, openConnections: null },
});
const R1 = reading('2026-10-01T10:00:00.000Z', 1000, 990, 10);
const R2 = reading('2026-10-01T10:00:05.000Z', 1050, 1030, 20);

const renderIt = (selection: typeof SEL | null, onClose = vi.fn()) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { onClose, client, ...render(<MemoryRouter><QueryClientProvider client={client}><EdgeFlowPanel selection={selection} windowId="w1" onClose={onClose} /></QueryClientProvider></MemoryRouter>) };
};

describe('edgeFlow helpers', () => {
  it('query: disabled without selection, polls every 5 s, key carries instance + filter', () => {
    expect(FLOW_REFETCH_MS).toBe(5000);
    expect(flowQueryOptions(null)).toMatchObject({ enabled: false, refetchInterval: 5000 });
    expect(flowQueryOptions(SEL)).toMatchObject({ enabled: true, queryKey: ['edge-flow', 'm1', JSON.stringify(SEL.filter)] });
  });
  it('computeRates: Δcounter / Δt, per class; null on first reading, same sample, or counter reset', () => {
    expect(computeRates(R1, R2)).toEqual({ reqPerSec: 10, byClassPerSec: { '2xx': 8, '3xx': 0, '4xx': 0, '5xx': 2, other: 0 }, windowSec: 5 });
    expect(computeRates(null, R2)).toBeNull();
    expect(computeRates(R1, R1)).toBeNull();
    expect(computeRates(R2, R1)).toBeNull(); // restart: counter went down
  });
  it('formatters', () => {
    expect(formatRate(0.123)).toBe('0.12'); expect(formatRate(12.34)).toBe('12.3'); expect(formatRate(250)).toBe('250');
    expect(formatMs(150)).toBe('150 ms'); expect(formatMs(1250)).toBe('1.25 s'); expect(formatMs(null)).toBe('—');
    expect(percentOf(990, 1000)).toBe(99); expect(percentOf(1, 0)).toBe(0);
  });
});

describe('EdgeFlowPanel', () => {
  beforeEach(() => { api.getMetrics.mockReset(); });

  it('first reading → "measuring…" + split + latency; second reading → req/s', async () => {
    api.getMetrics.mockResolvedValueOnce({ data: R1 }).mockResolvedValueOnce({ data: R2 });
    const { client } = renderIt(SEL);
    const panel = await screen.findByTestId('edge-flow-panel');
    await screen.findByTestId('flow-measuring');
    expect(api.getMetrics).toHaveBeenCalledWith('m1', SEL.filter);
    expect(panel).toHaveTextContent('99 %');     // 2xx share
    expect(panel).toHaveTextContent('150 ms');
    expect(panel).toHaveTextContent('800 ms');
    expect(panel).toHaveTextContent('canvas:flow.total:{"count":1000}');
    await client.refetchQueries({ queryKey: ['edge-flow'] });
    const rate = await screen.findByTestId('flow-rate');
    expect(rate).toHaveTextContent('10.0 req/s');
    expect(panel).toHaveTextContent('canvas:flow.window:{"count":5}');
    expect(screen.queryByTestId('flow-measuring')).toBeNull();
  });

  it('no selection → nothing; metrics unavailable → notice with reason; unknown series → no-data message', async () => {
    const none = renderIt(null);
    expect(screen.queryByTestId('edge-flow-panel')).toBeNull();
    none.unmount();
    api.getMetrics.mockResolvedValueOnce({ data: { ...R1, available: false, reason: 'Metrics are not enabled on this instance (no metrics port)', flow: undefined } });
    const off = renderIt(SEL);
    expect(await screen.findByTestId('flow-unavailable')).toHaveTextContent('no metrics port');
    expect(screen.queryByTestId('flow-metrics')).toBeNull();
    off.unmount();
    api.getMetrics.mockResolvedValueOnce({ data: { ...R1, flow: { ...R1.flow!, found: false, requestsTotal: 0 } } });
    renderIt(SEL);
    expect(await screen.findByTestId('flow-no-data')).toBeInTheDocument();
    expect(screen.queryByTestId('flow-metrics')).toBeNull();
  });

  it('the close button calls onClose (Escape is the windows hook\'s job, see useCanvasWindows.test)', async () => {
    api.getMetrics.mockResolvedValue({ data: R1 });
    const { onClose } = renderIt(SEL);
    await screen.findByTestId('edge-flow-panel');
    await userEvent.click(screen.getByRole('button', { name: 'canvas:stats.close' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});
