// SPDX-License-Identifier: AGPL-3.0-or-later
/** P1 v2 — the access a scoped operator has on each backend (from its backend list); empty for anyone unrestricted. */
import { useQuery } from '@tanstack/react-query';
import { backendApi } from '../services/api';
import type { Backend } from '../types/models';
import type { BackendAccess } from '../lib/backendAccess';

export function useBackendAccess(): Map<string, BackendAccess> {
  const { data } = useQuery<Backend[]>({ queryKey: ['backends', 'access'], queryFn: () => backendApi.list({ includeEphemeral: 'true' }).then((r) => r.data) });
  return new Map((data ?? []).filter((b) => b.access).map((b) => [b.id, b.access!]));
}
