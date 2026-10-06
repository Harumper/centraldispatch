// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas interactive Lot 3 — polling of one edge's Traefik flow metrics (5 s while the panel
 * is open) and the requests/s derivation: the API returns cumulative counters, the rate is the
 * difference between two consecutive readings divided by the elapsed time.
 */
import { useEffect, useRef, useState } from 'react';
import type { AxiosResponse } from 'axios';
import { traefikApi } from '../../services/api';
import type { EdgeFlowSelection } from '../../stores/canvasEdgeFlow';

export const FLOW_REFETCH_MS = 5_000;
export type HttpClass = '2xx' | '3xx' | '4xx' | '5xx' | 'other';
export const HTTP_CLASSES: HttpClass[] = ['2xx', '3xx', '4xx', '5xx'];

export interface FlowSummary {
  scope: 'service' | 'router' | 'entrypoint';
  names: string[];
  found: boolean;
  requestsTotal: number;
  byClass: Record<HttpClass, number>;
  byCode: Record<string, number>;
  durationCount: number;
  durationSumSec: number;
  avgMs: number | null;
  p95Ms: number | null;
  openConnections: number | null;
}
export interface FlowMetricsResponse {
  instance: { id: string; name: string };
  sampledAt: string;
  available: boolean;
  reason?: string;
  flow?: FlowSummary;
}

/**
 * `client`: a CLIENT reads a Master hop through its own dispatcher (edge-metrics, isolated
 * server-side) — it cannot read the Master; every other hop, and every other role, is unchanged.
 */
export function flowQueryOptions(sel: EdgeFlowSelection | null, client = false) {
  const viaEdge = client && !!sel?.edge;
  return {
    queryKey: (viaEdge
      ? ['edge-flow', 'client-edge', JSON.stringify(sel!.edge)]
      : ['edge-flow', sel?.instanceId ?? null, sel ? JSON.stringify(sel.filter) : null]) as readonly unknown[],
    queryFn: () => (viaEdge
      ? traefikApi.getEdgeMetrics(sel!.edge!.instanceId, sel!.edge!.hop, sel!.edge!.domainId)
      : traefikApi.getMetrics(sel!.instanceId, sel!.filter)).then((r: AxiosResponse) => r.data as FlowMetricsResponse),
    enabled: sel !== null,
    refetchInterval: FLOW_REFETCH_MS,
    retry: false,
  };
}

export interface FlowRates { reqPerSec: number; byClassPerSec: Record<HttpClass, number>; windowSec: number }

/** Rates between two readings; null when they are the same sample, out of order, or the counter reset. */
export function computeRates(prev: FlowMetricsResponse | null, next: FlowMetricsResponse): FlowRates | null {
  if (!prev?.flow || !next.flow) return null;
  const dt = (Date.parse(next.sampledAt) - Date.parse(prev.sampledAt)) / 1000;
  if (!(dt > 0)) return null;
  const dReq = next.flow.requestsTotal - prev.flow.requestsTotal;
  if (dReq < 0) return null; // Traefik restarted: counters start over
  const byClassPerSec = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0, other: 0 } as Record<HttpClass, number>;
  for (const c of Object.keys(byClassPerSec) as HttpClass[]) byClassPerSec[c] = round2(Math.max(0, next.flow.byClass[c] - prev.flow.byClass[c]) / dt);
  return { reqPerSec: round2(dReq / dt), byClassPerSec, windowSec: Math.round(dt) };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Keeps the previous reading of the current selection and yields the rates once two are known. */
export function useFlowRates(data: FlowMetricsResponse | undefined, selectionKey: string | null): FlowRates | null {
  const prev = useRef<FlowMetricsResponse | null>(null);
  const [rates, setRates] = useState<FlowRates | null>(null);
  useEffect(() => { prev.current = null; setRates(null); }, [selectionKey]);
  useEffect(() => {
    if (!data) return;
    if (prev.current && prev.current.sampledAt !== data.sampledAt) setRates(computeRates(prev.current, data));
    prev.current = data;
  }, [data]);
  return rates;
}

export function formatRate(n: number): string {
  return n >= 100 ? String(Math.round(n)) : n >= 10 ? n.toFixed(1) : n.toFixed(2);
}
export function formatMs(ms: number | null): string {
  if (ms === null) return '—';
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`;
}
export function percentOf(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 1000) / 10 : 0;
}
