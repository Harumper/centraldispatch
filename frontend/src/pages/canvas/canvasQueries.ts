// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas Lot 2 — the three list queries behind the canvas. Since the SSE topology stream
 * (useTopologyEvents) invalidates them on every change, polling is only a SAFETY NET: every
 * 5 min, plus a refetch when the tab regains focus, so a silently dead stream never leaves the
 * canvas blind. Live stats (Docker, Traefik metrics) keep their own 5 s polling.
 */
import type { AxiosResponse } from 'axios';
import { traefikApi, domainApi, serviceApi } from '../../services/api';
import type { TraefikInstance, Domain, Service } from '../../types/models';

export const CANVAS_REFETCH_MS = 5 * 60_000;

export const canvasInstancesQuery = {
  queryKey: ['traefik-instances', 'topology'] as const, // silhouettes included; still invalidated by ['traefik-instances']
  queryFn: () => traefikApi.getTopology().then((res: AxiosResponse) => res.data as TraefikInstance[]),
  refetchInterval: CANVAS_REFETCH_MS,
  refetchOnWindowFocus: true,
};
export const canvasDomainsQuery = {
  queryKey: ['domains'] as const,
  queryFn: () => domainApi.getDomains().then((res: AxiosResponse) => res.data as Domain[]),
  refetchInterval: CANVAS_REFETCH_MS,
  refetchOnWindowFocus: true,
};
export const canvasServicesQuery = {
  queryKey: ['services'] as const,
  queryFn: () => serviceApi.getServices().then((res: AxiosResponse) => res.data as Service[]),
  refetchInterval: CANVAS_REFETCH_MS,
  refetchOnWindowFocus: true,
};
