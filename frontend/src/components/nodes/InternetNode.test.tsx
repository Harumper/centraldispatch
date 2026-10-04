// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas: the Internet node polls the browser→server round trip via React Query (no raw
 * fetch); the STATIC globe and badge follow the latency tier; the displayed ms UPDATE on
 * each measurement (lot A); offline → grey. The latency is labelled honestly (tooltip).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactFlowProvider, type NodeProps } from 'reactflow';
import InternetNode from './InternetNode';
import type { LocalLatency } from './internetPlanet';

const api = vi.hoisted(() => ({ getHealth: vi.fn(async () => ({ data: { status: 'ok' } })) }));
vi.mock('../../services/api', () => ({ systemApi: { getHealth: api.getHealth } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
// The measurement itself: sequence-controlled so the test can prove the DISPLAY updates.
const measured = vi.hoisted(() => ({ queue: [] as LocalLatency[] }));
vi.mock('./internetPlanet', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./internetPlanet')>();
  return { ...actual, measureApiLatency: vi.fn(async () => measured.queue.length > 1 ? measured.queue.shift()! : measured.queue[0]) };
});

const props = { id: 'internet-main', type: 'internetNode', selected: false, isConnectable: false, xPos: 0, yPos: 0, zIndex: 0, dragging: false, data: {} } as unknown as NodeProps;
const renderNode = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ReactFlowProvider><InternetNode {...props} /></ReactFlowProvider>
  </QueryClientProvider>,
);

beforeEach(() => { measured.queue = [{ online: true, latencyMs: 108 }]; });

describe('InternetNode', () => {
  it('connected: static globe tinted by the tier, latency shown with the honest tooltip', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    renderNode();
    expect(await screen.findByText('Connected')).toBeInTheDocument();
    expect(await screen.findByText('108ms')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    const planet = screen.getByTestId('internet-planet');
    expect(['good', 'fair', 'poor']).toContain(planet.getAttribute('data-tier'));
    expect(planet.innerHTML).not.toContain('animate-spin'); // static globe (lot A)
    expect(screen.getByTestId('internet-latency')).toHaveAttribute('title', 'canvas:internetNode.latencyHint');
    fetchSpy.mockRestore();
  });
  it('lot A: the displayed ms CHANGE on the next measurement (108ms → 95ms), colour follows', async () => {
    vi.useFakeTimers();
    try {
      measured.queue = [{ online: true, latencyMs: 108 }, { online: true, latencyMs: 95 }];
      renderNode();
      await vi.waitFor(() => expect(screen.getByText('108ms')).toBeInTheDocument());
      expect(screen.getByTestId('internet-planet')).toHaveAttribute('data-tier', 'fair');
      await vi.advanceTimersByTimeAsync(30_500); // the 30 s refetch interval fires
      await vi.waitFor(() => expect(screen.getByText('95ms')).toBeInTheDocument());
      expect(screen.getByTestId('internet-planet')).toHaveAttribute('data-tier', 'fair');
    } finally {
      vi.useRealTimers();
    }
  });
  it('probe failure → Offline, grey static globe, no latency badge', async () => {
    measured.queue = [{ online: false, latencyMs: null }];
    renderNode();
    expect(await screen.findByText('Offline')).toBeInTheDocument();
    const planet = screen.getByTestId('internet-planet');
    expect(planet).toHaveAttribute('data-tier', 'offline');
    expect(screen.queryByTestId('internet-latency')).toBeNull();
  });
});
