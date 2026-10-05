// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { setupApi, type SetupStatus } from '../services/api';

export const SETUP_STATUS_KEY = ['setup-status'] as const;

/**
 * GET /api/setup/status, fetched once per app load (stale forever on SUCCESS): the wizard
 * must not be yanked away by a refetch after the first admin is created, and the gate must
 * not send a finished install back to /setup. Completion updates the cache explicitly.
 *
 * On ERROR it keeps retrying in the background (first-boot race: on a fresh install the
 * UI's nginx answers before the API has finished migrating/booting, so the very first
 * fetch fails — a permanent failure left the gate blind for the whole tab and the first
 * visit landed on /login instead of /setup). The app stays usable meanwhile (the gate
 * never blocks on an unknown status); once a fetch succeeds, the gate redirects.
 */
export function useSetupStatus() {
  return useQuery<SetupStatus>({
    queryKey: SETUP_STATUS_KEY,
    queryFn: setupApi.status,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 1,
    // Self-heal: while the status is unknown (error), poll quietly until the API answers.
    refetchInterval: (query) => (query.state.status === 'error' ? 4_000 : false),
  });
}

export function useMarkSetupDone() {
  const queryClient = useQueryClient();
  return () => queryClient.setQueryData<SetupStatus>(SETUP_STATUS_KEY, (prev) => (prev ? { ...prev, needsSetup: false, setupCompleted: true } : prev));
}
