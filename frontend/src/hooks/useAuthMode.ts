// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * V-clarté — which authentication backend the API runs: 'keycloak' (SSO, users are
 * provisioned at first login) or 'dev-mode'. Read from the public GET /api/health;
 * undefined while loading or on error (callers fall back to the neutral wording).
 */
import { useQuery } from '@tanstack/react-query';
import type { AxiosResponse } from 'axios';
import { systemApi } from '../services/api';

export type AuthMode = 'keycloak' | 'dev-mode';

export function useAuthMode(): AuthMode | undefined {
  const { data } = useQuery<{ auth?: string }>({
    queryKey: ['api-health'],
    queryFn: () => systemApi.getHealth().then((r: AxiosResponse) => r.data),
    staleTime: 5 * 60_000,
    retry: false,
  });
  return data?.auth === 'keycloak' ? 'keycloak' : data?.auth === 'dev-mode' ? 'dev-mode' : undefined;
}
