// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery } from '@tanstack/react-query';
import { traefikApi } from '../services/api';
import { takenHostPorts, type HostPortUse } from '../lib/hostPorts';

/**
 * Ports of a form already taken on the Docker host (any running container), to warn before a
 * deploy is tried. `excludeInstanceId` leaves out that instance's own container (editing its
 * ports). A failed lookup shows nothing: the deploy still checks and answers a readable 409.
 */
export default function useHostPortConflicts(
  ports: ReadonlyArray<number | string | null | undefined>,
  { excludeInstanceId, enabled = true }: { excludeInstanceId?: string; enabled?: boolean } = {},
): HostPortUse[] {
  const { data } = useQuery<HostPortUse[]>({
    queryKey: ['host-ports', excludeInstanceId ?? null],
    queryFn: () => traefikApi.getHostPorts(excludeInstanceId).then((r) => (r.data as { ports: HostPortUse[] }).ports),
    enabled,
    staleTime: 15_000,
    retry: false,
  });
  return enabled && data ? takenHostPorts(data, ports) : [];
}
