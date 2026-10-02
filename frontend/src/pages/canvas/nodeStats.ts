// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas interactive Lot 2 — which container a clicked node stands for, and the query that
 * polls its live Docker stats while the side panel is open (5 s; nothing when closed).
 */
import type { AxiosResponse } from 'axios';
import { traefikApi } from '../../services/api';

export type StatsTarget = 'traefik' | 'waf';
export interface StatsSelection { instanceId: string; target: StatsTarget; title: string; subtitle?: string }

export const STATS_REFETCH_MS = 5_000;

export interface ContainerStatsResponse {
  target: StatsTarget;
  instance: { id: string; name: string; role: string };
  found: boolean;
  available: boolean;
  reason?: string;
  container?: { name: string; image: string | null; state: string; startedAt: string | null; uptimeSec: number | null; ports: string[] };
  stats?: { cpuPercent: number; memoryUsedBytes: number; memoryLimitBytes: number | null; memoryPercent: number | null; netRxBytes: number; netTxBytes: number; blockReadBytes: number; blockWriteBytes: number; pids: number | null; sampledAt: string };
}

/** Only container nodes have Docker stats: Traefik instances and WAF containers. Others → null. */
export function statsSelectionFor(node: { type?: string; data: Record<string, unknown> }): StatsSelection | null {
  if (node.type === 'traefikNode' && typeof node.data.id === 'string') {
    return { instanceId: node.data.id, target: 'traefik', title: String(node.data.name ?? node.data.id), subtitle: String(node.data.role ?? 'TRAEFIK') };
  }
  if (node.type === 'wafNode' && typeof node.data.dispatcherId === 'string') {
    return { instanceId: node.data.dispatcherId, target: 'waf', title: String(node.data.containerName ?? 'WAF'), subtitle: `WAF · ${String(node.data.dispatcherName ?? '')}` };
  }
  return null;
}

export function statsQueryOptions(sel: StatsSelection | null) {
  return {
    queryKey: ['container-stats', sel?.instanceId ?? null, sel?.target ?? null] as const,
    queryFn: () => traefikApi.getStats(sel!.instanceId, sel!.target).then((r: AxiosResponse) => r.data as ContainerStatsResponse),
    enabled: sel !== null,
    refetchInterval: STATS_REFETCH_MS,
    retry: false,
  };
}

export function formatBytes(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let v = n, i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v < 10 && i > 0 ? v.toFixed(1).replace(/\.0$/, '') : Math.round(v)} ${units[i]}`;
}

export function formatUptime(sec: number | null | undefined): string {
  if (sec === null || sec === undefined) return '—';
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}
