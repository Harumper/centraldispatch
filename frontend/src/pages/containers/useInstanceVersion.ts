// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery } from '@tanstack/react-query';
import type { AxiosResponse } from 'axios';
import { traefikApi, containerUpdatesApi } from '../../services/api';
import type { InstanceVersionInfo } from '../../types/models';

interface UpdateStatus { pendingInstances?: Array<{ instanceId: string }> }

/**
 * Running image + real networks (read from the container by GET …/version) and
 * whether the container-update scan already flagged this instance as pending.
 * Nothing is recomputed here: "update available" is exactly what the scan said.
 */
export default function useInstanceVersion(id: string | undefined) {
  const { data: versionInfo } = useQuery<InstanceVersionInfo>({
    queryKey: ['traefik-instance-version', id],
    queryFn: () => traefikApi.getVersion(id!).then((res: AxiosResponse) => res.data),
    enabled: !!id,
  });
  const { data: updateStatus } = useQuery<UpdateStatus>({
    queryKey: ['container-update-status'],
    queryFn: () => containerUpdatesApi.getStatus().then((res: AxiosResponse) => res.data),
  });
  const updateAvailable = !!id && !!updateStatus?.pendingInstances?.some(p => p.instanceId === id);
  return { versionInfo, updateAvailable };
}
