// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * SSE Lot 2 — live topology: subscribe once to GET /api/traefik/events and invalidate the
 * React Query keys matching the touched models, so canvas, dashboard and lists refetch within
 * the second instead of waiting for a timer. No payload is trusted from the stream: an event
 * only says "these models changed", the data comes from the normal authenticated refetch.
 *
 * Reconnection: EventSource retries by itself after a drop; on the re-open we invalidate every
 * topology key to catch up on whatever happened meanwhile. A permanent close (HTTP error, e.g.
 * session expired) is retried on a slow timer. The 5-min canvas polling and window-focus refetch
 * (canvasQueries.ts) remain as the safety net if the stream dies silently.
 */
import { useEffect } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';

const API_BASE = import.meta.env.VITE_API_URL ? `${import.meta.env.VITE_API_URL}/api` : '/api';
export const TOPOLOGY_EVENTS_URL = `${API_BASE}/traefik/events`;
export const RETRY_AFTER_CLOSE_MS = 30_000;

export const TOPOLOGY_KEYS: readonly string[][] = [['traefik-instances'], ['domains'], ['services'], ['canvas-state']];

const KEYS_BY_MODEL: Record<string, string[][]> = {
  TraefikInstance: [['traefik-instances']],
  EntryPoint: [['traefik-instances']],
  Domain: [['domains']],
  // A route links a domain and a service: both lists carry route-derived state (counts, labels).
  Service: [['services'], ['domains']],
  Route: [['services'], ['domains']],
  Backend: [['services']],
  ServiceBackend: [['services']],
  CanvasState: [['canvas-state']],
};

/** Query keys to invalidate for the models of one event (unknown model → every topology key). */
export function keysForModels(models: readonly string[]): string[][] {
  const out = new Map<string, string[]>();
  for (const m of models) {
    const keys = KEYS_BY_MODEL[m] ?? TOPOLOGY_KEYS;
    for (const k of keys) out.set(k.join('/'), k);
  }
  return [...out.values()];
}

export function invalidateTopology(queryClient: QueryClient, keys: readonly string[][] = TOPOLOGY_KEYS): void {
  for (const queryKey of keys) void queryClient.invalidateQueries({ queryKey });
}

export type EventSourceFactory = (url: string) => EventSource;
const defaultFactory: EventSourceFactory = (url) => new EventSource(url, { withCredentials: true });

export function useTopologyEvents(enabled = true, makeSource: EventSourceFactory = defaultFactory): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return;
    let es: EventSource | null = null;
    let dropped = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;

    const connect = () => {
      es = makeSource(TOPOLOGY_EVENTS_URL);
      es.addEventListener('topology', (e) => {
        try {
          const { models } = JSON.parse((e as MessageEvent).data) as { models?: string[] };
          invalidateTopology(queryClient, keysForModels(models ?? []));
        } catch { invalidateTopology(queryClient); }
      });
      es.onopen = () => {
        if (dropped) { dropped = false; invalidateTopology(queryClient); } // catch up after a drop
      };
      es.onerror = () => {
        dropped = true;
        if (es?.readyState === EventSource.CLOSED && !stopped) {
          // Permanent close (HTTP error): EventSource will not retry on its own.
          retry = setTimeout(connect, RETRY_AFTER_CLOSE_MS);
        }
      };
    };
    connect();
    return () => { stopped = true; if (retry) clearTimeout(retry); es?.close(); };
  }, [enabled, makeSource, queryClient]);
}
