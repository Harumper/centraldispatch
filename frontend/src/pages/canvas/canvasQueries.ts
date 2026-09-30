/**
 * Canvas Lot 2 — the three list queries behind the canvas, refreshed every minute so
 * the node/edge states reflect what is happening now (they used to be frozen at page
 * load). 60 s matches the Local DNS tile and stays light for a homelab.
 */
import type { AxiosResponse } from 'axios';
import { traefikApi, domainApi, serviceApi } from '../../services/api';
import type { TraefikInstance, Domain, Service } from '../../types/models';

export const CANVAS_REFETCH_MS = 60_000;

export const canvasInstancesQuery = {
  queryKey: ['traefik-instances'] as const,
  queryFn: () => traefikApi.getInstances().then((res: AxiosResponse) => res.data as TraefikInstance[]),
  refetchInterval: CANVAS_REFETCH_MS,
};
export const canvasDomainsQuery = {
  queryKey: ['domains'] as const,
  queryFn: () => domainApi.getDomains().then((res: AxiosResponse) => res.data as Domain[]),
  refetchInterval: CANVAS_REFETCH_MS,
};
export const canvasServicesQuery = {
  queryKey: ['services'] as const,
  queryFn: () => serviceApi.getServices().then((res: AxiosResponse) => res.data as Service[]),
  refetchInterval: CANVAS_REFETCH_MS,
};
