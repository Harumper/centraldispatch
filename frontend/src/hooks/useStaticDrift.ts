// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * B4 static drift of one instance for the canvas — same cache entry as the instance
 * page (useInstanceVersion, key 'traefik-instance-version'), so no extra fetch when
 * both are open. Docker inspect server-side: kept fresh for a minute.
 */
import { useQuery } from '@tanstack/react-query';
import type { AxiosResponse } from 'axios';
import { traefikApi } from '../services/api';
import type { InstanceVersionInfo, StaticDrift } from '../types/models';

export function useStaticDrift(instanceId: string | undefined, enabled = true): StaticDrift | undefined {
  const { data } = useQuery<InstanceVersionInfo>({
    queryKey: ['traefik-instance-version', instanceId],
    queryFn: () => traefikApi.getVersion(instanceId!).then((res: AxiosResponse) => res.data),
    enabled: !!instanceId && enabled,
    staleTime: 60_000,
  });
  return data?.staticConfig;
}
