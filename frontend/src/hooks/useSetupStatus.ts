// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { setupApi, type SetupStatus } from '../services/api';

export const SETUP_STATUS_KEY = ['setup-status'] as const;

/**
 * GET /api/setup/status, fetched once per app load (stale forever): the wizard must not
 * be yanked away by a refetch after the first admin is created, and the gate must not
 * send a finished install back to /setup. Completion updates the cache explicitly.
 */
export function useSetupStatus() {
  return useQuery<SetupStatus>({ queryKey: SETUP_STATUS_KEY, queryFn: setupApi.status, staleTime: Infinity, gcTime: Infinity, retry: 1 });
}

export function useMarkSetupDone() {
  const queryClient = useQueryClient();
  return () => queryClient.setQueryData<SetupStatus>(SETUP_STATUS_KEY, (prev) => (prev ? { ...prev, needsSetup: false, setupCompleted: true } : prev));
}
