// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery, useQueries } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { traefikApi } from '../services/api';

/** Shape of GET /traefik/instances/:id/waf/status (backend wafStatusOps.getStatus). */
export interface WafStatusData {
  enabled: boolean;
  status: 'RUNNING' | 'STOPPED' | 'NOT_FOUND' | 'NOT_DEPLOYED';
  containerName?: string;
  mode?: string;
  level?: string;
  routesTotal?: number;
  /** Actual Docker network from docker inspect — null when no container. */
  network: string | null;
  /** Image the container runs vs the digest-pinned target (backend wafImage.ts). */
  image?: WafImageData;
}

export interface WafImageData {
  running: string | null;
  runningDigest: string | null;
  target: {
    ref: string; digest: string; tag: string | null;
    crsVersion: string | null; modsecVersion: string | null; imageDate: string | null;
    source: 'pinned' | 'override';
  };
  upToDate: boolean;
}

/**
 * Single query definition for the WAF runtime state — shared by useWafStatus
 * (instance tab) and useWafStatuses (/waf overview) so both hit the SAME
 * cache entry: no double-fetch, no divergence.
 */
function wafStatusQueryOptions(instanceId: string) {
  return {
    queryKey: ['waf-status', instanceId] as const,
    queryFn: () => traefikApi.getWafStatus(instanceId).then(res => res.data as WafStatusData),
    refetchInterval: 30_000,
  };
}

/**
 * Real runtime WAF state (docker inspect server-side) — the single source for
 * WAF status badges. Never derive "Running" from wafContainerName presence:
 * a crashed container would still show green (C3).
 *
 * Debt note: the "deployed but master route not flipped" state
 * (masterRoutingApplied) is only known from the deploy response and is NOT
 * exposed by this endpoint — it is lost on refresh. Post-v1 backend
 * nice-to-have: expose it in getWafStatus (like `network` already is).
 */
export function useWafStatus(instanceId: string, enabled = true) {
  return useQuery({ ...wafStatusQueryOptions(instanceId), enabled });
}

/**
 * Runtime state for a set of dispatchers (/waf overview, C4). One
 * getWafStatus per WAF-enabled dispatcher — acceptable at ~10 instances;
 * a bulk endpoint stays a post-v1 nice-to-have.
 */
export function useWafStatuses(instanceIds: string[]): Map<string, UseQueryResult<WafStatusData>> {
  const results = useQueries({
    queries: instanceIds.map(id => wafStatusQueryOptions(id)),
  });
  return new Map(instanceIds.map((id, i) => [id, results[i]]));
}
