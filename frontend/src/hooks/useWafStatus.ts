import { useQuery } from '@tanstack/react-query';
import { traefikApi } from '../services/api';
import type { AxiosResponse } from 'axios';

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
}

/**
 * Real runtime WAF state (docker inspect server-side) — the single source for
 * WAF status badges. Never derive "Running" from wafContainerName presence:
 * a crashed container would still show green (C3).
 *
 * Reused per-row by the /waf overview (Lot 3, useQueries over instances).
 * Debt note: the "deployed but master route not flipped" state
 * (masterRoutingApplied) is only known from the deploy response and is NOT
 * exposed by this endpoint — it is lost on refresh. Post-v1 backend
 * nice-to-have: expose it in getWafStatus (like `network` already is).
 */
export function useWafStatus(instanceId: string, enabled = true) {
  return useQuery<WafStatusData>({
    queryKey: ['waf-status', instanceId],
    queryFn: () => traefikApi.getWafStatus(instanceId).then((res: AxiosResponse) => res.data),
    enabled,
    refetchInterval: 30_000,
  });
}
